use std::collections::HashMap;
use std::env;
use std::time::{SystemTime, UNIX_EPOCH};

/// Generates a cryptographically secure 256-bit hex session token (64 hex chars).
/// Uses Windows BCryptGenRandom on Windows and /dev/urandom on Unix.
pub fn init_session_token() -> String {
    if let Ok(existing) = env::var("LUMA_SESSION_TOKEN") {
        let trimmed = existing.trim();
        if trimmed.len() >= 32 {
            return trimmed.to_string();
        }
    }
    let mut bytes = [0u8; 32];
    if !fill_os_random(&mut bytes) {
        // High-entropy SHA-256 fallback if OS CSPRNG unavailable
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let pid = std::process::id();
        let seed = format!("LumaCoreRS4:{}:{}:{:p}", now, pid, &bytes);
        bytes = sha256(seed.as_bytes());
    }
    let hex = to_hex(&bytes);
    env::set_var("LUMA_SESSION_TOKEN", &hex);
    hex
}

#[cfg(windows)]
fn fill_os_random(out: &mut [u8]) -> bool {
    #[link(name = "bcrypt")]
    extern "system" {
        fn BCryptGenRandom(
            h_algorithm: *mut core::ffi::c_void,
            pb_buffer: *mut u8,
            cb_buffer: u32,
            dw_flags: u32,
        ) -> i32;
    }
    const BCRYPT_USE_SYSTEM_PREFERRED_RNG: u32 = 0x0000_0002;
    let status = unsafe {
        BCryptGenRandom(
            core::ptr::null_mut(),
            out.as_mut_ptr(),
            out.len() as u32,
            BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        )
    };
    status == 0
}

#[cfg(not(windows))]
fn fill_os_random(out: &mut [u8]) -> bool {
    use std::fs::File;
    use std::io::Read;
    if let Ok(mut f) = File::open("/dev/urandom") {
        return f.read_exact(out).is_ok();
    }
    false
}

