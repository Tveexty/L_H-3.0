use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use crate::island_state::{apply_sync_json, format_sync_response_json, SharedIslandState};
use crate::security::{json_escape, validate_http_request};

#[cfg(windows)]
use crate::hotkeys_win32 as hotkeys_platform;
#[cfg(not(windows))]
use crate::hotkeys_unix as hotkeys_platform;

#[cfg(windows)]
use crate::island_win32 as island_platform;
#[cfg(not(windows))]
use crate::island_unix as island_platform;

pub struct GatewayContext {
    pub listen_port: u16,
    pub subsystem_port: u16,
    pub session_token: String,
    pub edition: String,
    pub channel: String,
    pub os_version: String,
    pub beta_version: String,
    pub boot_time: Instant,
    pub subsystem_pid: Arc<AtomicU32>,
    pub island_state: SharedIslandState,
    pub hotkey_bus: hotkeys_platform::SharedHotkeyBus,
}

pub fn run_gateway_with_listener(
    listener: TcpListener,
    ctx: Arc<GatewayContext>,
) -> io::Result<()> {
    eprintln!(
        "[LumaCore-RS 4.0] Security Gateway listening on http://127.0.0.1:{}/ -> subsystem 127.0.0.1:{}",
        ctx.listen_port, ctx.subsystem_port
    );

    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let _ = stream.set_nodelay(true);
                let c = Arc::clone(&ctx);
                thread::spawn(move || {
                    let _ = handle_client(stream, c);
                });
            }
            Err(_) => {
                thread::sleep(Duration::from_millis(10));
            }
        }
    }
    Ok(())
}

struct ParsedRequest {
    method: String,
    raw_target: String,
    path: String,
    version: String,
    headers_raw: Vec<(String, String)>,
    headers_lower: HashMap<String, String>,
    body: Vec<u8>,
}

fn read_http_request(stream: &mut TcpStream) -> io::Result<Option<ParsedRequest>> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let mut reader = BufReader::new(stream.try_clone()?);

    let mut req_line = String::new();
    let n = reader.read_line(&mut req_line)?;
    if n == 0 {
        return Ok(None);
    }
    let req_line = req_line.trim_end_matches(&['\r', '\n'][..]);
    let mut parts = req_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_string();
    let raw_target = parts.next().unwrap_or("/").to_string();
    let version = parts.next().unwrap_or("HTTP/1.1").to_string();

    let path = match raw_target.split_once('?') {
        Some((p, _)) => p.to_string(),
        None => raw_target.clone(),
    };

    let mut headers_raw = Vec::new();
    let mut headers_lower = HashMap::new();
    let mut header_bytes = 0usize;
    loop {
        let mut line = String::new();
        let read_n = reader.read_line(&mut line)?;
        if read_n == 0 {
            break;
        }
        header_bytes += read_n;
        if header_bytes > 64 * 1024 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "headers too large",
            ));
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_string();
            let val = v.trim().to_string();
            headers_lower.insert(key.to_ascii_lowercase(), val.clone());
            headers_raw.push((key, val));
        }
    }

    let max_body: usize = if path.contains("/cut/render") || path.contains("/creative/") {
        64 * 1024 * 1024
    } else if path.split('?').next() == Some("/api/kernel/store/install") {
        48 * 1024 * 1024
    } else if path.contains("/capture")
        || path.contains("/circlex/")
        || path.contains("/circle-search")
        || path.contains("/lens/")
        || path.contains("/vault/items")
        || path.contains("/phone-frame")
        || path.contains("/faceid/")
        || path == "/api/kernel/notes"
        || path.contains("/ai2/")
        || path.contains("/oxygen-connect/upload")
        || path.contains("/settings/import")
        || path.contains("/fs")
    {
        32 * 1024 * 1024
    } else if path.contains("/browser/") || path.contains("/voice/") {
        4 * 1024 * 1024
    } else {
        4 * 1024 * 1024
    };

    let mut body = Vec::new();
    if let Some(te) = headers_lower.get("transfer-encoding") {
        if te.to_ascii_lowercase().contains("chunked") {
            loop {
                let mut size_line = String::new();
                if reader.read_line(&mut size_line)? == 0 {
                    break;
                }
                let hex_part = size_line
                    .trim()
                    .split(';')
                    .next()
                    .unwrap_or("0")
                    .trim();
                let chunk_sz = usize::from_str_radix(hex_part, 16).unwrap_or(0);
                if chunk_sz == 0 {
                    // Consume trailing CRLF
                    let mut dummy = String::new();
                    let _ = reader.read_line(&mut dummy);
                    break;
                }
                if body.len().saturating_add(chunk_sz) > max_body {
                    return Err(io::Error::new(
                        io::ErrorKind::InvalidData,
                        "request body exceeds limit",
                    ));
                }
                let old_len = body.len();
                body.resize(old_len + chunk_sz, 0);
                reader.read_exact(&mut body[old_len..])?;
                let mut crlf = [0u8; 2];
                let _ = reader.read_exact(&mut crlf);
            }
        }
    } else if let Some(cl_str) = headers_lower.get("content-length") {
        if let Ok(cl) = cl_str.trim().parse::<usize>() {
            if cl > max_body {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidData,
                    "request body exceeds limit",
                ));
            }
            if cl > 0 {
                body.resize(cl, 0);
                reader.read_exact(&mut body)?;
            }
        }
    }

    Ok(Some(ParsedRequest {
        method,
        raw_target,
        path,
        version,
        headers_raw,
        headers_lower,
        body,
    }))
}

