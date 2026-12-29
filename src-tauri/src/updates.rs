#[cfg(target_os = "macos")]
use std::process::Command;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::async_runtime::block_on;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::store::Writer;

const BETWEEN_CHECKS: Duration = Duration::from_secs(4 * 60 * 60);
const AFTER_A_FAILURE: Duration = Duration::from_secs(2 * 60);

#[derive(Default)]
pub struct Newer(Mutex<Option<Update>>);

impl Newer {
    fn get(&self) -> Option<Update> {
        self.0.lock().ok()?.clone()
    }
}

pub fn watch(app: AppHandle) {
    thread::spawn(move || {
        loop {
            let checked = app.updater().and_then(|updater| block_on(updater.check()));
            let wait = match checked {
                Ok(Some(update)) => {
                    let version = update.version.clone();
                    if let Ok(mut newer) = app.state::<Newer>().0.lock() {
                        *newer = Some(update);
                    }
                    let _ = app.emit("newer-version", version);
                    BETWEEN_CHECKS
                }
                Ok(None) => BETWEEN_CHECKS,
                Err(_) => AFTER_A_FAILURE,
            };
            thread::sleep(wait);
        }
    });
}

#[tauri::command]
pub fn newer_version(newer: State<Newer>) -> Option<String> {
    newer.get().map(|update| update.version)
}

#[tauri::command]
pub async fn update(app: AppHandle) -> Result<(), String> {
    let update = app
        .state::<Newer>()
        .get()
        .ok_or("there is no newer version")?;
    let package = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.state::<Writer>().flush();
    update.install(package).map_err(|e| e.to_string())?;
    reopen(&app);
    Ok(())
}

#[cfg(target_os = "macos")]
fn reopen(app: &AppHandle) {
    let binary = tauri::process::current_binary(&app.env()).unwrap_or_default();
    let opened = binary
        .ancestors()
        .nth(3)
        .map(|bundle| Command::new("/usr/bin/open").arg("-n").arg(bundle).status());
    match opened {
        Some(Ok(status)) if status.success() => app.exit(0),
        _ => app.restart(),
    }
}

#[cfg(not(target_os = "macos"))]
fn reopen(app: &AppHandle) {
    app.restart();
}
