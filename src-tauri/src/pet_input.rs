use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, EventLoopMessage, EventTarget, Manager};
use tauri_runtime_wry::{
    tao::{
        event::{DeviceEvent, ElementState, Event},
        event_loop::{ControlFlow, EventLoopProxy, EventLoopWindowTarget},
        keyboard::KeyCode,
    },
    Context, EventLoopIterationContext, Message, Plugin, PluginBuilder, WebContextStore,
};

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum PetAction {
    Key { code: String, down: bool },
    Mouse { dx: f64, dy: f64 },
    Activity,
    Reset,
}

pub struct PetInput {
    app: AppHandle,
    mouse_delta: (f64, f64),
    last_mouse: Option<Instant>,
}

impl PetInput {
    pub fn new(app: AppHandle) -> Self {
        Self {
            app,
            mouse_delta: (0.0, 0.0),
            last_mouse: None,
        }
    }

    fn send(&self, action: PetAction) {
        let _ = self
            .app
            .emit_to(EventTarget::window("main"), "pet-input", action);
    }

    fn flush_mouse(&mut self) {
        let (dx, dy) = std::mem::take(&mut self.mouse_delta);
        self.send(PetAction::Mouse { dx, dy });
        self.last_mouse = Some(Instant::now());
    }
}

impl PluginBuilder<EventLoopMessage> for PetInput {
    type Plugin = Self;

    fn build(self, _: Context<EventLoopMessage>) -> Self {
        self
    }
}

impl Plugin<EventLoopMessage> for PetInput {
    fn on_event(
        &mut self,
        event: &Event<Message<EventLoopMessage>>,
        _: &EventLoopWindowTarget<Message<EventLoopMessage>>,
        _: &EventLoopProxy<Message<EventLoopMessage>>,
        _: &mut ControlFlow,
        _: EventLoopIterationContext<'_, EventLoopMessage>,
        _: &WebContextStore,
    ) -> bool {
        if let Event::DeviceEvent { event, .. } = event {
            if !self.app.state::<crate::desktop::Desktop>().input_enabled() {
                self.mouse_delta = (0.0, 0.0);
                self.last_mouse = None;
                return false;
            }
            match event {
                DeviceEvent::Key(key) => {
                    let code = match key.physical_key {
                        KeyCode::SuperLeft => "MetaLeft".into(),
                        KeyCode::SuperRight => "MetaRight".into(),
                        KeyCode::Unidentified(_) => {
                            self.send(PetAction::Activity);
                            return false;
                        }
                        code => code.to_string(),
                    };
                    self.send(PetAction::Key {
                        code,
                        down: key.state == ElementState::Pressed,
                    });
                }
                DeviceEvent::MouseMotion { delta, .. } => {
                    self.mouse_delta.0 += delta.0;
                    self.mouse_delta.1 += delta.1;
                    if self
                        .last_mouse
                        .is_none_or(|last| last.elapsed() >= Duration::from_millis(16))
                    {
                        self.flush_mouse();
                    }
                }
                DeviceEvent::Button {
                    state: ElementState::Pressed,
                    ..
                }
                | DeviceEvent::MouseWheel { .. } => self.flush_mouse(),
                DeviceEvent::Button {
                    state: ElementState::Released,
                    ..
                } => self.send(PetAction::Activity),
                DeviceEvent::Removed => self.send(PetAction::Reset),
                _ => {}
            }
        }
        false
    }
}
