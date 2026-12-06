use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

use serde::Deserialize;
use tauri::WebviewWindow;

use crate::data_dir;

static ENGLISH: AtomicBool = AtomicBool::new(false);
static CATALOG: OnceLock<HashMap<String, String>> = OnceLock::new();
// 数据目录缺失时，启动对话框无法从数据库读取语言。
const PREFERENCE: &str = "ui-language";

#[derive(Deserialize, PartialEq)]
pub enum UiLanguage {
    #[serde(rename = "zh-CN")]
    Chinese,
    #[serde(rename = "en")]
    English,
}

pub fn load(base: &Path) {
    let english = fs::read_to_string(base.join(PREFERENCE)).is_ok_and(|s| s.trim() == "en");
    ENGLISH.store(english, Ordering::Relaxed);
}

pub fn text(source: &str) -> &str {
    if !ENGLISH.load(Ordering::Relaxed) {
        return source;
    }
    CATALOG
        .get_or_init(|| serde_json::from_str(include_str!("../../src/locales/en.json")).unwrap())
        .get(source)
        .map(String::as_str)
        .unwrap_or(source)
}

pub fn message(source: &str, values: &[&str]) -> String {
    let template = text(source);
    let mut parts = template.split('{');
    let mut result = parts.next().unwrap_or_default().to_string();
    for part in parts {
        if let Some((index, tail)) = part.split_once('}') {
            if let Some(value) = index.parse::<usize>().ok().and_then(|n| values.get(n)) {
                result.push_str(value);
                result.push_str(tail);
                continue;
            }
        }
        result.push('{');
        result.push_str(part);
    }
    result
}

#[tauri::command]
pub fn set_ui_language(window: WebviewWindow, language: UiLanguage) -> Result<(), String> {
    let english = language == UiLanguage::English;
    let previous = ENGLISH.swap(english, Ordering::Relaxed);
    #[cfg(desktop)]
    window
        .set_title(text("APIOAI-ART"))
        .map_err(|err| err.to_string())?;
    if previous != english {
        let base = data_dir::base_dir().map_err(|err| err.to_string())?;
        data_dir::write_atomic(&base.join(PREFERENCE), if english { "en" } else { "zh-CN" })
            .map_err(|err| err.to_string())?;
    }
    Ok(())
}
