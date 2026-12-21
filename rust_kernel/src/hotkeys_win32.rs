#![cfg(windows)]
#![allow(dead_code)]

use std::ffi::c_void;
use std::io::Write;
use std::net::TcpStream;
use std::ptr::null_mut;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use crate::island_state::SharedIslandState;
use crate::island_win32;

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

type HWND = *mut c_void;
type UINT = u32;
type BOOL = i32;
type WPARAM = usize;
type LPARAM = isize;

#[repr(C)]
struct POINT {
    x: i32,
    y: i32,
}

#[repr(C)]
struct MSG {
    hwnd: HWND,
    message: UINT,
    w_param: WPARAM,
    l_param: LPARAM,
    time: u32,
    pt: POINT,
}

const WM_HOTKEY: UINT = 0x0312;
const PM_REMOVE: UINT = 0x0001;
const MOD_ALT: UINT = 0x0001;
const MOD_CONTROL: UINT = 0x0002;
const MOD_SHIFT: UINT = 0x0004;
const MOD_WIN: UINT = 0x0008;
const MOD_NOREPEAT: UINT = 0x4000;
const SW_RESTORE: i32 = 9;

#[link(name = "user32")]
extern "system" {
    fn RegisterHotKey(hwnd: HWND, id: i32, fs_modifiers: UINT, vk: UINT) -> BOOL;
    fn UnregisterHotKey(hwnd: HWND, id: i32) -> BOOL;
    fn PeekMessageW(lp_msg: *mut MSG, hwnd: HWND, min: UINT, max: UINT, remove: UINT) -> BOOL;
    fn EnumWindows(lp_enum_func: unsafe extern "system" fn(HWND, LPARAM) -> BOOL, l_param: LPARAM) -> BOOL;
    fn GetWindowTextW(hwnd: HWND, lp_string: *mut u16, n_max_count: i32) -> i32;
    fn IsWindowVisible(hwnd: HWND) -> BOOL;
    fn IsIconic(hwnd: HWND) -> BOOL;
    fn ShowWindow(hwnd: HWND, n_cmd_show: i32) -> BOOL;
    fn SetForegroundWindow(hwnd: HWND) -> BOOL;
}

fn parse_combo_to_win32(combo: &str) -> Option<(UINT, UINT)> {
    let mut mods: UINT = MOD_NOREPEAT;
    let mut vk: UINT = 0;
    for raw_part in combo.split('+') {
        let p = raw_part.trim().to_ascii_uppercase();
        match p.as_str() {
            "CTRL" | "CONTROL" => mods |= MOD_CONTROL,
            "SHIFT" => mods |= MOD_SHIFT,
            "ALT" => mods |= MOD_ALT,
            "WIN" | "META" | "SUPER" => mods |= MOD_WIN,
            "SPACE" => vk = 0x20,
            "ENTER" | "RETURN" => vk = 0x0D,
            "TAB" => vk = 0x09,
            "ESC" | "ESCAPE" => vk = 0x1B,
            "F1" => vk = 0x70,
            "F2" => vk = 0x71,
            "F3" => vk = 0x72,
            "F4" => vk = 0x73,
            "F5" => vk = 0x74,
            "F6" => vk = 0x75,
            "F7" => vk = 0x76,
            "F8" => vk = 0x77,
            "F9" => vk = 0x78,
            "F10" => vk = 0x79,
            "F11" => vk = 0x7A,
            "F12" => vk = 0x7B,
            other => {
                let bytes = other.as_bytes();
                if bytes.len() == 1 {
                    let b = bytes[0];
                    if b.is_ascii_uppercase() || b.is_ascii_digit() {
                        vk = b as UINT;
                    }
                }
            }
        }
    }
    if vk == 0 || mods == MOD_NOREPEAT {
        return None;
    }
    Some((mods, vk))
}

unsafe extern "system" fn find_luma_window_cb(hwnd: HWND, l_param: LPARAM) -> BOOL {
    if IsWindowVisible(hwnd) == 0 {
        return 1;
    }
    let mut buf = [0u16; 256];
    let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
    if len <= 0 {
        return 1;
    }
    let title = String::from_utf16_lossy(&buf[..len as usize]);
    if title.contains("Luma OS") {
        let out_ptr = l_param as *mut HWND;
        if !out_ptr.is_null() {
            *out_ptr = hwnd;
        }
        return 0; // stop enumeration
    }
    1
}