fn write_simple_json(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    json_body: &str,
) -> io::Result<()> {
    let resp = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status,
        reason,
        json_body.len(),
        json_body
    );
    stream.write_all(resp.as_bytes())?;
    stream.flush()
}

fn handle_client(mut client: TcpStream, ctx: Arc<GatewayContext>) -> io::Result<()> {
    let req = match read_http_request(&mut client) {
        Ok(Some(r)) => r,
        Ok(None) => return Ok(()),
        Err(e) => {
            let msg = format!(r#"{{"ok":false,"error":"{}"}}"#, json_escape(&e.to_string()));
            let _ = write_simple_json(&mut client, 413, "Payload Too Large", &msg);
            return Ok(());
        }
    };

    // 1. Rust Security Gateway check (Host / Origin / Method / Content-Type / X-Luma-Token)
    if let Err((code, reason, body)) = validate_http_request(
        &req.method,
        &req.path,
        &req.headers_lower,
        &ctx.session_token,
    ) {
        let _ = write_simple_json(&mut client, code, reason, body);
        return Ok(());
    }

    // 2. Native Rust endpoint: GET /api/kernel/rust/status
    if req.path == "/api/kernel/rust/status" {
        let uptime = ctx.boot_time.elapsed().as_secs();
        let sub_pid = ctx.subsystem_pid.load(Ordering::Relaxed);
        let native_active = island_platform::is_native_overlay_active(&ctx.island_state);
        let sync_count = ctx
            .island_state
            .lock()
            .map(|s| s.sync_count)
            .unwrap_or(0);
        let payload = format!(
            r#"{{"ok":true,"kernel_engine":"LumaCore-RS 4.0 (Rust)","rust_kernel":true,"rust_version":"4.0.0","edition":"{}","channel":"{}","os_version":"{}","beta_version":"{}","gateway_port":{},"subsystem_port":{},"subsystem_pid":{},"uptime_sec":{},"security_hardened":true,"token_auth":"X-Luma-Token (256-bit CSPRNG)","island_v2_rust_overlay":true,"island_native_active":{},"island_sync_count":{}}}"#,
            json_escape(&ctx.edition),
            json_escape(&ctx.channel),
            json_escape(&ctx.os_version),
            json_escape(&ctx.beta_version),
            ctx.listen_port,
            ctx.subsystem_port,
            sub_pid,
            uptime,
            if native_active { "true" } else { "false" },
            sync_count
        );
        return write_simple_json(&mut client, 200, "OK", &payload);
    }

    // 3. Native Rust endpoint: POST /api/kernel/island/v2/overlay/sync
    // Directly updates Rust Native Win32 Dynamic Island 2.0 & returns pending interactive actions!
    if req.path == "/api/kernel/island/v2/overlay/sync" && req.method.eq_ignore_ascii_case("POST") {
        let body_str = String::from_utf8_lossy(&req.body);
        match apply_sync_json(&ctx.island_state, &body_str) {
            Ok(pending) => {
                island_platform::notify_overlay_update(&ctx.island_state);
                let active = island_platform::is_native_overlay_active(&ctx.island_state);
                let resp_json = format_sync_response_json(active, &pending);
                return write_simple_json(&mut client, 200, "OK", &resp_json);
            }
            Err(err) => {
                let err_json = format!(r#"{{"ok":false,"error":"{}"}}"#, json_escape(err));
                return write_simple_json(&mut client, 400, "Bad Request", &err_json);
            }
        }
    }

    // 3b. Native Rust endpoint: GET /api/kernel/rust/events (drains global Windows RegisterHotKey triggers)
    if req.path == "/api/kernel/rust/events" {
        let (evs, combo) = hotkeys_platform::drain_pending_events(&ctx.hotkey_bus);
        let mut items_json = String::from("[");
        for (i, ev) in evs.iter().enumerate() {
            if i > 0 {
                items_json.push(',');
            }
            items_json.push('"');
            items_json.push_str(&json_escape(ev));
            items_json.push('"');
        }
        items_json.push(']');
        let resp_json = format!(
            r#"{{"ok":true,"events":{},"circlex_hotkey":"{}"}}"#,
            items_json,
            json_escape(&combo)
        );
        return write_simple_json(&mut client, 200, "OK", &resp_json);
    }

    // 3c. Native Rust endpoint: POST /api/kernel/circlex/hotkey (live-rebinds global RegisterHotKey!)
    if req.path == "/api/kernel/circlex/hotkey" && req.method.eq_ignore_ascii_case("POST") {
        let body_str = String::from_utf8_lossy(&req.body);
        if let Some(combo) = extract_json_str_field(&body_str, "hotkey") {
            let applied = hotkeys_platform::set_circlex_hotkey(&ctx.hotkey_bus, &combo);
            let resp_json = format!(r#"{{"ok":true,"hotkey":"{}"}}"#, json_escape(&applied));
            return write_simple_json(&mut client, 200, "OK", &resp_json);
        }
        return write_simple_json(&mut client, 400, "Bad Request", r#"{"ok":false,"error":"missing hotkey"}"#);
    }

    // 3d. Native Rust endpoint: POST /api/kernel/rust/island-temp-hide (used by Go WH_KEYBOARD_LL before pre-capture)
    if req.path == "/api/kernel/rust/island-temp-hide" && req.method.eq_ignore_ascii_case("POST") {
        let body_str = String::from_utf8_lossy(&req.body);
        let hide = body_str.contains("true");
        island_platform::set_temp_hidden(&ctx.island_state, hide);
        let resp_json = format!(
            r#"{{"ok":true,"hidden":{}}}"#,
            if hide { "true" } else { "false" }
        );
        return write_simple_json(&mut client, 200, "OK", &resp_json);
    }

    // 4. Screenshot / CircleX Capture Without Island: hide Rust Win32 overlay for 1 frame before capture!
    let is_clean_capture = req.path == "/api/kernel/island/v2/screenshot"
        || req.path == "/api/kernel/circlex/capture-behind"
        || (req.path == "/api/kernel/capture/screen-now" && !req.raw_target.contains("prefer_cached=1"));
    if is_clean_capture {
        island_platform::set_temp_hidden(&ctx.island_state, true);
        thread::sleep(Duration::from_millis(60));
    }

    let forward_res = forward_to_subsystem(&mut client, &req, &ctx);

    if is_clean_capture {
        island_platform::set_temp_hidden(&ctx.island_state, false);
    }

    forward_res
}

fn extract_json_str_field(body: &str, key: &str) -> Option<String> {
    let needle = format!("\"{}\"", key);
    let idx = body.find(&needle)?;
    let rest = &body[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    if !after.starts_with('"') {
        return None;
    }
    let mut out = String::new();
    let mut esc = false;
    for ch in after[1..].chars() {
        if esc {
            out.push(ch);
            esc = false;
        } else if ch == '\\' {
            esc = true;
        } else if ch == '"' {
            return Some(out);
        } else {
            out.push(ch);
        }
    }
    None
}

fn forward_to_subsystem(
    client: &mut TcpStream,
    req: &ParsedRequest,
    ctx: &Arc<GatewayContext>,
) -> io::Result<()> {
    let backend_addr = format!("127.0.0.1:{}", ctx.subsystem_port);
    let mut backend = match TcpStream::connect_timeout(
        &backend_addr.parse().unwrap(),
        Duration::from_secs(3),
    ) {
        Ok(s) => {
            let _ = s.set_nodelay(true);
            s
        }
        Err(_) => {
            return write_simple_json(
                client,
                503,
                "Service Unavailable",
                r#"{"ok":false,"error":"Luma OS subsystem engine is starting, please retry"}"#,
            );
        }
    };

    let is_html_entry = req.path == "/" || req.path == "/index.html";
    let is_status_json = req.path == "/api/kernel/status" || req.path == "/api/kernel/system";
    let needs_body_rewrite = is_html_entry || is_status_json;

    // Build upstream HTTP/1.1 request
    let mut out_req = format!("{} {} {}\r\n", req.method, req.raw_target, req.version);
    let mut has_token_hdr = false;
    for (k, v) in &req.headers_raw {
        let kl = k.to_ascii_lowercase();
        if kl == "connection" || kl == "transfer-encoding" || kl == "content-length" || kl == "host"
        {
            continue;
        }
        if needs_body_rewrite && kl == "accept-encoding" {
            continue; // Force uncompressed response for clean HTML token injection / JSON enrichment
        }
        if kl == "x-luma-token" {
            has_token_hdr = true;
        }
        out_req.push_str(k);
        out_req.push_str(": ");
        out_req.push_str(v);
        out_req.push_str("\r\n");
    }
    out_req.push_str(&format!("Host: 127.0.0.1:{}\r\n", ctx.subsystem_port));
    if !has_token_hdr && !is_html_entry {
        // Already validated at Rust gateway when required; forward token for authenticated routes
        if let Some(tok) = crate::security::extract_token_from_headers(&req.headers_lower) {
            out_req.push_str(&format!("X-Luma-Token: {}\r\n", tok));
        }
    }
    if !req.body.is_empty() {
        out_req.push_str(&format!("Content-Length: {}\r\n", req.body.len()));
    }
    out_req.push_str("Connection: close\r\n\r\n");

    backend.write_all(out_req.as_bytes())?;
    if !req.body.is_empty() {
        backend.write_all(&req.body)?;
    }
    backend.flush()?;

    // Streaming pass-through for all non-rewritten responses (MJPEG, SSE, video Range, assets, downloads)
    if !needs_body_rewrite {
        let _ = io::copy(&mut backend, client);
        let _ = client.flush();
        let _ = client.shutdown(Shutdown::Write);
        return Ok(());
    }

    // Buffered rewrite for HTML entry (inject <meta name="luma-session-token"> + HttpOnly cookie)
    // and /api/kernel/status | /api/kernel/system (enrich with LumaCore-RS 4.0 metadata)
    let mut raw_resp = Vec::with_capacity(16 * 1024);
    backend.read_to_end(&mut raw_resp)?;

    let split_pos = find_header_end(&raw_resp);
    let Some(hdr_end) = split_pos else {
        client.write_all(&raw_resp)?;
        return client.flush();
    };

    let hdr_text = String::from_utf8_lossy(&raw_resp[..hdr_end]);
    let body_raw = &raw_resp[hdr_end + 4..];

    // Check if chunked transfer encoding was returned by Go net/http
    let mut status_line = "HTTP/1.1 200 OK".to_string();
    let mut resp_headers: Vec<(String, String)> = Vec::new();
    let mut is_chunked = false;
    let mut is_html_ct = false;
    let mut is_json_ct = false;

    for (idx, line) in hdr_text.split("\r\n").enumerate() {
        if idx == 0 {
            status_line = line.to_string();
            continue;
        }
        if let Some((k, v)) = line.split_once(':') {
            let kl = k.trim().to_ascii_lowercase();
            let val = v.trim().to_string();
            if kl == "transfer-encoding" && val.to_ascii_lowercase().contains("chunked") {
                is_chunked = true;
                continue;
            }
            if kl == "content-length" || kl == "connection" {
                continue;
            }
            if kl == "content-type" {
                let vl = val.to_ascii_lowercase();
                if vl.contains("text/html") {
                    is_html_ct = true;
                } else if vl.contains("application/json") {
                    is_json_ct = true;
                }
            }
            resp_headers.push((k.trim().to_string(), val));
        }
    }

    let decoded_body: Vec<u8> = if is_chunked {
        decode_chunked_body(body_raw)
    } else {
        body_raw.to_vec()
    };

    let final_body: Vec<u8> = if is_html_entry && is_html_ct {
        let html = String::from_utf8_lossy(&decoded_body);
        let meta_tag = format!(
            r#"<meta name="luma-session-token" content="{}" />"#,
            ctx.session_token
        );
        let injected = if html.contains("name=\"luma-session-token\"") {
            html.into_owned()
        } else if let Some(pos) = html.find("</head>") {
            let mut s = String::with_capacity(html.len() + meta_tag.len() + 4);
            s.push_str(&html[..pos]);
            s.push_str(&meta_tag);
            s.push('\n');
            s.push_str(&html[pos..]);
            s
        } else {
            format!("{}\n{}", meta_tag, html)
        };
        resp_headers.push((
            "Set-Cookie".to_string(),
            format!(
                "luma_session_token={}; HttpOnly; SameSite=Strict; Path=/",
                ctx.session_token
            ),
        ));
        resp_headers.push(("X-Luma-Kernel".to_string(), "LumaCore-RS 4.0 (Rust)".to_string()));
        injected.into_bytes()
    } else if is_status_json && is_json_ct {
        let text = String::from_utf8_lossy(&decoded_body);
        let trimmed = text.trim_start();
        if trimmed.starts_with('{') && !trimmed.contains("\"rust_kernel\"") {
            let inject = format!(
                r#"{{"kernel_engine":"LumaCore-RS 4.0 (Rust)","rust_kernel":true,"rust_gateway_port":{},"island_v2_rust_overlay":true,"#,
                ctx.listen_port
            );
            let mut enriched = String::with_capacity(trimmed.len() + inject.len());
            enriched.push_str(&inject);
            enriched.push_str(&trimmed[1..]);
            enriched.into_bytes()
        } else {
            decoded_body
        }
    } else {
        decoded_body
    };

    let mut out_resp = format!("{}\r\n", status_line);
    for (k, v) in resp_headers {
        out_resp.push_str(&k);
        out_resp.push_str(": ");
        out_resp.push_str(&v);
        out_resp.push_str("\r\n");
    }
    out_resp.push_str(&format!(
        "Content-Length: {}\r\nConnection: close\r\n\r\n",
        final_body.len()
    ));

    client.write_all(out_resp.as_bytes())?;
    client.write_all(&final_body)?;
    client.flush()
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

fn decode_chunked_body(raw: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < raw.len() {
        let Some(rel_end) = raw[i..].windows(2).position(|w| w == b"\r\n") else {
            break;
        };
        let line = String::from_utf8_lossy(&raw[i..i + rel_end]);
        let hex = line.trim().split(';').next().unwrap_or("0").trim();
        let sz = usize::from_str_radix(hex, 16).unwrap_or(0);
        i += rel_end + 2;
        if sz == 0 {
            break;
        }
        let end = (i + sz).min(raw.len());
        out.extend_from_slice(&raw[i..end]);
        i = end;
        if raw.get(i..i + 2) == Some(b"\r\n") {
            i += 2;
        }
    }
    out
}
