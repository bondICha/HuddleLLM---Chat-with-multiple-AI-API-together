use super::{seal, unseal, Area, Items, Result};
use rusqlite::{params, Connection};
use serde_json::{json, Value};

const PREFIX: &str = "desktop:chat:";

// Only the stable ID is visible to SQLite. The title, date, pin and excerpt
// use the same authenticated encryption as the conversation, with separate AAD.
pub(super) fn index(
    db: &Connection,
    cipher: &super::Aes256Gcm,
    key: &str,
    session: &Value,
) -> Result<()> {
    let Some(id) = key.strip_prefix(PREFIX) else {
        return Ok(());
    };
    if id.is_empty()
        || session["id"].as_str() != Some(id)
        || !session["updated"].is_u64()
        || !session["bots"].is_array()
    {
        return Err("Invalid desktop session".into());
    }
    let mut summary = Items::new();
    for field in [
        "id", "title", "updated", "created", "kind", "bots", "pinned", "archived", "layout",
    ] {
        summary.insert(field.into(), session[field].clone());
    }
    let mut count = 0;
    let mut preview = String::new();
    for messages in session["messages"]
        .as_object()
        .ok_or("Missing messages")?
        .values()
    {
        let list = messages.as_array().ok_or("Invalid session messages")?;
        count += list.len();
        if preview.is_empty() {
            if let Some(text) = list
                .iter()
                .rev()
                .filter_map(|m| m["text"].as_str())
                .find(|s| !s.trim().is_empty())
            {
                preview = text.chars().take(140).collect();
            }
        }
    }
    summary.insert("count".into(), json!(count));
    summary.insert("preview".into(), json!(preview));
    let blob = seal(cipher, "summary", key, &serde_json::to_vec(&summary)?)?;
    db.execute(
        "INSERT OR REPLACE INTO kv VALUES ('summary',?1,?2)",
        params![key, blob],
    )?;
    Ok(())
}

// Search one record at a time. Never put plaintext in a full-text index or
// return the complete collection of transcripts to the WebView.
pub(super) fn find(
    db: &Connection,
    cipher: &super::Aes256Gcm,
    area: &Area,
    query: &str,
    archived: bool,
    names: &[String],
    limit: usize,
) -> Result<Value> {
    if !matches!(area, Area::Local) {
        return Err("Local sessions only".into());
    }
    let q = query.trim().to_lowercase();
    let mut stmt = db.prepare("SELECT key,value FROM kv WHERE area='summary'")?;
    let mut body = db.prepare("SELECT value FROM kv WHERE area='local' AND key=?1")?;
    let mut rows = stmt.query([])?;
    let mut matches = Vec::new();
    while let Some(row) = rows.next()? {
        let key: String = row.get(0)?;
        let mut item: Value = serde_json::from_slice(&unseal(
            cipher,
            "summary",
            &key,
            row.get_ref(1)?.as_blob()?,
        )?)?;
        if item["archived"].as_bool().unwrap_or(false) != archived {
            continue;
        }
        let contains = |s: &str| s.to_lowercase().contains(&q);
        let name_hit = item["bots"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|v| names.get(v.as_u64()? as usize))
            .any(|name| contains(name));
        if !q.is_empty() && !name_hit && !contains(item["title"].as_str().unwrap_or("")) {
            let bytes: Vec<u8> = body.query_row([&key], |r| r.get(0))?;
            let value: Value = serde_json::from_slice(&unseal(cipher, "local", &key, &bytes)?)?;
            let hit = value["messages"]
                .as_object()
                .into_iter()
                .flat_map(|m| m.values())
                .filter_map(Value::as_array)
                .flatten()
                .filter_map(|m| m["text"].as_str())
                .find(|text| contains(text));
            let Some(text) = hit else { continue };
            let folded = text.to_lowercase();
            let before = folded[..folded.find(&q).unwrap_or(0)].chars().count();
            let start = before.saturating_sub(35);
            let excerpt: String = text.chars().skip(start).take(160).collect();
            item["preview"] = json!(if start > 0 {
                format!("…{excerpt}")
            } else {
                excerpt
            });
        }
        matches.push(item);
    }
    matches.sort_by_cached_key(|s| {
        std::cmp::Reverse((
            s["pinned"].as_bool().unwrap_or(false),
            s["updated"].as_u64().unwrap_or(0),
        ))
    });
    let count = matches.len();
    matches.truncate(limit.clamp(1, 50000));
    Ok(json!({"items":matches, "total":count}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::{Operation, Store};
    use rusqlite::Connection;

    fn doc(id: &str, updated: u64, pinned: bool) -> Value {
        json!({"id":id, "kind":"single","title":"Unpublished title","updated":updated,
            "bots":[0],"pinned":pinned,"messages":{"0":[{"text":"No match"},{"text":"テスト ANSWER"}]}})
    }
    fn results(s: &mut Store, query: &str) -> Result<Value> {
        s.run(
            Area::Local,
            Operation::Sessions {
                query: query.into(),
                archived: false,
                names: vec!["Bot".into()],
                limit: 20,
            },
        )
    }
    #[test]
    fn searchable_after_restart_and_atomic_backup_restore() -> Result<()> {
        let mut s = Store::open(Connection::open_in_memory()?, |_| Ok(vec![9; 32]))?;
        let mut local = Items::new();
        local.insert("desktop:chat:a".into(), doc("a", 10, true));
        local.insert("desktop:chat:b".into(), doc("b", 20, false));
        s.replace_backup(local.clone(), Items::new())?;
        let mut s = Store::open(s.db, |_| Ok(vec![9; 32]))?;
        let hits = results(&mut s, "テスト answer")?;
        assert_eq!(hits["items"][0]["id"], "a");
        assert_eq!(hits["total"], 2);
        assert_eq!(results(&mut s, "bot")?["total"], 2);
        let blobs =
            s.db.prepare("SELECT value FROM kv WHERE area='summary'")?
                .query_map([], |r| r.get::<_, Vec<u8>>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
        assert!(blobs
            .iter()
            .all(|b| !String::from_utf8_lossy(b).contains("Unpublished")));
        local.insert("desktop:chat:c".into(), doc("wrong", 30, false));
        assert!(s.replace_backup(local, Items::new()).is_err());
        assert_eq!(results(&mut s, "")?["total"], 2);
        Ok(())
    }
    #[test]
    fn update_and_removal_do_not_leave_stale_results() -> Result<()> {
        let mut s = Store::open(Connection::open_in_memory()?, |_| Ok(vec![8; 32]))?;
        let mut record = doc("a", 10, false);
        for text in ["previous", "changed"] {
            record["messages"]["0"][1]["text"] = json!(text);
            let items = Items::from_iter([("desktop:chat:a".into(), record.clone())]);
            s.run(Area::Local, Operation::Set { items })?;
        }
        assert_eq!(results(&mut s, "previous")?["total"], 0);
        assert_eq!(results(&mut s, "changed")?["total"], 1);
        s.run(
            Area::Local,
            Operation::Remove {
                keys: vec!["desktop:chat:a".into()],
            },
        )?;
        assert_eq!(results(&mut s, "")?["total"], 0);
        Ok(())
    }
}
