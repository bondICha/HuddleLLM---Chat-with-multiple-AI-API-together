//! One row per Chrome storage key, so opening a chat does not load every attachment.
use aes_gcm::{
    aead::{Aead, AeadCore, KeyInit, OsRng, Payload},
    Aes256Gcm, Nonce,
};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::{error::Error, sync::Mutex};
use tauri::{AppHandle, Manager};
mod sessions;

type Result<T> = std::result::Result<T, Box<dyn Error>>;
type Items = Map<String, Value>;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Area {
    Local,
    Sync,
}

impl Area {
    fn name(self) -> &'static str {
        match self {
            Self::Local => "local",
            Self::Sync => "sync",
        }
    }
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum Operation {
    Get {
        keys: Option<Vec<String>>,
    },
    Set {
        items: Items,
    },
    Remove {
        keys: Vec<String>,
    },
    Clear,
    Size,
    Keys,
    Sessions {
        query: String,
        archived: bool,
        names: Vec<String>,
        limit: usize,
    },
}

struct Store {
    db: Connection,
    cipher: Aes256Gcm,
}

fn load_key(service: &str, new_store: bool) -> Result<Vec<u8>> {
    let entry = keyring::Entry::new(service, "database-v1")?;
    match entry.get_secret() {
        Ok(key) => Ok(key),
        Err(keyring::Error::NoEntry) if new_store => {
            let key = Aes256Gcm::generate_key(OsRng);
            entry.set_secret(&key)?;
            Ok(key.to_vec())
        }
        Err(e) => Err(e.into()),
    }
}

fn seal(cipher: &Aes256Gcm, area: &str, key: &str, bytes: &[u8]) -> Result<Vec<u8>> {
    let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
    let aad = format!("{area}:{key}");
    let payload = Payload {
        msg: bytes,
        aad: aad.as_bytes(),
    };
    let encrypted = cipher
        .encrypt(&nonce, payload)
        .map_err(|_| "Encryption failed")?;
    let mut output = nonce.to_vec();
    output.extend(encrypted);
    Ok(output)
}

fn unseal(cipher: &Aes256Gcm, area: &str, key: &str, data: &[u8]) -> Result<Vec<u8>> {
    let (nonce, msg) = data
        .split_at_checked(12)
        .ok_or("Invalid encrypted record")?;
    let aad = format!("{area}:{key}");
    let payload = Payload {
        msg,
        aad: aad.as_bytes(),
    };
    cipher
        .decrypt(Nonce::from_slice(nonce), payload)
        .map_err(|_| "Cannot authenticate stored data".into())
}

impl Store {
    fn open(mut db: Connection, get_key: impl FnOnce(bool) -> Result<Vec<u8>>) -> Result<Self> {
        // Serialize first launch across processes. Never replace a lost key on an existing store.
        let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS kv (
                area TEXT NOT NULL, key TEXT NOT NULL, value BLOB NOT NULL,
                PRIMARY KEY (area, key)
            ) WITHOUT ROWID;",
        )?;
        let check: Option<Vec<u8>> = tx
            .query_row(
                "SELECT value FROM kv WHERE area='meta' AND key='check'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        let empty: bool = tx.query_row("SELECT NOT EXISTS(SELECT 1 FROM kv)", [], |r| r.get(0))?;
        let cipher =
            Aes256Gcm::new_from_slice(&get_key(empty)?).map_err(|_| "Invalid key length")?;
        match check {
            Some(data) => {
                unseal(&cipher, "meta", "check", &data)?;
            }
            None if empty => {
                tx.execute(
                    "INSERT INTO kv VALUES ('meta','check',?1)",
                    [seal(&cipher, "meta", "check", b"v1")?],
                )?;
            }
            None => return Err("Missing key verification record".into()),
        }
        tx.commit()?;
        Ok(Self { db, cipher })
    }

