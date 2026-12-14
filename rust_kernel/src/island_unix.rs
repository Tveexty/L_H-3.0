#![cfg(not(windows))]

use crate::island_state::SharedIslandState;

pub fn start_overlay_thread(_shared: SharedIslandState) {}

pub fn notify_overlay_update(_shared: &SharedIslandState) {}

pub fn set_temp_hidden(shared: &SharedIslandState, hidden: bool) {
    if let Ok(mut st) = shared.lock() {
        st.temp_hidden = hidden;
    }
}

pub fn is_native_overlay_active(shared: &SharedIslandState) -> bool {
    shared
        .lock()
        .map(|s| s.visible && !s.temp_hidden)
        .unwrap_or(false)
}