/// Constant-time comparison preventing timing side-channels on X-Luma-Token.
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() || ab.is_empty() {
        return false;
    }
    let mut diff: u8 = 0;
    for (&x, &y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Anti-DNS-rebinding Host validation.
pub fn is_allowed_local_host(host_header: &str) -> bool {
    let h = host_header.trim().to_ascii_lowercase();
    if h.is_empty() {
        return true;
    }
    let host_only = if h.starts_with('[') {
        if let Some(end) = h.find(']') {
            &h[1..end]
        } else {
            &h
        }
    } else if let Some((left, _)) = h.split_once(':') {
        left
    } else {
        &h
    };
    host_only == "127.0.0.1" || host_only == "localhost" || host_only == "::1"
}

/// Strict Origin validation on /api/* endpoints to block cross-site browser attacks.
pub fn is_allowed_local_origin(origin: &str) -> bool {
    let o = origin.trim().to_ascii_lowercase();
    if o.is_empty() {
        return true;
    }
    o == "http://127.0.0.1"
        || o.starts_with("http://127.0.0.1:")
        || o == "http://localhost"
        || o.starts_with("http://localhost:")
        || o.starts_with("https://127.0.0.1:")
        || o.starts_with("https://localhost:")
}

/// Extracts session token from X-Luma-Token header or HttpOnly luma_session_token cookie.
pub fn extract_token_from_headers(headers: &HashMap<String, String>) -> Option<String> {
    if let Some(v) = headers.get("x-luma-token") {
        let t = v.trim();
        if !t.is_empty() {
            return Some(t.to_string());
        }
    }
    if let Some(cookie) = headers.get("cookie") {
        for part in cookie.split(';') {
            let trimmed = part.trim();
            if let Some(val) = trimmed.strip_prefix("luma_session_token=") {
                let v = val.trim();
                if !v.is_empty() {
                    return Some(v.to_string());
                }
            }
        }
    }
    None
}

/// Validates HTTP request security rules at the Rust Gateway layer.
/// Returns Ok(()) or Err((status_code, status_text, json_error)).
pub fn validate_http_request(
    method: &str,
    path: &str,
    headers: &HashMap<String, String>,
    expected_token: &str,
) -> Result<(), (u16, &'static str, &'static str)> {
    let is_phone_lan =
        path.starts_with("/api/kernel/connect2/") || path == "/LumaConnect_2.0.apk";

    if !is_phone_lan {
        if let Some(host) = headers.get("host") {
            if !is_allowed_local_host(host) {
                return Err((403, "Forbidden", r#"{"ok":false,"error":"forbidden host"}"#));
            }
        }
    }

    if path.starts_with("/api/") {
        if let Some(origin) = headers.get("origin") {
            if !is_allowed_local_origin(origin) {
                return Err((
                    403,
                    "Forbidden",
                    r#"{"ok":false,"error":"forbidden origin"}"#,
                ));
            }
        }
    }

    let strict_post_json = matches!(
        path,
        "/api/kernel/exec"
            | "/api/kernel/launch"
            | "/api/kernel/power"
            | "/api/kernel/shell-restore"
            | "/api/kernel/vault/auth"
            | "/api/kernel/power-plan"
    );
    if strict_post_json {
        if !method.eq_ignore_ascii_case("POST") {
            return Err((
                405,
                "Method Not Allowed",
                r#"{"ok":false,"error":"POST method required"}"#,
            ));
        }
        let ct = headers
            .get("content-type")
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        if !ct.trim().starts_with("application/json") {
            return Err((
                415,
                "Unsupported Media Type",
                r#"{"ok":false,"error":"Content-Type: application/json required"}"#,
            ));
        }
    }

    let mut requires_token = false;
    if path.starts_with("/api/kernel/") {
        let is_read_method = method.eq_ignore_ascii_case("GET")
            || method.eq_ignore_ascii_case("HEAD")
            || method.eq_ignore_ascii_case("OPTIONS");
        if !is_read_method
            && path != "/api/kernel/connect2/unlock-challenge/respond"
            && path != "/api/kernel/connect2/phone-frame"
        {
            requires_token = true;
        }
        if matches!(
            path,
            "/api/kernel/exec"
                | "/api/kernel/launch"
                | "/api/kernel/power"
                | "/api/kernel/vfs"
        ) || path.starts_with("/api/kernel/fs")
            || path.starts_with("/api/kernel/vault/")
        {
            requires_token = true;
        }
    }

    if requires_token {
        let provided = extract_token_from_headers(headers).unwrap_or_default();
        if !constant_time_eq(&provided, expected_token) {
            return Err((
                403,
                "Forbidden",
                r#"{"ok":false,"error":"forbidden: valid X-Luma-Token session token required"}"#,
            ));
        }
    }

    Ok(())
}

/// Pure-Rust SHA-256 (FIPS 180-4) used for embedded subsystem extraction fingerprinting and fallback entropy.
pub fn sha256(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 64];
    for chunk in padded.chunks_exact(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for i in 0..8 {
        out[i * 4..i * 4 + 4].copy_from_slice(&h[i].to_be_bytes());
    }
    out
}

pub fn to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        s.push(HEX[(b >> 4) as usize] as char);
        s.push(HEX[(b & 0x0f) as usize] as char);
    }
    s
}

pub fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

/// Minimal zero-dependency JSON value parser for Dynamic Island overlay sync & control messages.
#[derive(Debug, Clone)]
pub enum JsonVal {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<JsonVal>),
    Obj(HashMap<String, JsonVal>),
}

impl JsonVal {
    pub fn as_obj(&self) -> Option<&HashMap<String, JsonVal>> {
        match self {
            JsonVal::Obj(m) => Some(m),
            _ => None,
        }
    }
    pub fn get(&self, k: &str) -> Option<&JsonVal> {
        self.as_obj()?.get(k)
    }
    pub fn as_bool(&self) -> Option<bool> {
        match self {
            JsonVal::Bool(b) => Some(*b),
            _ => None,
        }
    }
    pub fn as_f64(&self) -> Option<f64> {
        match self {
            JsonVal::Num(n) => Some(*n),
            _ => None,
        }
    }
    pub fn as_str(&self) -> Option<&str> {
        match self {
            JsonVal::Str(s) => Some(s.as_str()),
            _ => None,
        }
    }
    pub fn as_arr(&self) -> Option<&[JsonVal]> {
        match self {
            JsonVal::Arr(a) => Some(a.as_slice()),
            _ => None,
        }
    }
}

pub fn parse_json(input: &str) -> Option<JsonVal> {
    let mut p = JsonParser {
        b: input.as_bytes(),
        i: 0,
    };
    p.skip_ws();
    p.parse_val()
}

struct JsonParser<'a> {
    b: &'a [u8],
    i: usize,
}

