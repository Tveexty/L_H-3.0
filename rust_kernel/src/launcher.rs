use std::env;
use std::fs;
use std::io;
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use crate::security::{sha256, to_hex};

/// Embedded Go subsystems engine binary compiled during the release build.
/// Set LUMA_EMBEDDED_SUBSYSTEM=/abs/path/to/subsystems_bin at cargo build time.
static EMBEDDED_SUBSYSTEM: &[u8] = include_bytes!(env!("LUMA_EMBEDDED_SUBSYSTEM"));

pub fn extract_embedded_subsystem(edition: &str) -> io::Result<PathBuf> {
    let hash = to_hex(&sha256(EMBEDDED_SUBSYSTEM));
    let short_hash = &hash[..12];

    let cache_dir = resolve_core_bin_dir();
    fs::create_dir_all(&cache_dir)?;

    let ext = if cfg!(windows) { ".exe" } else { "" };
    let file_name = format!("luma_subsystems_{}_{}{}", edition, short_hash, ext);
    let target_path = cache_dir.join(file_name);

    let needs_write = match fs::metadata(&target_path) {
        Ok(meta) => meta.len() != EMBEDDED_SUBSYSTEM.len() as u64,
        Err(_) => true,
    };

    if needs_write {
        let tmp_path = cache_dir.join(format!("luma_subsystems_{}_{}.tmp", edition, short_hash));
        fs::write(&tmp_path, EMBEDDED_SUBSYSTEM)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o700));
        }
        let _ = fs::rename(&tmp_path, &target_path);
    }

    Ok(target_path)
}

fn resolve_core_bin_dir() -> PathBuf {
    #[cfg(windows)]
    {
        if let Ok(local) = env::var("LOCALAPPDATA") {
            if !local.trim().is_empty() {
                return PathBuf::from(local).join("LumaOS").join("core_bin");
            }
        }
    }
    if let Ok(xdg) = env::var("XDG_CACHE_HOME") {
        if !xdg.trim().is_empty() {
            return PathBuf::from(xdg).join("lumaos").join("core_bin");
        }
    }
    if let Ok(home) = env::var("HOME") {
        if !home.trim().is_empty() {
            return PathBuf::from(home).join(".cache").join("lumaos").join("core_bin");
        }
    }
    env::temp_dir().join("lumaos_core_bin")
}

fn spawn_subsystem_child(
    bin_path: &PathBuf,
    subsystem_port: u16,
    rpc_port: u16,
    gateway_port: u16,
    session_token: &str,
    headless: bool,
    window_url: Option<&str>,
    start_fullscreen: bool,
) -> io::Result<Child> {
    let mut cmd = Command::new(bin_path);
    cmd.arg("-port")
        .arg(subsystem_port.to_string())
        .arg("-rpc-port")
        .arg(rpc_port.to_string());

    if headless {
        cmd.arg("-headless");
    } else {
        if let Some(u) = window_url {
            if !u.trim().is_empty() {
                cmd.arg("-window-url").arg(u);
            }
        }
        if start_fullscreen {
            cmd.arg("-fullscreen");
        }
    }

    if let Ok(cur_exe) = env::current_exe() {
        cmd.env("LUMA_HOST_EXE", cur_exe);
    }

    cmd.env("LUMA_SESSION_TOKEN", session_token)
        .env("LUMA_SUPERVISOR", "rust")
        .env("LUMA_RUST_GATEWAY_PORT", gateway_port.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn()
}

/// Starts a background Rust Watchdog supervisor thread that spawns and keeps the embedded
/// Go subsystem (and its Native Win32 WebView2 Desktop Shell) alive on 127.0.0.1:<subsystem_port>.
/// If the user cleanly closes Luma OS (exit code 0 in desktop mode), shuts down cleanly instead of respawning.
#[allow(clippy::too_many_arguments)]
pub fn start_subsystem_supervisor(
    bin_path: PathBuf,
    subsystem_port: u16,
    rpc_port: u16,
    gateway_port: u16,
    session_token: String,
    headless: bool,
    window_url: Option<String>,
    start_fullscreen: bool,
    stop_flag: Arc<AtomicBool>,
    pid_out: Arc<AtomicU32>,
) {
    thread::spawn(move || {
        while !stop_flag.load(Ordering::Relaxed) {
            match spawn_subsystem_child(
                &bin_path,
                subsystem_port,
                rpc_port,
                gateway_port,
                &session_token,
                headless,
                window_url.as_deref(),
                start_fullscreen,
            ) {
                Ok(mut child) => {
                    pid_out.store(child.id(), Ordering::Relaxed);
                    loop {
                        if stop_flag.load(Ordering::Relaxed) {
                            let _ = child.kill();
                            let _ = child.wait();
                            pid_out.store(0, Ordering::Relaxed);
                            return;
                        }
                        match child.try_wait() {
                            Ok(Some(status)) => {
                                pid_out.store(0, Ordering::Relaxed);
                                // Clean user exit (closed Luma OS window / "Выйти из Luma OS" / UAC or OTA handoff)
                                if !headless && status.success() {
                                    stop_flag.store(true, Ordering::Relaxed);
                                    std::process::exit(0);
                                }
                                break;
                            }
                            Ok(None) => thread::sleep(Duration::from_millis(250)),
                            Err(_) => {
                                pid_out.store(0, Ordering::Relaxed);
                                break;
                            }
                        }
                    }
                }
                Err(e) => {
                    eprintln!("[LumaCore-RS Watchdog] Failed to start subsystem: {}", e);
                }
            }
            if !stop_flag.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(750));
            }
        }
    });
}

