use std::sync::{Arc, Mutex};
use std::time::Instant;

use crate::security::{json_escape, parse_json};

#[derive(Debug, Clone)]
pub struct IslandOverlayState {
    pub visible: bool,
    pub temp_hidden: bool,
    pub expanded: bool,
    pub capsule_x: f64,
    pub capsule_y: f64,
    pub capsule_w: f64,
    pub capsule_h: f64,
    pub capsule_radius: f64,
    pub bubble_active: bool,
    pub bubble_x: f64,
    pub bubble_y: f64,
    pub bubble_size: f64,
    pub primary_kind: String,
    pub secondary_kind: String,
    pub title: String,
    pub subtitle: String,
    pub source_app: String,
    pub dominant_hex: String,
    pub material: String,
    pub music_style: String,
    pub track_banner_enabled: bool,
    pub lyrics_enabled: bool,
    pub lyrics_word_highlight: bool,
    pub wave_seekbar_enabled: bool,
    pub is_playing: bool,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub timer_text: String,
    pub urgent_red: bool,
    pub progress_pct: i32,
    pub net_down_mbps: f64,
    pub net_up_mbps: f64,
    pub battery_percent: i32,
    pub lyric_line: String,
    pub next_lyric_line: String,
    pub lyric_words: Vec<String>,
    pub active_word_idx: i32,
    pub active_word_progress: f64,
    pub track_key: String,
    pub cover_rgb: Vec<u8>,
    pub pending_actions: Vec<String>,
    pub last_sync_at: Instant,
    pub sync_count: u64,
}

impl Default for IslandOverlayState {
    fn default() -> Self {
        Self {
            visible: true,
            temp_hidden: false,
            expanded: false,
            capsule_x: 0.0,
            capsule_y: 10.0,
            capsule_w: 156.0,
            capsule_h: 34.0,
            capsule_radius: 22.0,
            bubble_active: false,
            bubble_x: 112.0,
            bubble_y: 10.0,
            bubble_size: 34.0,
            primary_kind: "idle".to_string(),
            secondary_kind: String::new(),
            title: "Luma OS".to_string(),
            subtitle: String::new(),
            source_app: String::new(),
            dominant_hex: "#38bdf8".to_string(),
            material: "pitch_black".to_string(),
            music_style: "flow_wave".to_string(),
            track_banner_enabled: true,
            lyrics_enabled: true,
            lyrics_word_highlight: true,
            wave_seekbar_enabled: true,
            is_playing: false,
            position_sec: 0.0,
            duration_sec: 0.0,
            timer_text: String::new(),
            urgent_red: false,
            progress_pct: 0,
            net_down_mbps: 0.0,
            net_up_mbps: 0.0,
            battery_percent: 100,
            lyric_line: String::new(),
            next_lyric_line: String::new(),
            lyric_words: Vec::new(),
            active_word_idx: -1,
            active_word_progress: 0.0,
            track_key: String::new(),
            cover_rgb: Vec::new(),
            pending_actions: Vec::new(),
            last_sync_at: Instant::now(),
            sync_count: 0,
        }
    }
}

pub type SharedIslandState = Arc<Mutex<IslandOverlayState>>;

pub fn new_shared_island_state() -> SharedIslandState {
    Arc::new(Mutex::new(IslandOverlayState::default()))
}

