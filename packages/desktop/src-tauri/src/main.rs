#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod storage;

use serde_json::Value;
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

// Each /btw popup owns a snapshot. It is never added to the persisted history or the URL.
#[derive(Default)]
struct BtwContexts(Mutex<HashMap<String, Value>>);

#[tauri::command]
async fn open_btw(app: AppHandle, window: WebviewWindow, context: Value) -> Result<(), String> {
    static NEXT_ID: AtomicU64 = AtomicU64::new(1);
    if window.label() != "main" {
        return Err("Only the main window can open a chat".into());
    }
    let label = format!("btw-{}", NEXT_ID.fetch_add(1, Ordering::Relaxed));
    let contexts = app.state::<BtwContexts>();
    contexts
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .insert(label.clone(), context);
    let result = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html#/btw".into()))
        .title("HuddleLLM · BTW")
        .inner_size(840.0, 680.0)
        .min_inner_size(480.0, 360.0)
        .disable_drag_drop_handler()
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .build();
    if let Err(error) = result {
        contexts.0.lock().map_err(|e| e.to_string())?.remove(&label);
        return Err(error.to_string());
    }
    Ok(())
}

#[tauri::command]
fn btw_context(
    window: WebviewWindow,
    contexts: tauri::State<BtwContexts>,
) -> Result<Value, String> {
    contexts
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .get(window.label())
        .cloned()
        .ok_or_else(|| "Chat context not found".into())
}

fn main() {
    tauri::Builder::default()
        .manage(BtwContexts::default())
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("navigation")
                .on_navigation(|webview, url| {
                    if tauri::is_dev() {
                        return webview
                            .config()
                            .build
                            .dev_url
                            .as_ref()
                            .is_some_and(|dev| dev.origin() == url.origin());
                    }
                    matches!(
                        (url.scheme(), url.host_str(), url.port()),
                        ("tauri", Some("localhost"), None)
                            | ("http" | "https", Some("tauri.localhost"), None)
                    )
                })
                .build(),
        )
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                if let Ok(mut contexts) = window.state::<BtwContexts>().0.lock() {
                    contexts.remove(window.label());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            storage::init_storage,
            storage::storage,
            storage::replace_backup,
            open_btw,
            btw_context
        ])
        .run(tauri::generate_context!())
        .expect("Failed to start HuddleLLM");
}