impl<'a> JsonParser<'a> {
    fn skip_ws(&mut self) {
        while self.i < self.b.len() && matches!(self.b[self.i], b' ' | b'\n' | b'\r' | b'\t') {
            self.i += 1;
        }
    }
    fn peek(&self) -> Option<u8> {
        self.b.get(self.i).copied()
    }
    fn parse_val(&mut self) -> Option<JsonVal> {
        self.skip_ws();
        match self.peek()? {
            b'{' => self.parse_obj(),
            b'[' => self.parse_arr(),
            b'"' => self.parse_str().map(JsonVal::Str),
            b't' => {
                if self.b[self.i..].starts_with(b"true") {
                    self.i += 4;
                    Some(JsonVal::Bool(true))
                } else {
                    None
                }
            }
            b'f' => {
                if self.b[self.i..].starts_with(b"false") {
                    self.i += 5;
                    Some(JsonVal::Bool(false))
                } else {
                    None
                }
            }
            b'n' => {
                if self.b[self.i..].starts_with(b"null") {
                    self.i += 4;
                    Some(JsonVal::Null)
                } else {
                    None
                }
            }
            b'-' | b'0'..=b'9' => self.parse_num(),
            _ => None,
        }
    }
    fn parse_obj(&mut self) -> Option<JsonVal> {
        self.i += 1; // '{'
        let mut map = HashMap::new();
        self.skip_ws();
        if self.peek() == Some(b'}') {
            self.i += 1;
            return Some(JsonVal::Obj(map));
        }
        loop {
            self.skip_ws();
            let k = self.parse_str()?;
            self.skip_ws();
            if self.peek()? != b':' {
                return None;
            }
            self.i += 1;
            let v = self.parse_val()?;
            map.insert(k, v);
            self.skip_ws();
            match self.peek()? {
                b',' => self.i += 1,
                b'}' => {
                    self.i += 1;
                    return Some(JsonVal::Obj(map));
                }
                _ => return None,
            }
        }
    }
    fn parse_arr(&mut self) -> Option<JsonVal> {
        self.i += 1; // '['
        let mut arr = Vec::new();
        self.skip_ws();
        if self.peek() == Some(b']') {
            self.i += 1;
            return Some(JsonVal::Arr(arr));
        }
        loop {
            let v = self.parse_val()?;
            arr.push(v);
            self.skip_ws();
            match self.peek()? {
                b',' => self.i += 1,
                b']' => {
                    self.i += 1;
                    return Some(JsonVal::Arr(arr));
                }
                _ => return None,
            }
        }
    }
    fn parse_str(&mut self) -> Option<String> {
        if self.peek()? != b'"' {
            return None;
        }
        self.i += 1;
        let mut out = String::new();
        while self.i < self.b.len() {
            let byte = self.b[self.i];
            if byte == b'"' {
                self.i += 1;
                return Some(out);
            }
            if byte == b'\\' {
                self.i += 1;
                let esc = *self.b.get(self.i)?;
                self.i += 1;
                match esc {
                    b'"' => out.push('"'),
                    b'\\' => out.push('\\'),
                    b'/' => out.push('/'),
                    b'b' => out.push('\u{0008}'),
                    b'f' => out.push('\u{000c}'),
                    b'n' => out.push('\n'),
                    b'r' => out.push('\r'),
                    b't' => out.push('\t'),
                    b'u' => {
                        let code = self.parse_hex4()?;
                        if (0xD800..=0xDBFF).contains(&code)
                            && self.b.get(self.i..self.i + 2) == Some(b"\\u")
                        {
                            self.i += 2;
                            let low = self.parse_hex4()?;
                            let combined =
                                0x10000 + (((code as u32 - 0xD800) << 10) | (low as u32 - 0xDC00));
                            if let Some(ch) = char::from_u32(combined) {
                                out.push(ch);
                            }
                        } else if let Some(ch) = char::from_u32(code as u32) {
                            out.push(ch);
                        }
                    }
                    _ => out.push(esc as char),
                }
            } else {
                // Copy valid UTF-8 slice up to next quote or backslash
                let start = self.i;
                while self.i < self.b.len() && self.b[self.i] != b'"' && self.b[self.i] != b'\\' {
                    self.i += 1;
                }
                let s = std::str::from_utf8(&self.b[start..self.i]).ok()?;
                out.push_str(s);
            }
        }
        None
    }
    fn parse_hex4(&mut self) -> Option<u16> {
        let slice = self.b.get(self.i..self.i + 4)?;
        self.i += 4;
        let s = std::str::from_utf8(slice).ok()?;
        u16::from_str_radix(s, 16).ok()
    }
    fn parse_num(&mut self) -> Option<JsonVal> {
        let start = self.i;
        while self.i < self.b.len()
            && matches!(
                self.b[self.i],
                b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9'
            )
        {
            self.i += 1;
        }
        let s = std::str::from_utf8(&self.b[start..self.i]).ok()?;
        s.parse::<f64>().ok().map(JsonVal::Num)
    }
}
