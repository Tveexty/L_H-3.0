#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

#[cfg(not(windows))]
mod hotkeys_unix;
#[cfg(windows)]
mod hotkeys_win32;
mod island_state;
#[cfg(not(windows))]
mod island_unix;
#[cfg(windows)]
mod island_win32;
mod launcher;
mod proxy;
mod security;

use std::env;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use island_state::new_shared_island_state;
use launcher::{
    extract_embedded_subsystem, restore_windows_taskbar_failsafe, start_subsystem_supervisor,
    wait_for_port_ready,
};
use proxy::{run_gateway_with_listener, GatewayContext};
use security::init_session_token;

#[cfg(windows)]
use hotkeys_win32 as hotkeys_platform;
#[cfg(not(windows))]
use hotkeys_unix as hotkeys_platform;

#[cfg(windows)]
use island_win32 as island_platform;
#[cfg(not(windows))]
use island_unix as island_platform;

const EDITION: &str = match option_env!("LUMA_EDITION") {
    Some(v) => v,
    None => "pro",
};

const OS_CHANNEL: &str = match option_env!("LUMA_CHANNEL") {
    Some(v) => v,
    None => "stable",
};

const OS_VERSION: &str = match option_env!("LUMA_OS_VERSION") {
    Some(v) => v,
    None => "2.3.0",
};

const BETA_VERSION: &str = match option_env!("LUMA_BETA_VERSION") {
    Some(v) => v,
    None => "",
};

#[cfg(windows)]
fn shell_port_path() -> Option<std::path::PathBuf> {
    let base = env::var_os("LOCALAPPDATA")?;
    Some(std::path::PathBuf::from(base).join("Luma").join("shell_port.json"))
}

#[cfg(windows)]
fn write_shell_port_file(port: u16) {
    if let Some(path) = shell_port_path() {
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let tmp = path.with_extension("json.tmp");
        let payload = format!(
            "{{\"port\":{},\"pid\":{},\"version\":\"{}\"}}",
            port,
            std::process::id(),
            OS_VERSION
        );
        if std::fs::write(&tmp, payload.as_bytes()).is_ok() {
            let _ = std::fs::rename(&tmp, &path);
        }
    }
}

#[cfg(windows)]
fn remove_shell_port_file() {
    if let Some(path) = shell_port_path() {
        let _ = std::fs::remove_file(path);
    }
}

#[cfg(not(windows))]
fn write_shell_port_file(_port: u16) {}

#[cfg(not(windows))]
fn remove_shell_port_file() {}

#[cfg(windows)]
fn install_console_ctrl_handler() {
    type BOOL = i32;
    type DWORD = u32;
    #[link(name = "kernel32")]
    extern "system" {
        fn SetConsoleCtrlHandler(
            handler_routine: Option<unsafe extern "system" fn(DWORD) -> BOOL>,
            add: BOOL,
        ) -> BOOL;
    }
    unsafe extern "system" fn ctrl_handler(_ctrl_type: DWORD) -> BOOL {
        restore_windows_taskbar_failsafe();
        0
    }
    unsafe {
        SetConsoleCtrlHandler(Some(ctrl_handler), 1);
    }
}

#[cfg(not(windows))]
fn install_console_ctrl_handler() {}

#[cfg(windows)]
fn enable_windows_dpi_awareness() {
    use core::ffi::c_void;
    #[link(name = "user32")]
    extern "system" {
        fn SetProcessDPIAware() -> i32;
        fn SetProcessDpiAwarenessContext(value: *mut c_void) -> i32;
    }
    unsafe {
        // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (DPI_AWARENESS_CONTEXT)-4
        let ctx_pmv2 = (-4isize) as *mut c_void;
        if SetProcessDpiAwarenessContext(ctx_pmv2) == 0 {
            SetProcessDPIAware();
        }
    }
}

#[cfg(not(windows))]
fn enable_windows_dpi_awareness() {}