    fn replace_backup(&mut self, local: Items, sync: Items) -> Result<()> {
        let tx = self.db.transaction()?;
        tx.execute(
            "DELETE FROM kv WHERE area IN ('local','sync','summary')",
            [],
        )?;
        write_items(&tx, &self.cipher, "local", local)?;
        write_items(&tx, &self.cipher, "sync", sync)?;
        tx.commit()?;
        Ok(())
    }

    fn run(&mut self, area: Area, operation: Operation) -> Result<Value> {
        if let Operation::Sessions {
            query,
            archived,
            names,
            limit,
        } = &operation
        {
            return sessions::find(
                &self.db,
                &self.cipher,
                &area,
                query,
                *archived,
                names,
                *limit,
            );
        }
        let area = area.name();
        let tx = self.db.transaction()?;
        match operation {
            Operation::Sessions { .. } => unreachable!(),
            Operation::Get { keys } => {
                let mut out = Items::new();
                let mut read = |row: &rusqlite::Row| -> Result<()> {
                    let key: String = row.get(0)?;
                    let data = row.get_ref(1)?.as_blob()?;
                    let json = unseal(&self.cipher, area, &key, data)?;
                    out.insert(key, serde_json::from_slice(&json)?);
                    Ok(())
                };
                if let Some(keys) = keys {
                    let mut stmt =
                        tx.prepare("SELECT key,value FROM kv WHERE area=?1 AND key=?2")?;
                    for key in keys {
                        if let Some(row) = stmt.query([area, &key])?.next()? {
                            read(row)?;
                        }
                    }
                } else {
                    let mut stmt = tx.prepare("SELECT key,value FROM kv WHERE area=?1")?;
                    let mut rows = stmt.query([area])?;
                    while let Some(row) = rows.next()? {
                        read(row)?;
                    }
                }
                return Ok(Value::Object(out));
            }
            Operation::Keys => {
                let mut stmt = tx.prepare("SELECT key FROM kv WHERE area=?1")?;
                let keys = stmt
                    .query_map([area], |row| row.get::<_, String>(0))?
                    .collect::<rusqlite::Result<Vec<String>>>()?;
                return Ok(Value::from(keys));
            }
            Operation::Size => {
                let size: i64 = tx.query_row(
                    "SELECT COALESCE(SUM(length(value)),0) FROM kv WHERE area=?1",
                    [area],
                    |row| row.get(0),
                )?;
                return Ok(Value::from(size));
            }
            Operation::Set { items } => {
                write_items(&tx, &self.cipher, area, items)?;
            }
            Operation::Remove { keys } => {
                let mut stmt = tx.prepare("DELETE FROM kv WHERE area=?1 AND key=?2")?;
                for key in keys {
                    stmt.execute([area, &key])?;
                    if area == "local" && key.starts_with("desktop:chat:") {
                        stmt.execute(["summary", &key])?;
                    }
                }
            }
            Operation::Clear => {
                tx.execute("DELETE FROM kv WHERE area=?1", [area])?;
                if area == "local" {
                    tx.execute("DELETE FROM kv WHERE area='summary'", [])?;
                }
            }
        }
        tx.commit()?;
        Ok(Value::Null)
    }
}

fn write_items(
    tx: &rusqlite::Transaction,
    cipher: &Aes256Gcm,
    area: &str,
    items: Items,
) -> Result<()> {
    let mut stmt = tx.prepare("INSERT OR REPLACE INTO kv VALUES (?1,?2,?3)")?;
    for (key, value) in items {
        if area == "local" {
            sessions::index(tx, cipher, &key, &value)?;
        }
        let data = seal(cipher, area, &key, &serde_json::to_vec(&value)?)?;
        stmt.execute(params![area, key, data])?;
    }
    Ok(())
}

#[tauri::command]
pub async fn init_storage(app: AppHandle) -> std::result::Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if app.try_state::<Mutex<Store>>().is_some() {
            return Ok(());
        }
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let db = Connection::open(dir.join("huddlellm.sqlite3")).map_err(|e| e.to_string())?;
        let store = Store::open(db, |new| load_key(&app.config().identifier, new))
            .map_err(|e| e.to_string())?;
        app.manage(Mutex::new(store));
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn storage(
    app: AppHandle,
    area: Area,
    operation: Operation,
) -> std::result::Result<Value, String> {
    with_store(app, move |store| store.run(area, operation)).await
}

