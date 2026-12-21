#![cfg(not(windows))]
#![allow(dead_code)]

use std::sync::{Arc, Mutex};

use crate::island_state::SharedIslandState;

pub struct HotkeyBus {
    pub pending_events: Vec<String>,
    pub circlex_combo: String,
    pub dirty: bool,
}

pub type SharedHotkeyBus = Arc<Mutex<HotkeyBus>>;

pub fn new_shared_hotkey_bus() -> SharedHotkeyBus {
    Arc::new(Mutex::new(HotkeyBus {
        pending_events: Vec::new(),
        circlex_combo: "Ctrl+Shift+C".to_string(),
        dirty: false,
    }))
}

pub fn drain_pending_events(bus: &SharedHotkeyBus) -> (Vec<String>, String) {
    if let Ok(mut guard) = bus.lock() {
        let evs = std::mem::take(&mut guard.pending_events);
        return (evs, guard.circlex_combo.clone());
    }
    (Vec::new(), "Ctrl+Shift+C".to_string())
}

pub fn set_circlex_hotkey(bus: &SharedHotkeyBus, combo: &str) -> String {
    let clean = combo.trim();
    if let Ok(mut guard) = bus.lock() {
        if !clean.is_empty() {
            guard.circlex_combo = clean.to_string();
            guard.dirty = true;
        }
        return guard.circlex_combo.clone();
    }
    "Ctrl+Shift+C".to_string()
}

pub fn start_global_hotkey_thread(
    _bus: SharedHotkeyBus,
    _island_state: SharedIslandState,
    _subsystem_port: u16,
    _session_token: String,
) {
}
