use serde::Serialize;
use std::fs;
use std::path::Path;
#[cfg(not(debug_assertions))]
use tauri_plugin_updater::UpdaterExt;

const MAX_PROJECT_FILE_BYTES: u64 = 25 * 1024 * 1024;
const DEFAULT_PROJECT_FILE_NAME: &str = "lcd-character-generator.json";

#[derive(Debug, Serialize)]
pub struct OpenedProject {
    name: String,
    path: String,
    content: String,
}

fn sanitize_file_name(default_name: Option<String>) -> String {
    let raw = default_name.unwrap_or_default();
    let cleaned: String = raw
        .chars()
        .filter(|c| *c != '/' && *c != '\\' && *c != '\0')
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        DEFAULT_PROJECT_FILE_NAME.to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
fn save_project_file(content: String, default_name: Option<String>) -> Result<Option<String>, String> {
    let file_name = sanitize_file_name(default_name);
    let dialog = rfd::FileDialog::new()
        .add_filter("JSON", &["json"])
        .set_file_name(&file_name);

    let Some(path) = dialog.save_file() else {
        return Ok(None);
    };

    fs::write(&path, content.as_bytes())
        .map_err(|err| format!("Не удалось сохранить файл {}: {err}", path.display()))?;

    Ok(Some(path.to_string_lossy().to_string()))
}

#[tauri::command]
fn open_project_file() -> Result<Option<OpenedProject>, String> {
    let Some(path) = rfd::FileDialog::new()
        .add_filter("JSON", &["json"])
        .pick_file()
    else {
        return Ok(None);
    };

    let metadata = fs::metadata(&path)
        .map_err(|err| format!("Не удалось получить информацию о файле {}: {err}", path.display()))?;

    if metadata.len() > MAX_PROJECT_FILE_BYTES {
        return Err(format!(
            "FILE_TOO_LARGE: file is too large ({} bytes, maximum {} bytes)",
            metadata.len(),
            MAX_PROJECT_FILE_BYTES
        ));
    }

    let content = fs::read_to_string(&path)
        .map_err(|err| format!("Не удалось прочитать файл {}: {err}", path.display()))?;

    let name = Path::new(&path)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "project.json".to_string());

    Ok(Some(OpenedProject {
        name,
        path: path.to_string_lossy().to_string(),
        content,
    }))
}

#[tauri::command]
fn copy_text(text: String) -> Result<(), String> {
    let mut clipboard =
        arboard::Clipboard::new().map_err(|err| format!("Буфер обмена недоступен: {err}"))?;
    clipboard
        .set_text(text)
        .map_err(|err| format!("Не удалось скопировать текст: {err}"))
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err("Разрешены только ссылки http:// и https://".to_string());
    }

    open::that(&url).map_err(|err| format!("Не удалось открыть ссылку: {err}"))
}

#[cfg(not(debug_assertions))]
async fn install_available_update(app: tauri::AppHandle) -> tauri_plugin_updater::Result<bool> {
    let updater = app.updater()?;
    let Some(update) = updater.check().await? else {
        return Ok(false);
    };

    update.download_and_install(|_, _| {}, || {}).await?;
    Ok(true)
}

#[cfg(not(debug_assertions))]
fn spawn_update_check(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        match install_available_update(app.clone()).await {
            Ok(true) => {
                // На Windows установщик обновления сам перезапускает приложение
                #[cfg(not(target_os = "windows"))]
                app.restart();
            }
            Ok(false) => {}
            Err(error) => eprintln!("[updater] update check failed: {error}"),
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            #[cfg(not(debug_assertions))]
            spawn_update_check(app.handle().clone());
            #[cfg(debug_assertions)]
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            save_project_file,
            open_project_file,
            copy_text,
            open_external
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
