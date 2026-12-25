// Hides the extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

/// Opens the system print dialog for the page (Print report). The web view's own window.print() does nothing here.
#[tauri::command]
fn print_page(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|error| error.to_string())
}

// The window shows the station build of the frontend (npm run build:station). Start with `--kiosk`, or set
// ZOVIVE_KIOSK=1, to open it full screen for a dedicated base station screen.
fn main() {
    let kiosk = std::env::args().any(|arg| arg == "--kiosk")
        || std::env::var("ZOVIVE_KIOSK").map_or(false, |value| value == "1");
    tauri::Builder::default()
        // Updates: checks the signed latest.json in GitHub Releases (plugins.updater in tauri.conf.json).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![print_page])
        .setup(move |app| {
            if kiosk {
                if let Some(window) = app.get_webview_window("main") {
                    window.set_fullscreen(true)?;
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the ZOVIVE station application failed to start");
}
