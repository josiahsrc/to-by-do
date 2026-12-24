#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod store;

use std::path::PathBuf;
use std::sync::Mutex;

use store::{Doc, Files, Writer};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_window_state::StateFlags;

struct Saved(Mutex<Result<Option<Doc>, String>>);

#[tauri::command]
fn load(saved: State<Saved>) -> Result<Option<Doc>, String> {
    saved.0.lock().map_err(|e| e.to_string())?.clone()
}

#[tauri::command]
fn save(writer: State<Writer>, revision: f64, doc: Doc) -> Result<(), String> {
    writer.save(revision, doc)
}

#[tauri::command]
fn ready(app: AppHandle) {
    reveal(&app);
}

fn reveal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn data_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    match std::env::var_os("TO_BY_DO_DATA_DIR") {
        Some(dir) => Ok(PathBuf::from(dir)),
        None => app.path().app_data_dir(),
    }
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item =
        |id: &str, label: &str, keys: &str| MenuItem::with_id(app, id, label, true, Some(keys));
    let line = || PredefinedMenuItem::separator(app);
    let name = &app.package_info().name;
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                name,
                true,
                &[
                    &PredefinedMenuItem::about(app, None, Some(AboutMetadata::default()))?,
                    &line()?,
                    &PredefinedMenuItem::hide(app, None)?,
                    &PredefinedMenuItem::hide_others(app, None)?,
                    &PredefinedMenuItem::show_all(app, None)?,
                    &line()?,
                    &PredefinedMenuItem::quit(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "File",
                true,
                &[
                    &item("new", "New Item", "Cmd+N")?,
                    &line()?,
                    &item("clean", "Clean Up", "Cmd+K")?,
                    &item("archive", "Archive", "Cmd+Shift+A")?,
                    &line()?,
                    &item("close", "Close", "Cmd+W")?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &item("undo", "Undo", "Cmd+Z")?,
                    &item("redo", "Redo", "Cmd+Shift+Z")?,
                    &line()?,
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(app, None)?,
                    &PredefinedMenuItem::maximize(app, None)?,
                    &PredefinedMenuItem::fullscreen(app, None)?,
                ],
            )?,
        ],
    )
}

fn main() {
    tauri::Builder::default()
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .menu(menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "close" => app.exit(0),
            id => {
                let _ = app.emit("command", id);
            }
        })
        .setup(|app| {
            let files = Files::new(&data_dir(app.handle())?)?;
            app.manage(Saved(Mutex::new(files.load().map_err(|e| e.to_string()))));
            let handle = app.handle().clone();
            app.manage(Writer::start(files, move |error| {
                let _ = handle.emit("save-failed", error);
            }));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![load, save, ready])
        .build(tauri::generate_context!())
        .expect("To by do could not start")
        .run(|app, event| match event {
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => reveal(app),
            RunEvent::Exit => app.state::<Writer>().flush(),
            _ => {}
        });
}