#[cfg(windows)]
fn focus_existing_luma_window() {
    use core::ffi::c_void;
    type HWND = *mut c_void;
    type BOOL = i32;
    type LPARAM = isize;
    const SW_RESTORE: i32 = 9;

    #[link(name = "user32")]
    extern "system" {
        fn EnumWindows(
            lp_enum_func: unsafe extern "system" fn(HWND, LPARAM) -> BOOL,
            l_param: LPARAM,
        ) -> BOOL;
        fn GetWindowTextW(hwnd: HWND, lp_string: *mut u16, n_max_count: i32) -> i32;
        fn IsWindowVisible(hwnd: HWND) -> BOOL;
        fn IsIconic(hwnd: HWND) -> BOOL;
        fn ShowWindow(hwnd: HWND, n_cmd_show: i32) -> BOOL;
        fn SetForegroundWindow(hwnd: HWND) -> BOOL;
    }

    unsafe extern "system" fn enum_cb(hwnd: HWND, l_param: LPARAM) -> BOOL {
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
            return 0;
        }
        1
    }

    unsafe {
        let mut target: HWND = core::ptr::null_mut();
        EnumWindows(enum_cb, (&mut target as *mut HWND) as LPARAM);
        if !target.is_null() {
            if IsIconic(target) != 0 {
                ShowWindow(target, SW_RESTORE);
            }
            SetForegroundWindow(target);
        }
    }
}

#[cfg(not(windows))]
fn focus_existing_luma_window() {}

fn probe_same_instance_running(port: u16) -> bool {
    let addr: SocketAddr = match format!("127.0.0.1:{}", port).parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(600)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(600)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(600)));
    let req = format!(
        "GET /api/kernel/rust/status HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
        port
    );
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut resp = String::new();
    let _ = stream.read_to_string(&mut resp);
    let ver_needle = format!("\"os_version\":\"{}\"", OS_VERSION);
    let ch_needle = format!("\"channel\":\"{}\"", OS_CHANNEL);
    if !BETA_VERSION.is_empty() {
        let beta_needle = format!("\"beta_version\":\"{}\"", BETA_VERSION);
        return resp.contains(&ch_needle) && resp.contains(&beta_needle);
    }
    resp.contains(&ver_needle) && resp.contains(&ch_needle)
}

fn bind_gateway_listener(
    listen_port: u16,
    explicit_port: bool,
    headless: bool,
) -> Option<(TcpListener, u16)> {
    let bind_addr = format!("127.0.0.1:{}", listen_port);
    let mut last_err = None;

    // 1. Retry up to 12 times (3s total) to ride out clean OTA/UAC handoff
    for attempt in 0..12 {
        match TcpListener::bind(&bind_addr) {
            Ok(l) => return Some((l, listen_port)),
            Err(e) => {
                let kind = e.kind();
                last_err = Some(e);
                if kind != std::io::ErrorKind::AddrInUse || attempt == 11 {
                    break;
                }
                thread::sleep(Duration::from_millis(250));
            }
        }
    }

    // 2. Check if the exact same channel/version instance is already running on listen_port
    if probe_same_instance_running(listen_port) && !headless {
        focus_existing_luma_window();
        return None;
    }

    // 3. Otherwise (e.g. older build still holding 49216), pick next free even port pair
    if !explicit_port {
        let start = listen_port.saturating_add(2);
        let end = listen_port.saturating_add(24);
        let mut p = start;
        while p <= end {
            if let Ok(l) = TcpListener::bind(format!("127.0.0.1:{}", p)) {
                eprintln!(
                    "[LumaCore-RS 4.0] Port {} busy; bound Security Gateway on http://127.0.0.1:{}/",
                    listen_port, p
                );
                return Some((l, p));
            }
            p = p.saturating_add(2);
        }
    }

    if let Some(e) = last_err {
        eprintln!(
            "[LumaCore-RS 4.0] Failed to bind Security Gateway on {}: {}",
            bind_addr, e
        );
    }
    None
}

