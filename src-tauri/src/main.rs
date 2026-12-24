#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod images;
mod pdf;
mod store;
mod updates;

use std::path::PathBuf;
use std::sync::Mutex;

use images::Images;
use store::{Doc, Files, Writer};
use tauri::http::{Response, header::CONTENT_TYPE};
use tauri::ipc::{InvokeBody, Request};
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
fn add_image(images: State<Images>, request: Request) -> Result<String, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => images.add(bytes).map_err(|e| e.to_string()),
        InvokeBody::Json(_) => Err("expected the bytes of an image".into()),
    }
}

#[tauri::command(async)]
fn save_pdf(app: AppHandle, images: State<Images>, note: pdf::Note) -> Result<String, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let bytes = pdf::draw(&note, |name| images.read(name).map(|(_, bytes)| bytes))?;
    pdf::save(&dir, &note.title, &bytes).map_err(|e| e.to_string())
}

#[tauri::command]
fn ready(app: AppHandle) {
    reveal(&app);
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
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
    Menu::with_items(
        app,
        &[
            #[cfg(target_os = "macos")]
            &Submenu::with_items(
                app,
                &app.package_info().name,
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
                    &item("new", "New Item", "CmdOrCtrl+N")?,
                    &line()?,
                    &item("clean", "Clean", "CmdOrCtrl+Shift+K")?,
                    &item("prune", "Prune", "CmdOrCtrl+K")?,
                    &item("archive", "Archive", "CmdOrCtrl+Shift+A")?,
                    &line()?,
                    &item("close", "Close", "CmdOrCtrl+W")?,
                    #[cfg(not(target_os = "macos"))]
                    &item("quit", "Quit", "Ctrl+Q")?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &item("undo", "Undo", "CmdOrCtrl+Z")?,
                    &item("redo", "Redo", "CmdOrCtrl+Shift+Z")?,
                    &line()?,
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?,
            #[cfg(target_os = "macos")]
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
            #[cfg(not(target_os = "macos"))]
            &Submenu::with_items(
                app,
                "Help",
                true,
                &[&PredefinedMenuItem::about(
                    app,
                    Some("About To by do"),
                    Some(AboutMetadata {
                        name: Some(app.package_info().name.clone()),
                        version: Some(app.package_info().version.to_string()),
                        icon: app.default_window_icon().cloned(),
                        ..Default::default()
                    }),
                )?],
            )?,
        ],
    )
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(not(target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
        }
        reveal(app);
    }));
    builder
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_uri_scheme_protocol("note", |context, request| {
            let name = request.uri().path().trim_start_matches('/');
            match context.app_handle().state::<Images>().read(name) {
                Some((mime, bytes)) => Response::builder().header(CONTENT_TYPE, mime).body(bytes),
                None => Response::builder().status(404).body(Vec::new()),
            }
            .unwrap_or_default()
        })
        .menu(menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "close" | "quit" => app.exit(0),
            id => {
                let _ = app.emit("command", id);
            }
        })
        .setup(|app| {
            let dir = data_dir(app.handle())?;
            let files = Files::new(&dir)?;
            let images = Images::new(&dir);
            let saved = files.load().map_err(|e| e.to_string());
            if saved.is_ok() {
                let _ = images.sweep();
            }
            app.manage(images);
            app.manage(Saved(Mutex::new(saved)));
            let handle = app.handle().clone();
            app.manage(Writer::start(files, move |error| {
                let _ = handle.emit("save-failed", error);
            }));
            app.manage(updates::Newer::default());
            updates::watch(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if cfg!(target_os = "macos")
                && let WindowEvent::CloseRequested { api, .. } = event
            {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            load,
            save,
            add_image,
            save_pdf,
            ready,
            quit,
            updates::newer_version,
            updates::update
        ])
        .build(tauri::generate_context!())
        .expect("To by do could not start")
        .run(|app, event| match event {
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => reveal(app),
            RunEvent::Exit => app.state::<Writer>().flush(),
            _ => {}
        });
}