/// Applies an incoming JSON payload from POST /api/kernel/island/v2/overlay/sync
/// and drains any queued interactive user actions triggered on the native Win32 overlay.
pub fn apply_sync_json(shared: &SharedIslandState, raw_json: &str) -> Result<Vec<String>, &'static str> {
    let val = parse_json(raw_json).ok_or("invalid JSON payload")?;
    let mut st = shared.lock().map_err(|_| "lock poisoned")?;

    if let Some(v) = val.get("visible").and_then(|x| x.as_bool()) {
        st.visible = v;
    }
    if let Some(v) = val.get("expanded").and_then(|x| x.as_bool()) {
        st.expanded = v;
    }
    if let Some(v) = val.get("capsule_x").and_then(|x| x.as_f64()) {
        st.capsule_x = v.clamp(-600.0, 600.0);
    }
    if let Some(v) = val.get("capsule_y").and_then(|x| x.as_f64()) {
        st.capsule_y = v.clamp(0.0, 140.0);
    }
    if let Some(v) = val.get("capsule_w").and_then(|x| x.as_f64()) {
        st.capsule_w = v.clamp(72.0, 500.0);
    }
    if let Some(v) = val.get("capsule_h").and_then(|x| x.as_f64()) {
        st.capsule_h = v.clamp(22.0, 290.0);
    }
    if let Some(v) = val.get("capsule_radius").and_then(|x| x.as_f64()) {
        st.capsule_radius = v.clamp(0.0, 44.0);
    }
    if let Some(v) = val.get("bubble_active").and_then(|x| x.as_bool()) {
        st.bubble_active = v;
    }
    if let Some(v) = val.get("bubble_x").and_then(|x| x.as_f64()) {
        st.bubble_x = v.clamp(-400.0, 400.0);
    }
    if let Some(v) = val.get("bubble_y").and_then(|x| x.as_f64()) {
        st.bubble_y = v.clamp(0.0, 140.0);
    }
    if let Some(v) = val.get("bubble_size").and_then(|x| x.as_f64()) {
        st.bubble_size = v.clamp(24.0, 54.0);
    }
    if let Some(v) = val.get("primary_kind").and_then(|x| x.as_str()) {
        st.primary_kind = v.to_string();
    }
    if let Some(v) = val.get("secondary_kind").and_then(|x| x.as_str()) {
        st.secondary_kind = v.to_string();
    }
    if let Some(v) = val.get("title").and_then(|x| x.as_str()) {
        st.title = v.to_string();
    }
    if let Some(v) = val.get("subtitle").and_then(|x| x.as_str()) {
        st.subtitle = v.to_string();
    }
    if let Some(v) = val.get("source_app").and_then(|x| x.as_str()) {
        st.source_app = v.to_string();
    }
    if let Some(v) = val.get("dominant_hex").and_then(|x| x.as_str()) {
        if !v.is_empty() {
            st.dominant_hex = v.to_string();
        }
    }
    if let Some(v) = val.get("material").and_then(|x| x.as_str()) {
        st.material = v.to_string();
    }
    if let Some(v) = val.get("music_style").and_then(|x| x.as_str()) {
        st.music_style = v.to_string();
    }
    if let Some(v) = val.get("track_banner_enabled").and_then(|x| x.as_bool()) {
        st.track_banner_enabled = v;
    }
    if let Some(v) = val.get("lyrics_enabled").and_then(|x| x.as_bool()) {
        st.lyrics_enabled = v;
    }
    if let Some(v) = val.get("lyrics_word_highlight").and_then(|x| x.as_bool()) {
        st.lyrics_word_highlight = v;
    }
    if let Some(v) = val.get("wave_seekbar_enabled").and_then(|x| x.as_bool()) {
        st.wave_seekbar_enabled = v;
    }
    if let Some(v) = val.get("is_playing").and_then(|x| x.as_bool()) {
        st.is_playing = v;
    }
    if let Some(v) = val.get("position_sec").and_then(|x| x.as_f64()) {
        st.position_sec = v.max(0.0);
    }
    if let Some(v) = val.get("duration_sec").and_then(|x| x.as_f64()) {
        st.duration_sec = v.max(0.0);
    }
    if let Some(v) = val.get("timer_text").and_then(|x| x.as_str()) {
        st.timer_text = v.to_string();
    }
    if let Some(v) = val.get("urgent_red").and_then(|x| x.as_bool()) {
        st.urgent_red = v;
    }
    if let Some(v) = val.get("progress_pct").and_then(|x| x.as_f64()) {
        st.progress_pct = (v as i32).clamp(0, 100);
    }
    if let Some(v) = val.get("net_down_mbps").and_then(|x| x.as_f64()) {
        st.net_down_mbps = v.max(0.0);
    }
    if let Some(v) = val.get("net_up_mbps").and_then(|x| x.as_f64()) {
        st.net_up_mbps = v.max(0.0);
    }
    if let Some(v) = val.get("battery_percent").and_then(|x| x.as_f64()) {
        st.battery_percent = (v as i32).clamp(0, 100);
    }
    if let Some(v) = val.get("lyric_line").and_then(|x| x.as_str()) {
        st.lyric_line = v.to_string();
    }
    if let Some(v) = val.get("next_lyric_line").and_then(|x| x.as_str()) {
        st.next_lyric_line = v.to_string();
    }
    if let Some(arr) = val.get("lyric_words").and_then(|x| x.as_arr()) {
        st.lyric_words = arr
            .iter()
            .filter_map(|x| x.as_str().map(|s| s.to_string()))
            .take(32)
            .collect();
    }
    if let Some(v) = val.get("active_word_idx").and_then(|x| x.as_f64()) {
        st.active_word_idx = v as i32;
    }
    if let Some(v) = val.get("active_word_progress").and_then(|x| x.as_f64()) {
        st.active_word_progress = v.clamp(0.0, 1.0);
    }
    if let Some(v) = val.get("track_key").and_then(|x| x.as_str()) {
        if v != st.track_key { st.cover_rgb.clear(); }
        st.track_key = v.to_string();
    }
    if let Some(v) = val.get("cover_rgb").and_then(|x| x.as_str()) {
        if v.len() == 48 * 48 * 6 && v.bytes().all(|b| b.is_ascii_hexdigit()) {
            st.cover_rgb = (0..v.len()).step_by(2)
                .map(|i| u8::from_str_radix(&v[i..i+2], 16).unwrap()).collect();
        }
    }

    st.last_sync_at = Instant::now();
    st.sync_count += 1;

    let actions = std::mem::take(&mut st.pending_actions);
    Ok(actions)
}