#[tauri::command]
pub async fn replace_backup(
    app: AppHandle,
    local: Items,
    sync: Items,
) -> std::result::Result<(), String> {
    with_store(app, move |store| store.replace_backup(local, sync)).await
}

async fn with_store<T: Send + 'static>(
    app: AppHandle,
    task: impl FnOnce(&mut Store) -> Result<T> + Send + 'static,
) -> std::result::Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app
            .try_state::<Mutex<Store>>()
            .ok_or("Storage has not been opened")?;
        let mut store = state.lock().map_err(|_| "Storage lock failed")?;
        task(&mut store).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn new_store() -> Result<Store> {
        Store::open(Connection::open_in_memory()?, |empty| {
            assert!(empty);
            Ok(vec![17; 32])
        })
    }

    fn items(value: Value) -> Items {
        value.as_object().unwrap().clone()
    }

    #[test]
    fn imported_settings_and_history_survive_reopen_and_are_isolated() -> Result<()> {
        let mut store = new_store()?;
        let local = json!({"same": [null, true, 3], "session:snap:v2:1": {"text":"日本語"}});
        let sync = json!({"same": "value", "providerConfigs": [{"apiKey": "private"}]});
        store.replace_backup(items(local.clone()), items(sync.clone()))?;
        let bytes: Vec<u8> = store.db.query_row(
            "SELECT value FROM kv WHERE key='providerConfigs'",
            [],
            |r| r.get(0),
        )?;
        assert!(!String::from_utf8_lossy(&bytes).contains("private"));
        let mut store = Store::open(store.db, |empty| {
            assert!(!empty);
            Ok(vec![17; 32])
        })?;
        assert_eq!(
            store.run(Area::Local, Operation::Get { keys: None })?,
            local
        );
        let keys = Some(vec!["same".into(), "missing".into()]);
        assert_eq!(
            store.run(Area::Local, Operation::Get { keys })?,
            json!({"same":[null, true, 3]})
        );
        store.run(
            Area::Local,
            Operation::Remove {
                keys: vec!["same".into()],
            },
        )?;
        assert_eq!(
            store.run(Area::Local, Operation::Keys)?,
            json!(["session:snap:v2:1"])
        );
        store.run(Area::Local, Operation::Clear)?;
        assert_eq!(store.run(Area::Local, Operation::Size)?, 0);
        assert_eq!(store.run(Area::Sync, Operation::Get { keys: None })?, sync);
        Ok(())
    }

    #[test]
    fn failed_import_rolls_back_both_namespaces() -> Result<()> {
        let mut store = new_store()?;
        let old = json!({"original":true});
        store.replace_backup(items(old.clone()), items(old.clone()))?;
        store.db.execute_batch(
            "CREATE TRIGGER fail BEFORE INSERT ON kv WHEN NEW.area='sync'
            BEGIN SELECT RAISE(ABORT, 'write failed'); END;",
        )?;
        assert!(store
            .replace_backup(items(json!({"new":1})), items(json!({"new":2})))
            .is_err());
        for area in [Area::Local, Area::Sync] {
            assert_eq!(store.run(area, Operation::Get { keys: None })?, old);
        }
        Ok(())
    }

    #[test]
    fn rejects_swapped_records_and_wrong_key() -> Result<()> {
        let mut store = new_store()?;
        store.run(
            Area::Sync,
            Operation::Set {
                items: items(json!({"a":1,"b":2})),
            },
        )?;
        store.db.execute(
            "UPDATE kv SET value=(SELECT value FROM kv WHERE key='a') WHERE key='b'",
            [],
        )?;
        assert!(store
            .run(Area::Sync, Operation::Get { keys: None })
            .is_err());
        assert!(Store::open(store.db, |_| Ok(vec![20; 32])).is_err());
        Ok(())
    }
}
