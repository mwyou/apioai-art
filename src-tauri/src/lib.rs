#[cfg(desktop)]
mod close_watch;
mod data_dir;
mod diagnostics;
mod files;
mod http;
mod locale;
mod migrate;
mod proxy;
mod storage;

use tauri::Manager;

#[cfg(target_os = "android")]
#[jni::jni_mangle("com.apioai.art.MainActivity")]
pub fn initCertificateVerifier<'local>(
    mut env: jni::EnvUnowned<'local>,
    _class: jni::objects::JClass<'local>,
    context: jni::objects::JObject<'local>,
) {
    env.with_env(|env| rustls_platform_verifier::android::init_with_env(env, context))
        .resolve::<jni::errors::ThrowRuntimeExAndDefault>();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 日志、存储和 WebView2 都使用数据目录，需最先确定；有待迁移的更改时在此完成迁移
    #[cfg(windows)]
    data_dir::prepare();
    // API 请求使用系统证书库和 ring 加密实现。
    let _ = rustls::crypto::ring::default_provider().install_default();
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder
        // single-instance 需最先注册，第二个实例启动时把已有主窗口带到前台后退出。
        // 开启 deep-link feature 后，第二个实例收到的 deep link 会先转交 deep-link 插件，由前端监听导入
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let Some(win) = app.get_webview_window("main") else {
                return;
            };
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }))
        // 边框由 tauri.conf.json 决定（不用系统边框，见 src/components/TitleBar.tsx），不跟随保存的旧值
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        .difference(tauri_plugin_window_state::StateFlags::DECORATIONS),
                )
                .build(),
        );
    #[cfg(windows)]
    let builder = builder.plugin(diagnostics::plugin());
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_fs::init());
    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // 插件的初始化脚本会替换 window.Notification，前端沿用 Web Notification 的调用即可发出系统通知
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            storage::commands::tasks_get_all,
            storage::commands::task_put,
            storage::commands::tasks_clear,
            storage::commands::tasks_commit_deletion,
            storage::commands::image_get,
            storage::commands::image_meta,
            storage::commands::image_dimensions_update,
            storage::commands::image_put,
            storage::commands::image_delete,
            storage::commands::images_clear,
            storage::commands::image_ids,
            storage::commands::image_paths,
            storage::commands::image_stats,
            storage::commands::thumbnail_get,
            storage::commands::thumbnail_put,
            storage::commands::kv_get_all,
            storage::commands::kv_set,
            storage::commands::kv_remove,
            storage::commands::storage_info,
            #[cfg(desktop)]
            storage::commands::storage_open_dir,
            data_dir::data_dir_notice,
            #[cfg(desktop)]
            data_dir::data_dir_pick,
            #[cfg(desktop)]
            data_dir::data_dir_change,
            locale::set_ui_language,
            diagnostics::log_set_enabled,
            #[cfg(desktop)]
            diagnostics::log_open_dir,
            files::save_file,
            #[cfg(desktop)]
            files::save_dir_pick,
            files::save_dir_begin,
            files::save_write,
            files::save_commit,
            files::save_abort,
            files::download_dir_get,
            #[cfg(desktop)]
            files::download_dir_pick,
            files::download_dir_use,
            #[cfg(desktop)]
            files::download_dir_open,
            #[cfg(desktop)]
            files::download_dir_migrate,
            http::http_send,
            http::http_read,
            http::http_cancel,
            proxy::proxy_get,
            proxy::proxy_set,
            #[cfg(desktop)]
            close_watch::close_ack,
        ])
        .on_window_event(|window, event| {
            #[cfg(desktop)]
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                close_watch::on_close_requested(window);
            }
        })
        .manage(files::SaveDirs::default())
        .manage(files::Writes::default())
        .manage(files::MigrateSource::default())
        .manage(data_dir::PickedDir::default())
        .manage(http::Requests::default())
        // 重载后断开旧页面的请求，并清理尚未提交的临时文件。
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Started {
                webview.state::<http::Requests>().clear();
                webview.state::<files::Writes>().clear();
            }
        })
        .setup(|app| {
            #[cfg(not(windows))]
            {
                data_dir::prepare_app(app.path().app_data_dir()?)?;
                app.handle().plugin(diagnostics::plugin())?;
            }
            data_dir::log_notice();
            // 安装版由 NSIS 注册协议，开发版仅在显式启用时覆盖当前用户的注册。
            #[cfg(all(debug_assertions, windows))]
            if std::env::var_os("APIOAI_ART_REGISTER_DEEP_LINK").is_some() {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(err) = app.deep_link().register_all() {
                    log::error!("注册 deep link 协议失败：{err}");
                }
            }
            // 存储需在主窗口创建前就绪，前端加载后立即会读取任务和图片
            let state = storage::init();
            // WebView2 数据放在数据目录的 webview/ 下，随数据目录走；数据目录不可用时用默认位置，不影响窗口创建
            #[cfg(windows)]
            let webview_dir = state
                .0
                .as_ref()
                .ok()
                .map(|s| s.root().join("webview"))
                .filter(|dir| match std::fs::create_dir_all(dir) {
                    Ok(()) => true,
                    Err(err) => {
                        log::warn!("无法创建 WebView 数据目录，改用默认位置：{err}");
                        false
                    }
                });
            // 代理设置需在主窗口创建前生效，前端加载后立即可能发出请求
            app.manage(proxy::Proxy::load(&state));
            app.manage(state);
            // WebView2 在页面加载出来之前是白色背景，深色模式下启动会白闪。页面只跟随系统主题，
            // 创建窗口时就按系统主题设为 body 的背景色（bg-gray-50 / dark:bg-gray-950）；窗口建好后再设置为时已晚。
            // 读取失败时按浅色处理
            #[cfg(windows)]
            let dark = windows_registry::CURRENT_USER
                .open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
                .and_then(|key| key.get_u32("AppsUseLightTheme"))
                .is_ok_and(|light| light == 0);
            #[cfg(not(windows))]
            let dark = false;
            let bg = if dark {
                tauri::window::Color(3, 7, 18, 255)
            } else {
                tauri::window::Color(249, 250, 251, 255)
            };
            // 主窗口在 tauri.conf.json 中设为 create: false，改由代码创建以便拦截新窗口。
            // 外部链接由前端转给系统浏览器，其余 target="_blank" 和 window.open 一律拒绝，避免出现不受管理的 WebView2 弹窗
            let builder = tauri::WebviewWindowBuilder::from_config(
                app.handle(),
                &app.config().app.windows[0],
            )?;
            #[cfg(desktop)]
            let builder = builder
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .title(locale::text("APIOAI-ART"));
            #[cfg(windows)]
            let builder = match webview_dir {
                Some(dir) => builder.data_directory(dir),
                None => builder,
            };
            builder.background_color(bg).build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("启动应用失败")
        // 退出时不会析构托管状态，保存中途关闭窗口需在此删除临时文件
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<files::Writes>().clear();
            }
        })
}
