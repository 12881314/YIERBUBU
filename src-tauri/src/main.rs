#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
mod pet_input;

fn main() {
    let mut context = tauri::generate_context!();
    if cfg!(windows) {
        for window in &mut context.config_mut().app.windows {
            if window.label == "main" {
                window.create = false;
            }
        }
    }

    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder
        .device_event_filter(tauri::DeviceEventFilter::Never)
        .setup(|app| {
            let menu = tauri::menu::MenuBuilder::new(app)
                .text("quit", "退出")
                .build()?;
            let tray = app
                .tray_by_id("pet-tray")
                .expect("Windows tray is configured");
            tray.set_menu(Some(menu))?;
            tray.on_menu_event(|app, event| {
                if event.id() == "quit" {
                    app.exit(0);
                }
            });

            app.wry_plugin(pet_input::PetInput::new(app.handle().clone()));
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|window| window.label == "main")
                .expect("desktop pet window is configured");
            // Windows keeps owned windows out of the taskbar, including when they gain focus.
            let owner = tray.with_inner_tray_icon(|icon| icon.window_handle() as usize)?;
            tauri::WebviewWindowBuilder::from_config(app, config)?
                .owner_raw(windows::Win32::Foundation::HWND(owner as *mut _))
                .build()?;
            Ok(())
        });
    builder.run(context).expect("failed to start YIERBUBU");
}
