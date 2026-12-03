#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

mod desktop;
#[cfg(windows)]
mod pet_input;

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            desktop::focus_existing(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ));
    #[cfg(windows)]
    let builder = builder.device_event_filter(tauri::DeviceEventFilter::Never);

    builder
        .setup(desktop::setup)
        .invoke_handler(tauri::generate_handler![
            desktop::get_pet_settings,
            desktop::set_pet_preference,
            desktop::open_pet_settings,
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                match event {
                    tauri::WindowEvent::Moved(position) => {
                        desktop::remember_position(window.app_handle(), *position);
                    }
                    tauri::WindowEvent::CloseRequested { .. } => window.app_handle().exit(0),
                    _ => {}
                }
            }
            #[cfg(windows)]
            if window.label() == "settings" {
                match event {
                    tauri::WindowEvent::Focused(focused) => {
                        desktop::set_settings_focus(window.app_handle(), *focused);
                    }
                    tauri::WindowEvent::Destroyed => {
                        desktop::set_settings_focus(window.app_handle(), false);
                    }
                    _ => {}
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to build YIERBUBU")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                desktop::flush_settings(app);
            }
        });
}