fn bring_luma_shell_to_front() {
    unsafe {
        let mut target: HWND = null_mut();
        EnumWindows(find_luma_window_cb, (&mut target as *mut HWND) as LPARAM);
        if !target.is_null() {
            if IsIconic(target) != 0 {
                ShowWindow(target, SW_RESTORE);
            }
            SetForegroundWindow(target);
        }
    }
}

fn trigger_subsystem_precapture(subsystem_port: u16, session_token: &str) {
    let addr = format!("127.0.0.1:{}", subsystem_port);
    if let Ok(sock_addr) = addr.parse() {
        if let Ok(mut stream) = TcpStream::connect_timeout(&sock_addr, Duration::from_millis(600)) {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(1800)));
            let req = format!(
                "GET /api/kernel/circlex/precapture HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nX-Luma-Token: {}\r\nConnection: close\r\n\r\n",
                subsystem_port, session_token
            );
            let _ = stream.write_all(req.as_bytes());
            let _ = stream.flush();
            let mut drain = [0u8; 256];
            let _ = std::io::Read::read(&mut stream, &mut drain);
        }
    }
}

pub fn start_global_hotkey_thread(
    bus: SharedHotkeyBus,
    island_state: SharedIslandState,
    subsystem_port: u16,
    session_token: String,
) {
    thread::spawn(move || unsafe {
        let mut current_combo = bus
            .lock()
            .map(|g| g.circlex_combo.clone())
            .unwrap_or_else(|_| "Ctrl+Shift+C".to_string());

        let register_all = |combo: &str| {
            UnregisterHotKey(null_mut(), 1);
            UnregisterHotKey(null_mut(), 2);
            UnregisterHotKey(null_mut(), 3);
            if let Some((mods, vk)) = parse_combo_to_win32(combo) {
                RegisterHotKey(null_mut(), 1, mods, vk);
            } else {
                RegisterHotKey(null_mut(), 1, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, b'C' as UINT);
            }
            // Legacy Ctrl+Shift+Space alias if user hasn't bound it as primary
            if !combo.eq_ignore_ascii_case("Ctrl+Shift+Space") {
                RegisterHotKey(null_mut(), 2, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, 0x20);
            }
            // Global Alt+Space Spotlight shortcut
            RegisterHotKey(null_mut(), 3, MOD_ALT | MOD_NOREPEAT, 0x20);
        };

        register_all(&current_combo);

        let mut msg: MSG = std::mem::zeroed();
        loop {
            // Check for live hotkey rebind from CircleX Settings
            if let Ok(mut guard) = bus.lock() {
                if guard.dirty {
                    guard.dirty = false;
                    current_combo = guard.circlex_combo.clone();
                    drop(guard);
                    register_all(&current_combo);
                }
            }

            while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
                if msg.message == WM_HOTKEY {
                    match msg.w_param {
                        1 | 2 => {
                            // 1. Hide Dynamic Island overlay for 1 clean frame
                            island_win32::set_temp_hidden(&island_state, true);
                            thread::sleep(Duration::from_millis(55));
                            // 2. Capture external app screen BEFORE Luma OS comes forward!
                            trigger_subsystem_precapture(subsystem_port, &session_token);
                            island_win32::set_temp_hidden(&island_state, false);
                            // 3. Bring Luma OS forward & notify UI to open CircleX Search over frozen capture
                            bring_luma_shell_to_front();
                            if let Ok(mut guard) = bus.lock() {
                                guard.pending_events.push("circlex_open".to_string());
                            }
                        }
                        3 => {
                            bring_luma_shell_to_front();
                            if let Ok(mut guard) = bus.lock() {
                                guard.pending_events.push("spotlight_open".to_string());
                            }
                        }
                        _ => {}
                    }
                }
            }
            thread::sleep(Duration::from_millis(35));
        }
    });
}