fn main() {
    enable_windows_dpi_awareness();
    install_console_ctrl_handler();

    let args: Vec<String> = env::args().collect();
    let mut listen_port: u16 = 49216;
    let mut explicit_port = false;
    let mut rpc_port: u16 = 49215;
    let mut headless = false;
    let mut start_fullscreen = false;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "-port" | "--port" => {
                if let Some(val) = args.get(i + 1) {
                    if let Ok(p) = val.parse::<u16>() {
                        listen_port = p;
                        explicit_port = true;
                    }
                    i += 1;
                }
            }
            "-rpc-port" | "--rpc-port" => {
                if let Some(val) = args.get(i + 1) {
                    if let Ok(p) = val.parse::<u16>() {
                        rpc_port = p;
                    }
                    i += 1;
                }
            }
            "-headless" | "--headless" => headless = true,
            "-fullscreen" | "--fullscreen" => start_fullscreen = true,
            _ => {}
        }
        i += 1;
    }

    // 1. Bind the Rust Security Gateway listener FIRST (with retry, single-instance focus & fallback port scan)
    let (listener, chosen_port) = match bind_gateway_listener(listen_port, explicit_port, headless) {
        Some(pair) => pair,
        None => return,
    };
    listen_port = chosen_port;
    write_shell_port_file(listen_port);

    // Internal loopback port for the supervised Go subsystems + Native Win32 WebView2 Shell engine
    let subsystem_port: u16 = if listen_port < 65534 {
        listen_port + 1
    } else {
        listen_port - 1
    };

    let session_token = init_session_token();
    let island_state = new_shared_island_state();
    let hotkey_bus = hotkeys_platform::new_shared_hotkey_bus();

    // 2. Start Native Rust Win32 Interactive Dynamic Island 2.0 Overlay (topmost over ALL external Windows apps)
    island_platform::start_overlay_thread(Arc::clone(&island_state));

    // 2b. Start global Rust Win32 hotkeys (CircleX Search + Alt+Space Spotlight + Alt+V Luma Voice)
    hotkeys_platform::start_global_hotkey_thread(
        Arc::clone(&hotkey_bus),
        Arc::clone(&island_state),
        subsystem_port,
        session_token.clone(),
    );

    // 3. Extract embedded Go subsystems engine & prepare Watchdog supervisor
    // Note: In desktop mode (!headless), the Go subsystem hosts Luma's full Native Win32 WebView2 Shell
    // pointed at our Rust Security Gateway (http://127.0.0.1:<listen_port>/) so ALL Windows Shell features
    // (AlwaysOnTop HWND_TOPMOST, WS_POPUP Fullscreen, Hide Windows Taskbar, SPI_SETWORKAREA, WH_KEYBOARD_LL
    // Win/Alt+Tab/Win+D/Win+V/Alt+Space/Ctrl+Shift+C CircleX Search, Touchpad HID Gestures & Multi-Monitor)
    // work 100% natively!
    let stop_flag = Arc::new(AtomicBool::new(false));
    let sub_pid = Arc::new(AtomicU32::new(0));

    let ctx = Arc::new(GatewayContext {
        listen_port,
        subsystem_port,
        session_token: session_token.clone(),
        edition: EDITION.to_string(),
        channel: OS_CHANNEL.to_string(),
        os_version: OS_VERSION.to_string(),
        beta_version: BETA_VERSION.to_string(),
        boot_time: Instant::now(),
        subsystem_pid: Arc::clone(&sub_pid),
        island_state,
        hotkey_bus,
    });

    match extract_embedded_subsystem(EDITION) {
        Ok(bin_path) => {
            let window_url = if !headless {
                Some(format!("http://127.0.0.1:{}/", listen_port))
            } else {
                None
            };
            start_subsystem_supervisor(
                bin_path,
                subsystem_port,
                rpc_port,
                listen_port,
                session_token,
                headless,
                window_url,
                start_fullscreen,
                Arc::clone(&stop_flag),
                Arc::clone(&sub_pid),
            );
            if !wait_for_port_ready(subsystem_port, 6000) {
                eprintln!("[LumaCore-RS] Subsystem still starting after 6 seconds");
                if !wait_for_port_ready(subsystem_port, 24000) {
                    eprintln!("[LumaCore-RS] Subsystem readiness timeout");
                    stop_flag.store(true, Ordering::Relaxed);
                    remove_shell_port_file();
                    thread::sleep(Duration::from_millis(400));
                    if !headless { restore_windows_taskbar_failsafe(); }
                    std::process::exit(1);
                }
            }
        }
        Err(e) => {
            eprintln!("[LumaCore-RS 4.0] Subsystem extraction failed: {}", e);
            remove_shell_port_file();
            if !headless { restore_windows_taskbar_failsafe(); }
            std::process::exit(1);
        }
    }

    // 4. Run Rust Security Gateway & Reverse Proxy (blocks until user closes Luma OS or SIGTERM)
    if let Err(e) = run_gateway_with_listener(listener, ctx) {
        eprintln!("[LumaCore-RS 4.0] Gateway error: {}", e);
    }

    stop_flag.store(true, Ordering::Relaxed);
    remove_shell_port_file();
    restore_windows_taskbar_failsafe();
}
