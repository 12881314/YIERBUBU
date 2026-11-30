#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(windows)]
mod pet_input;

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder
        .device_event_filter(tauri::DeviceEventFilter::Never)
        .setup(|app| {
            app.wry_plugin(pet_input::PetInput::new(app.handle().clone()));
            Ok(())
        });
    builder
        .run(tauri::generate_context!())
        .expect("failed to start YIERBUBU");
}
