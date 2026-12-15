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
use std::sync::atomic::{AtomicBool, AtomicU32};
use std::sync::Arc;
use std::time::Instant;

use island_state::new_shared_island_state;
use launcher::{
    extract_embedded_subsystem, open_desktop_shell_window, start_subsystem_supervisor,
    wait_for_port_ready,
};
use proxy::{run_gateway_server, GatewayContext};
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

const BETA_VERSION: &str = match option_env!("LUMA_BETA_VERSION") {
    Some(v) => v,
    None => "H26.12.7",
};

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut listen_port: u16 = 49216;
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

    // Internal loopback port for the supervised Go subsystems engine
    let subsystem_port: u16 = if listen_port < 65534 {
        listen_port + 1
    } else {
        listen_port - 1
    };

    let session_token = init_session_token();
    let island_state = new_shared_island_state();
    let hotkey_bus = hotkeys_platform::new_shared_hotkey_bus();

    // 1. Start Native Rust Win32 Interactive Dynamic Island 2.0 Overlay (topmost over ALL Windows apps)
    island_platform::start_overlay_thread(Arc::clone(&island_state));

    // 1b. Start Native Rust Global Hotkeys (Ctrl+Shift+C CircleX Search / Ctrl+Shift+Space / Alt+Space)
    if !headless {
        hotkeys_platform::start_global_hotkey_thread(
            Arc::clone(&hotkey_bus),
            Arc::clone(&island_state),
            subsystem_port,
            session_token.clone(),
        );
    }

    // 2. Extract embedded Go subsystems engine & start Rust Watchdog supervisor
    let stop_flag = Arc::new(AtomicBool::new(false));
    let sub_pid = Arc::new(AtomicU32::new(0));

    match extract_embedded_subsystem(EDITION) {
        Ok(bin_path) => {
            start_subsystem_supervisor(
                bin_path,
                subsystem_port,
                rpc_port,
                session_token.clone(),
                Arc::clone(&stop_flag),
                Arc::clone(&sub_pid),
            );
            let _ = wait_for_port_ready(subsystem_port, 6000);
        }
        Err(e) => {
            eprintln!("[LumaCore-RS 4.0] Subsystem extraction failed: {}", e);
        }
    }

    let ctx = Arc::new(GatewayContext {
        listen_port,
        subsystem_port,
        session_token,
        edition: EDITION.to_string(),
        beta_version: BETA_VERSION.to_string(),
        boot_time: Instant::now(),
        subsystem_pid: Arc::clone(&sub_pid),
        island_state,
        hotkey_bus,
    });

    // 3. Launch Luma OS Desktop Window pointing at our Rust Security Gateway (unless -headless)
    if !headless {
        let url = format!("http://127.0.0.1:{}/", listen_port);
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(220));
            open_desktop_shell_window(&url, start_fullscreen);
        });
    }

    // 4. Run Rust Security Gateway & Reverse Proxy (blocks until exit)
    if let Err(e) = run_gateway_server(ctx) {
        eprintln!("[LumaCore-RS 4.0] Gateway error: {}", e);
    }

    stop_flag.store(true, std::sync::atomic::Ordering::Relaxed);
}