#[allow(dead_code)]
pub fn queue_overlay_action(shared: &SharedIslandState, action: &str) {
    if let Ok(mut st) = shared.lock() {
        if st.pending_actions.len() < 16 {
            st.pending_actions.push(action.to_string());
        }
    }
}

pub fn format_sync_response_json(native_active: bool, pending: &[String]) -> String {
    let mut actions_json = String::from("[");
    for (idx, act) in pending.iter().enumerate() {
        if idx > 0 {
            actions_json.push(',');
        }
        actions_json.push('"');
        actions_json.push_str(&json_escape(act));
        actions_json.push('"');
    }
    actions_json.push(']');
    format!(
        r#"{{"ok":true,"native_active":{},"rust_overlay":true,"pending_actions":{}}}"#,
        if native_active { "true" } else { "false" },
        actions_json
    )
}

#[allow(dead_code)]
pub fn parse_hex_rgb(hex: &str) -> (u8, u8, u8) {
    let clean = hex.trim().trim_start_matches('#');
    if clean.len() == 6 {
        let r = u8::from_str_radix(&clean[0..2], 16).unwrap_or(56);
        let g = u8::from_str_radix(&clean[2..4], 16).unwrap_or(189);
        let b = u8::from_str_radix(&clean[4..6], 16).unwrap_or(248);
        return (r, g, b);
    }
    (56, 189, 248)
}

/// 4x sub-stepped semi-implicit Euler spring channel matching the React SpringPhysicsAnimator.
#[allow(dead_code)]
#[derive(Debug, Clone, Copy)]
pub struct SpringChannel {
    pub value: f64,
    pub velocity: f64,
    pub target: f64,
}

#[allow(dead_code)]
impl SpringChannel {
    pub fn new(initial: f64) -> Self {
        Self {
            value: initial,
            velocity: 0.0,
            target: initial,
        }
    }

    pub fn step(&mut self, dt_sec: f64, stiffness: f64, damping: f64) {
        let clamped_dt = dt_sec.clamp(0.001, 0.040);
        let sub_dt = clamped_dt / 4.0;
        for _ in 0..4 {
            let force = -stiffness * (self.value - self.target);
            let damp = -damping * self.velocity;
            self.velocity += (force + damp) * sub_dt;
            self.value += self.velocity * sub_dt;
        }
        if (self.value - self.target).abs() < 0.06 && self.velocity.abs() < 0.25 {
            self.value = self.target;
            self.velocity = 0.0;
        }
    }
}