/// Polls loopback TCP until the subsystem starts accepting connections (up to timeout_ms).
pub fn wait_for_port_ready(port: u16, timeout_ms: u64) -> bool {
    let addr: std::net::SocketAddr = format!("127.0.0.1:{}", port).parse().unwrap();
    let start = std::time::Instant::now();
    while start.elapsed() < Duration::from_millis(timeout_ms) {
        if TcpStream::connect_timeout(&addr, Duration::from_millis(120)).is_ok() {
            return true;
        }
        thread::sleep(Duration::from_millis(80));
    }
    false
}

/// Launches the Luma OS desktop window (Edge / Chrome app window) on Windows when not headless.
/// Anchors the browser shell to a persistent `%APPDATA%\LumaOS\ShellProfile` user-data-dir so
/// localStorage, custom themes, widgets, and preferences NEVER reset across beta or stable updates.
#[cfg(windows)]
#[allow(dead_code)]
pub fn open_desktop_shell_window(url: &str, fullscreen: bool) {
    let pf86 = env::var("ProgramFiles(x86)").unwrap_or_default();
    let pf = env::var("ProgramFiles").unwrap_or_default();
    let local = env::var("LOCALAPPDATA").unwrap_or_default();
    let appdata = env::var("APPDATA").unwrap_or_else(|_| local.clone());

    let profile_dir = if !appdata.is_empty() {
        let dir = PathBuf::from(&appdata).join("LumaOS").join("ShellProfile");
        let _ = std::fs::create_dir_all(&dir);
        Some(dir)
    } else {
        None
    };

    let candidates = [
        PathBuf::from(&pf86).join("Microsoft\\Edge\\Application\\msedge.exe"),
        PathBuf::from(&pf).join("Microsoft\\Edge\\Application\\msedge.exe"),
        PathBuf::from(&pf).join("Google\\Chrome\\Application\\chrome.exe"),
        PathBuf::from(&pf86).join("Google\\Chrome\\Application\\chrome.exe"),
        PathBuf::from(&local).join("Google\\Chrome\\Application\\chrome.exe"),
    ];
    for bin in &candidates {
        if bin.exists() {
            let mut cmd = Command::new(bin);
            if let Some(ref pdir) = profile_dir {
                cmd.arg(format!("--user-data-dir={}", pdir.display()));
                cmd.arg("--no-first-run");
                cmd.arg("--no-default-browser-check");
            }
            cmd.arg(format!("--app={}", url));
            if fullscreen {
                cmd.arg("--start-fullscreen");
            } else {
                cmd.arg("--start-maximized");
            }
            let _ = cmd.spawn();
            return;
        }
    }
    let _ = Command::new("rundll32")
        .arg("url.dll,FileProtocolHandler")
        .arg(url)
        .spawn();
}

#[cfg(not(windows))]
#[allow(dead_code)]
pub fn open_desktop_shell_window(_url: &str, _fullscreen: bool) {}
