#![cfg(windows)]
#![allow(non_snake_case, non_camel_case_types, dead_code)]

use core::ffi::c_void;
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::OnceLock;
use std::thread;
use std::time::Instant;

use crate::island_state::{
    parse_hex_rgb, queue_overlay_action, IslandOverlayState, SharedIslandState, SpringChannel,
};

type HWND = *mut c_void;
type HDC = *mut c_void;
type HBITMAP = *mut c_void;
type HFONT = *mut c_void;
type HGDIOBJ = *mut c_void;
type HINSTANCE = *mut c_void;
type HICON = *mut c_void;
type HCURSOR = *mut c_void;
type HBRUSH = *mut c_void;
type HMENU = *mut c_void;
type WPARAM = usize;
type LPARAM = isize;
type LRESULT = isize;
type BOOL = i32;
type UINT = u32;
type DWORD = u32;

const WS_POPUP: DWORD = 0x8000_0000;
const WS_EX_LAYERED: DWORD = 0x0008_0000;
const WS_EX_TOPMOST: DWORD = 0x0000_0008;
const WS_EX_TOOLWINDOW: DWORD = 0x0000_0080;
const WS_EX_NOACTIVATE: DWORD = 0x0800_0000;

const SW_HIDE: i32 = 0;
const SW_SHOWNOACTIVATE: i32 = 4;

const WM_DESTROY: UINT = 0x0002;
const WM_NCHITTEST: UINT = 0x0084;
const WM_TIMER: UINT = 0x0113;
const WM_MOUSEMOVE: UINT = 0x0200;
const WM_LBUTTONDOWN: UINT = 0x0201;
const WM_LBUTTONUP: UINT = 0x0202;
const WM_RBUTTONUP: UINT = 0x0205;
const WM_APP_SYNC: UINT = 0x8000 + 42;

const HTTRANSPARENT: LRESULT = -1;
const HTCLIENT: LRESULT = 1;

const SM_CXSCREEN: i32 = 0;
const BI_RGB: DWORD = 0;
const DIB_RGB_COLORS: UINT = 0;
const AC_SRC_OVER: u8 = 0x00;
const AC_SRC_ALPHA: u8 = 0x01;
const ULW_ALPHA: DWORD = 0x0000_0002;

const TRANSPARENT_BK: i32 = 1;
const DT_LEFT: UINT = 0x0000_0000;
const DT_CENTER: UINT = 0x0000_0001;
const DT_VCENTER: UINT = 0x0000_0004;
const DT_SINGLELINE: UINT = 0x0000_0020;
const DT_NOPREFIX: UINT = 0x0000_0800;
const DT_END_ELLIPSIS: UINT = 0x0000_8000;

const FW_NORMAL: i32 = 400;
const FW_SEMIBOLD: i32 = 600;
const FW_BOLD: i32 = 700;
const DEFAULT_CHARSET: DWORD = 1;
const CLEARTYPE_QUALITY: DWORD = 5;

const IDC_ARROW: *const u16 = 32512 as *const u16;
const VK_MEDIA_NEXT_TRACK: u8 = 0xB0;
const VK_MEDIA_PREV_TRACK: u8 = 0xB1;
const VK_MEDIA_PLAY_PAUSE: u8 = 0xB3;
const KEYEVENTF_KEYUP: DWORD = 0x0002;

const QUNS_RUNNING_D3D_FULL_SCREEN: i32 = 3;

const CANVAS_W: i32 = 540;
const CANVAS_H: i32 = 300;
const TEXT_BUF_W: i32 = 480;
const TEXT_BUF_H: i32 = 42;
const TIMER_FRAME_ID: usize = 777;

#[repr(C)]
struct WNDCLASSEXW {
    cbSize: UINT,
    style: UINT,
    lpfnWndProc: Option<unsafe extern "system" fn(HWND, UINT, WPARAM, LPARAM) -> LRESULT>,
    cbClsExtra: i32,
    cbWndExtra: i32,
    hInstance: HINSTANCE,
    hIcon: HICON,
    hCursor: HCURSOR,
    hbrBackground: HBRUSH,
    lpszMenuName: *const u16,
    lpszClassName: *const u16,
    hIconSm: HICON,
}

#[repr(C)]
struct POINT {
    x: i32,
    y: i32,
}

#[repr(C)]
struct SIZE {
    cx: i32,
    cy: i32,
}

#[repr(C)]
struct RECT {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[repr(C)]
struct MSG {
    hwnd: HWND,
    message: UINT,
    wParam: WPARAM,
    lParam: LPARAM,
    time: DWORD,
    pt: POINT,
}

#[repr(C)]
struct BITMAPINFOHEADER {
    biSize: DWORD,
    biWidth: i32,
    biHeight: i32,
    biPlanes: u16,
    biBitCount: u16,
    biCompression: DWORD,
    biSizeImage: DWORD,
    biXPelsPerMeter: i32,
    biYPelsPerMeter: i32,
    biClrUsed: DWORD,
    biClrImportant: DWORD,
}

#[repr(C)]
struct BITMAPINFO {
    bmiHeader: BITMAPINFOHEADER,
    bmiColors: [DWORD; 1],
}

#[repr(C)]
struct BLENDFUNCTION {
    BlendOp: u8,
    BlendFlags: u8,
    SourceConstantAlpha: u8,
    AlphaFormat: u8,
}

#[link(name = "user32")]
extern "system" {
    fn RegisterClassExW(lpwcx: *const WNDCLASSEXW) -> u16;
    fn CreateWindowExW(
        dwExStyle: DWORD,
        lpClassName: *const u16,
        lpWindowName: *const u16,
        dwStyle: DWORD,
        X: i32,
        Y: i32,
        nWidth: i32,
        nHeight: i32,
        hWndParent: HWND,
        hMenu: HMENU,
        hInstance: HINSTANCE,
        lpParam: *mut c_void,
    ) -> HWND;
    fn DefWindowProcW(hWnd: HWND, Msg: UINT, wParam: WPARAM, lParam: LPARAM) -> LRESULT;
    fn GetMessageW(lpMsg: *mut MSG, hWnd: HWND, wMsgFilterMin: UINT, wMsgFilterMax: UINT) -> BOOL;
    fn TranslateMessage(lpMsg: *const MSG) -> BOOL;
    fn DispatchMessageW(lpMsg: *const MSG) -> LRESULT;
    fn PostMessageW(hWnd: HWND, Msg: UINT, wParam: WPARAM, lParam: LPARAM) -> BOOL;
    fn PostQuitMessage(nExitCode: i32);
    fn ShowWindow(hWnd: HWND, nCmdShow: i32) -> BOOL;
    fn SetTimer(hWnd: HWND, nIDEvent: usize, uElapse: UINT, lpTimerFunc: *const c_void) -> usize;
    fn GetSystemMetrics(nIndex: i32) -> i32;
    fn GetDC(hWnd: HWND) -> HDC;
    fn ReleaseDC(hWnd: HWND, hDC: HDC) -> i32;
    fn UpdateLayeredWindow(
        hWnd: HWND,
        hdcDst: HDC,
        pptDst: *const POINT,
        psize: *const SIZE,
        hdcSrc: HDC,
        pptSrc: *const POINT,
        crKey: DWORD,
        pblend: *const BLENDFUNCTION,
        dwFlags: DWORD,
    ) -> BOOL;
    fn LoadCursorW(hInstance: HINSTANCE, lpCursorName: *const u16) -> HCURSOR;
    fn DrawTextW(hdc: HDC, lpchText: *const u16, cchText: i32, lprc: *mut RECT, format: UINT) -> i32;
    fn ScreenToClient(hWnd: HWND, lpPoint: *mut POINT) -> BOOL;
    fn GetForegroundWindow() -> HWND;
    fn GetWindowTextW(hWnd: HWND, lpString: *mut u16, nMaxCount: i32) -> i32;
    fn SetCapture(hWnd: HWND) -> HWND;
    fn ReleaseCapture() -> BOOL;
    fn keybd_event(bVk: u8, bScan: u8, dwFlags: DWORD, dwExtraInfo: usize);
}

#[link(name = "gdi32")]
extern "system" {
    fn CreateCompatibleDC(hdc: HDC) -> HDC;
    fn DeleteDC(hdc: HDC) -> BOOL;
    fn CreateDIBSection(
        hdc: HDC,
        pbmi: *const BITMAPINFO,
        usage: UINT,
        ppvBits: *mut *mut c_void,
        hSection: *mut c_void,
        offset: DWORD,
    ) -> HBITMAP;
    fn SelectObject(hdc: HDC, h: HGDIOBJ) -> HGDIOBJ;
    fn DeleteObject(ho: HGDIOBJ) -> BOOL;
    fn SetBkMode(hdc: HDC, mode: i32) -> i32;
    fn SetTextColor(hdc: HDC, color: DWORD) -> DWORD;
    fn CreateFontW(
        cHeight: i32,
        cWidth: i32,
        cEscapement: i32,
        cOrientation: i32,
        cWeight: i32,
        bItalic: DWORD,
        bUnderline: DWORD,
        bStrikeOut: DWORD,
        iCharSet: DWORD,
        iOutPrecision: DWORD,
        iClipPrecision: DWORD,
        iQuality: DWORD,
        iPitchAndFamily: DWORD,
        pszFaceName: *const u16,
    ) -> HFONT;
    fn GetTextExtentPoint32W(hdc: HDC, lpString: *const u16, c: i32, psizl: *mut SIZE) -> BOOL;
}

#[link(name = "kernel32")]
extern "system" {
    fn GetModuleHandleW(lpModuleName: *const u16) -> HINSTANCE;
}

#[link(name = "shell32")]
extern "system" {
    fn SHQueryUserNotificationState(pquns: *mut i32) -> i32;
}

static OVERLAY_HWND: AtomicIsize = AtomicIsize::new(0);
static OVERLAY_VISIBLE_NOW: AtomicBool = AtomicBool::new(false);
static SHARED_GLOBAL: OnceLock<SharedIslandState> = OnceLock::new();

pub fn start_overlay_thread(shared: SharedIslandState) {
    let _ = SHARED_GLOBAL.set(shared);
    thread::spawn(|| unsafe {
        run_win32_overlay_loop();
    });
}

pub fn notify_overlay_update(_shared: &SharedIslandState) {
    let h = OVERLAY_HWND.load(Ordering::Relaxed);
    if h != 0 {
        unsafe {
            PostMessageW(h as HWND, WM_APP_SYNC, 0, 0);
        }
    }
}

pub fn set_temp_hidden(shared: &SharedIslandState, hidden: bool) {
    if let Ok(mut st) = shared.lock() {
        st.temp_hidden = hidden;
    }
    notify_overlay_update(shared);
}

pub fn is_native_overlay_active(_shared: &SharedIslandState) -> bool {
    OVERLAY_VISIBLE_NOW.load(Ordering::Relaxed)
}

fn to_utf16_nul(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn send_media_vk(vk: u8) {
    unsafe {
        keybd_event(vk, 0, 0, 0);
        keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
    }
}

fn is_luma_os_foreground() -> bool {
    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_null() {
            return false;
        }
        let mut buf = [0u16; 128];
        let n = GetWindowTextW(fg, buf.as_mut_ptr(), buf.len() as i32);
        if n <= 0 {
            return false;
        }
        let title = String::from_utf16_lossy(&buf[..n as usize]).to_ascii_lowercase();
        title.contains("luma os") || title.contains("lumaos")
    }
}

fn is_external_d3d_game_fullscreen() -> bool {
    if is_luma_os_foreground() {
        return false;
    }
    unsafe {
        let mut state: i32 = 0;
        if SHQueryUserNotificationState(&mut state) == 0 {
            return state == QUNS_RUNNING_D3D_FULL_SCREEN;
        }
    }
    false
}

/// Persistent Win32 overlay renderer state (owned exclusively by the Win32 UI thread).
struct OverlayRenderer {
    hwnd: HWND,
    mem_dc: HDC,
    hbmp: HBITMAP,
    bits: *mut u8,
    text_dc: HDC,
    text_bmp: HBITMAP,
    text_bits: *mut u8,
    font_bold: HFONT,
    font_sub: HFONT,
    font_karaoke: HFONT,
    font_banner: HFONT,
    // 4x sub-stepped spring channels
    sp_w: SpringChannel,
    sp_h: SpringChannel,
    sp_r: SpringChannel,
    sp_x: SpringChannel,
    sp_y: SpringChannel,
    sp_bx: SpringChannel,
    sp_bsz: SpringChannel,
    // Interactive state
    local_expanded_override: Option<bool>,
    mouse_x: i32,
    mouse_y: i32,
    hovered: bool,
    dragging: bool,
    drag_start_x: i32,
    drag_start_y: i32,
    last_frame: Instant,
    wave_phase: f64,
    shown: bool,
    // Hit boxes in canvas coordinates (updated every frame)
    cap_rect: (f64, f64, f64, f64),
    bubble_rect: (f64, f64, f64, f64),
    btn_prev_rect: (f64, f64, f64, f64),
    btn_play_rect: (f64, f64, f64, f64),
    btn_next_rect: (f64, f64, f64, f64),
    seek_rect: (f64, f64, f64, f64),
    has_media_controls: bool,
}

static mut RENDERER_PTR: *mut OverlayRenderer = null_mut();

unsafe fn create_dib_32(screen_dc: HDC, w: i32, h: i32) -> (HDC, HBITMAP, *mut u8) {
    let dc = CreateCompatibleDC(screen_dc);
    let bi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as DWORD,
            biWidth: w,
            biHeight: -h, // top-down BGRA
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            biSizeImage: 0,
            biXPelsPerMeter: 0,
            biYPelsPerMeter: 0,
            biClrUsed: 0,
            biClrImportant: 0,
        },
        bmiColors: [0],
    };
    let mut bits: *mut c_void = null_mut();
    let bmp = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
    SelectObject(dc, bmp);
    (dc, bmp, bits as *mut u8)
}

unsafe fn create_segoe_font(px: i32, weight: i32) -> HFONT {
    let face = to_utf16_nul("Segoe UI");
    CreateFontW(
        -px,
        0,
        0,
        0,
        weight,
        0,
        0,
        0,
        DEFAULT_CHARSET,
        0,
        0,
        CLEARTYPE_QUALITY,
        0,
        face.as_ptr(),
    )
}

unsafe fn run_win32_overlay_loop() {
    let hinst = GetModuleHandleW(null());
    let cls_name = to_utf16_nul("LumaCoreRS_DynamicIsland2_Overlay");

    let wc = WNDCLASSEXW {
        cbSize: std::mem::size_of::<WNDCLASSEXW>() as UINT,
        style: 0,
        lpfnWndProc: Some(overlay_wnd_proc),
        cbClsExtra: 0,
        cbWndExtra: 0,
        hInstance: hinst,
        hIcon: null_mut(),
        hCursor: LoadCursorW(null_mut(), IDC_ARROW),
        hbrBackground: null_mut(),
        lpszMenuName: null(),
        lpszClassName: cls_name.as_ptr(),
        hIconSm: null_mut(),
    };
    RegisterClassExW(&wc);

    let screen_w = GetSystemMetrics(SM_CXSCREEN).max(1280);
    let win_x = (screen_w - CANVAS_W) / 2;

    let hwnd = CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED,
        cls_name.as_ptr(),
        to_utf16_nul("Luma Dynamic Island 2.0").as_ptr(),
        WS_POPUP,
        win_x,
        0,
        CANVAS_W,
        CANVAS_H,
        null_mut(),
        null_mut(),
        hinst,
        null_mut(),
    );
    if hwnd.is_null() {
        return;
    }

    let screen_dc = GetDC(null_mut());
    let (mem_dc, hbmp, bits) = create_dib_32(screen_dc, CANVAS_W, CANVAS_H);
    let (text_dc, text_bmp, text_bits) = create_dib_32(screen_dc, TEXT_BUF_W, TEXT_BUF_H);
    ReleaseDC(null_mut(), screen_dc);

    let renderer = Box::new(OverlayRenderer {
        hwnd,
        mem_dc,
        hbmp,
        bits,
        text_dc,
        text_bmp,
        text_bits,
        font_bold: create_segoe_font(14, FW_BOLD),
        font_sub: create_segoe_font(11, FW_NORMAL),
        font_karaoke: create_segoe_font(13, FW_SEMIBOLD),
        font_banner: create_segoe_font(10, FW_BOLD),
        sp_w: SpringChannel::new(156.0),
        sp_h: SpringChannel::new(34.0),
        sp_r: SpringChannel::new(22.0),
        sp_x: SpringChannel::new(0.0),
        sp_y: SpringChannel::new(10.0),
        sp_bx: SpringChannel::new(112.0),
        sp_bsz: SpringChannel::new(34.0),
        local_expanded_override: None,
        mouse_x: CANVAS_W / 2,
        mouse_y: 28,
        hovered: false,
        dragging: false,
        drag_start_x: 0,
        drag_start_y: 0,
        last_frame: Instant::now(),
        wave_phase: 0.0,
        shown: false,
        cap_rect: (190.0, 10.0, 156.0, 34.0),
        bubble_rect: (0.0, 0.0, 0.0, 0.0),
        btn_prev_rect: (0.0, 0.0, 0.0, 0.0),
        btn_play_rect: (0.0, 0.0, 0.0, 0.0),
        btn_next_rect: (0.0, 0.0, 0.0, 0.0),
        seek_rect: (0.0, 0.0, 0.0, 0.0),
        has_media_controls: false,
    });

    RENDERER_PTR = Box::into_raw(renderer);
    OVERLAY_HWND.store(hwnd as isize, Ordering::Relaxed);

    // 60 FPS high-fluidity animation timer (16ms)
    SetTimer(hwnd, TIMER_FRAME_ID, 16, null());

    let mut msg: MSG = std::mem::zeroed();
    while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    if !RENDERER_PTR.is_null() {
        let r = Box::from_raw(RENDERER_PTR);
        RENDERER_PTR = null_mut();
        DeleteObject(r.font_bold);
        DeleteObject(r.font_sub);
        DeleteObject(r.font_karaoke);
        DeleteObject(r.font_banner);
        DeleteObject(r.hbmp);
        DeleteDC(r.mem_dc);
        DeleteObject(r.text_bmp);
        DeleteDC(r.text_dc);
    }
    OVERLAY_HWND.store(0, Ordering::Relaxed);
    OVERLAY_VISIBLE_NOW.store(false, Ordering::Relaxed);
}

fn pt_in_rect(px: f64, py: f64, r: (f64, f64, f64, f64)) -> bool {
    r.2 > 1.0 && r.3 > 1.0 && px >= r.0 && px <= r.0 + r.2 && py >= r.1 && py <= r.1 + r.3
}

unsafe extern "system" fn overlay_wnd_proc(
    hwnd: HWND,
    msg: UINT,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_NCHITTEST => {
            if RENDERER_PTR.is_null() {
                return HTTRANSPARENT;
            }
            let r = &*RENDERER_PTR;
            let sx = (lparam & 0xFFFF) as i16 as i32;
            let sy = ((lparam >> 16) & 0xFFFF) as i16 as i32;
            let mut pt = POINT { x: sx, y: sy };
            ScreenToClient(hwnd, &mut pt);
            let px = pt.x as f64;
            let py = pt.y as f64;
            if pt_in_rect(px, py, r.cap_rect) || pt_in_rect(px, py, r.bubble_rect) {
                return HTCLIENT;
            }
            return HTTRANSPARENT;
        }
        WM_MOUSEMOVE => {
            if !RENDERER_PTR.is_null() {
                let r = &mut *RENDERER_PTR;
                r.mouse_x = (lparam & 0xFFFF) as i16 as i32;
                r.mouse_y = ((lparam >> 16) & 0xFFFF) as i16 as i32;
                r.hovered = pt_in_rect(r.mouse_x as f64, r.mouse_y as f64, r.cap_rect);
            }
            return 0;
        }
        WM_LBUTTONDOWN => {
            if !RENDERER_PTR.is_null() {
                let r = &mut *RENDERER_PTR;
                r.drag_start_x = (lparam & 0xFFFF) as i16 as i32;
                r.drag_start_y = ((lparam >> 16) & 0xFFFF) as i16 as i32;
                r.dragging = true;
                SetCapture(hwnd);
            }
            return 0;
        }
        WM_LBUTTONUP => {
            if !RENDERER_PTR.is_null() {
                let r = &mut *RENDERER_PTR;
                ReleaseCapture();
                let ux = (lparam & 0xFFFF) as i16 as i32;
                let uy = ((lparam >> 16) & 0xFFFF) as i16 as i32;
                let dx = ux - r.drag_start_x;
                let dy = uy - r.drag_start_y;
                r.dragging = false;

                if let Some(shared) = SHARED_GLOBAL.get() {
                    // Swipe gestures over ALL Windows apps!
                    if dy > 24 {
                        r.local_expanded_override = Some(true);
                        queue_overlay_action(shared, "expand");
                    } else if dy < -24 {
                        r.local_expanded_override = Some(false);
                        queue_overlay_action(shared, "collapse");
                    } else if dx > 38 {
                        send_media_vk(VK_MEDIA_NEXT_TRACK);
                        queue_overlay_action(shared, "next");
                    } else if dx < -38 {
                        send_media_vk(VK_MEDIA_PREV_TRACK);
                        queue_overlay_action(shared, "prev");
                    } else {
                        let px = ux as f64;
                        let py = uy as f64;
                        if pt_in_rect(px, py, r.bubble_rect) {
                            queue_overlay_action(shared, "swap_bubble");
                        } else if r.has_media_controls && pt_in_rect(px, py, r.btn_prev_rect) {
                            send_media_vk(VK_MEDIA_PREV_TRACK);
                            queue_overlay_action(shared, "prev");
                        } else if r.has_media_controls && pt_in_rect(px, py, r.btn_play_rect) {
                            send_media_vk(VK_MEDIA_PLAY_PAUSE);
                            queue_overlay_action(shared, "play_pause");
                        } else if r.has_media_controls && pt_in_rect(px, py, r.btn_next_rect) {
                            send_media_vk(VK_MEDIA_NEXT_TRACK);
                            queue_overlay_action(shared, "next");
                        } else if r.has_media_controls && pt_in_rect(px, py, r.seek_rect) {
                            let pct = (((px - r.seek_rect.0) / r.seek_rect.2).clamp(0.0, 1.0) * 100.0)
                                .round() as i32;
                            queue_overlay_action(shared, &format!("seek_pct:{}", pct));
                        } else if pt_in_rect(px, py, r.cap_rect) {
                            let next_exp = !r.local_expanded_override.unwrap_or(false);
                            r.local_expanded_override = Some(next_exp);
                            queue_overlay_action(
                                shared,
                                if next_exp { "expand" } else { "collapse" },
                            );
                        }
                    }
                }
            }
            return 0;
        }
        WM_RBUTTONUP => {
            if !RENDERER_PTR.is_null() {
                let r = &mut *RENDERER_PTR;
                r.local_expanded_override = Some(false);
                if let Some(shared) = SHARED_GLOBAL.get() {
                    queue_overlay_action(shared, "collapse");
                }
            }
            return 0;
        }
        WM_TIMER | WM_APP_SYNC => {
            if !RENDERER_PTR.is_null() {
                let r = &mut *RENDERER_PTR;
                r.tick_and_render();
            }
            return 0;
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            return 0;
        }
        _ => {}
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

impl OverlayRenderer {
    unsafe fn tick_and_render(&mut self) {
        let Some(shared) = SHARED_GLOBAL.get() else {
            return;
        };
        let snap: IslandOverlayState = match shared.lock() {
            Ok(g) => g.clone(),
            Err(_) => return,
        };

        // Hide native Win32 overlay while Luma OS main window itself is focused (React renders crisp DOM Island inside it)
        // OR during screenshot 1-frame hide OR in exclusive D3D fullscreen games.
        // Whenever user switches to ANY other Windows app (Chrome, Telegram, Discord, VS Code, Explorer, Desktop),
        // the native Rust Win32 Dynamic Island 2.0 renders seamlessly & interactively on top of everything!
        let should_show = snap.visible
            && !snap.temp_hidden
            && !is_luma_os_foreground()
            && !is_external_d3d_game_fullscreen();

        if !should_show {
            if self.shown {
                ShowWindow(self.hwnd, SW_HIDE);
                self.shown = false;
                OVERLAY_VISIBLE_NOW.store(false, Ordering::Relaxed);
            }
            self.local_expanded_override = None;
            return;
        }

        if !self.shown {
            ShowWindow(self.hwnd, SW_SHOWNOACTIVATE);
            self.shown = true;
            OVERLAY_VISIBLE_NOW.store(true, Ordering::Relaxed);
        }

        let now = Instant::now();
        let dt = now.duration_since(self.last_frame).as_secs_f64().clamp(0.001, 0.04);
        self.last_frame = now;

        if snap.is_playing {
            self.wave_phase += dt * 4.4;
        } else {
            self.wave_phase += dt * 0.9;
        }

        let expanded = self.local_expanded_override.unwrap_or(snap.expanded);
        let is_music = snap.primary_kind == "music";

        // Compute target dimensions cleanly for both Compact and Expanded over external Windows apps
        let (target_w, target_h, target_r) = if expanded {
            let h: f64 = if is_music {
                let mut mh: f64 = 184.0;
                if snap.track_banner_enabled {
                    mh += 26.0;
                }
                if snap.lyrics_enabled && !snap.lyric_line.is_empty() {
                    mh += 34.0;
                }
                mh
            } else {
                138.0
            };
            (436.0_f64.min(CANVAS_W as f64 - 24.0), h.min(CANVAS_H as f64 - 20.0), 30.0)
        } else {
            let cw = snap.capsule_w.clamp(138.0, 340.0);
            let ch = snap.capsule_h.clamp(32.0, 48.0);
            let cr = snap.capsule_radius.clamp(0.0, ch * 0.5);
            (cw, ch, cr)
        };

        self.sp_w.target = target_w;
        self.sp_h.target = target_h;
        self.sp_r.target = target_r;
        self.sp_x.target = snap.capsule_x.clamp(-40.0, 40.0);
        self.sp_y.target = snap.capsule_y.clamp(6.0, 26.0);
        self.sp_bx.target = target_w * 0.5 + 28.0;
        self.sp_bsz.target = snap.bubble_size.clamp(30.0, 42.0);

        // Smooth 4x sub-stepped spring physics ("Как Фрукт" feel)
        let (stiff, damp) = (320.0, 22.5);
        self.sp_w.step(dt, stiff, damp);
        self.sp_h.step(dt, stiff, damp);
        self.sp_r.step(dt, stiff, damp);
        self.sp_x.step(dt, stiff, damp);
        self.sp_y.step(dt, stiff, damp);
        self.sp_bx.step(dt, stiff, damp);
        self.sp_bsz.step(dt, stiff, damp);

        let w = CANVAS_W as usize;
        let h = CANVAS_H as usize;
        let buf = std::slice::from_raw_parts_mut(self.bits, w * h * 4);
        buf.fill(0);

        let cap_w = self.sp_w.value.clamp(70.0, (CANVAS_W - 12) as f64);
        let cap_h = self.sp_h.value.clamp(24.0, (CANVAS_H - 12) as f64);
        let cap_r = self.sp_r.value.clamp(0.0, cap_h * 0.5);
        let cap_x = ((CANVAS_W as f64 - cap_w) * 0.5 + self.sp_x.value).clamp(4.0, CANVAS_W as f64 - cap_w - 4.0);
        let cap_y = self.sp_y.value.clamp(4.0, CANVAS_H as f64 - cap_h - 4.0);

        self.cap_rect = (cap_x, cap_y, cap_w, cap_h);

        let (acc_r, acc_g, acc_b) = if snap.urgent_red {
            (239, 68, 68)
        } else {
            parse_hex_rgb(&snap.dominant_hex)
        };
        let is_glass = snap.material == "liquid_glass";

        // 1. Soft drop shadow beneath capsule
        draw_rounded_sdf(
            buf, w, h,
            cap_x - 2.0, cap_y + 4.0, cap_w + 4.0, cap_h + 2.0, cap_r + 2.0,
            0, 0, 0, 0.42,
        );

        // 2. Capsule chassis: Classic Pitch Black (#0A0A0C) or Liquid Glass with cursor sheen
        if is_glass {
            draw_rounded_sdf(buf, w, h, cap_x, cap_y, cap_w, cap_h, cap_r, 18, 24, 38, 0.80);
            // Cursor-following specular highlight inside Liquid Glass!
            if self.hovered {
                draw_radial_glow(
                    buf, w, h,
                    self.mouse_x as f64, self.mouse_y as f64, 95.0,
                    cap_x, cap_y, cap_w, cap_h, cap_r,
                    acc_r, acc_g, acc_b, 0.24,
                );
            }
            // Top inner glass specular edge
            draw_rounded_border_sdf(buf, w, h, cap_x, cap_y, cap_w, cap_h, cap_r, 1.3, 255, 255, 255, 0.34);
        } else {
            draw_rounded_sdf(buf, w, h, cap_x, cap_y, cap_w, cap_h, cap_r, 10, 10, 14, 0.96);
            // Ambient accent glow inside expanded music card
            if expanded && is_music {
                draw_radial_glow(
                    buf, w, h,
                    cap_x + cap_w * 0.25, cap_y + 38.0, 150.0,
                    cap_x, cap_y, cap_w, cap_h, cap_r,
                    acc_r, acc_g, acc_b, 0.22,
                );
            }
            draw_rounded_border_sdf(buf, w, h, cap_x, cap_y, cap_w, cap_h, cap_r, 1.2, acc_r, acc_g, acc_b, 0.58);
        }

        // 3. Dual-activity Second Bubble satellite (when compact & active)
        if snap.bubble_active && !expanded {
            let bsz = self.sp_bsz.value;
            let bx = cap_x + cap_w + 10.0;
            let by = cap_y + (cap_h - bsz) * 0.5;
            if bx + bsz < CANVAS_W as f64 - 4.0 {
                self.bubble_rect = (bx, by, bsz, bsz);
                // Metaball liquid bridge hint
                draw_rounded_sdf(buf, w, h, cap_x + cap_w - 4.0, by + bsz * 0.32, 18.0, bsz * 0.36, 4.0, 10, 10, 14, 0.72);
                draw_rounded_sdf(buf, w, h, bx, by, bsz, bsz, bsz * 0.5, 10, 10, 14, 0.95);
                draw_rounded_border_sdf(buf, w, h, bx, by, bsz, bsz, bsz * 0.5, 1.1, acc_r, acc_g, acc_b, 0.65);
                let icon = match snap.secondary_kind.as_str() {
                    "timer" | "stopwatch" => "⏱",
                    "music" => "♫",
                    "download" => "↓",
                    _ => "●",
                };
                self.draw_text(buf, w, h, self.font_bold, icon, bx as i32, by as i32, bsz as i32, bsz as i32, DT_CENTER, acc_r, acc_g, acc_b, 0.98);
            } else {
                self.bubble_rect = (0.0, 0.0, 0.0, 0.0);
            }
        } else {
            self.bubble_rect = (0.0, 0.0, 0.0, 0.0);
        }

        // 4. Render Card Content (Compact vs Expanded)
        self.has_media_controls = false;
        if expanded && cap_h > 105.0 {
            self.render_expanded_content(buf, w, h, cap_x, cap_y, cap_w, cap_h, &snap, acc_r, acc_g, acc_b);
        } else {
            self.render_compact_content(buf, w, h, cap_x, cap_y, cap_w, cap_h, &snap, acc_r, acc_g, acc_b);
        }

        // 5. Commit premultiplied BGRA surface atomically via UpdateLayeredWindow (ZERO flicker!)
        let screen_w = GetSystemMetrics(SM_CXSCREEN).max(1280);
        let win_x = (screen_w - CANVAS_W) / 2;
        let pt_dst = POINT { x: win_x, y: 0 };
        let sz = SIZE { cx: CANVAS_W, cy: CANVAS_H };
        let pt_src = POINT { x: 0, y: 0 };
        let bf = BLENDFUNCTION {
            BlendOp: AC_SRC_OVER,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: AC_SRC_ALPHA,
        };
        let screen_dc = GetDC(null_mut());
        if !screen_dc.is_null() {
            UpdateLayeredWindow(
                self.hwnd,
                screen_dc,
                &pt_dst,
                &sz,
                self.mem_dc,
                &pt_src,
                0,
                &bf,
                ULW_ALPHA,
            );
            ReleaseDC(null_mut(), screen_dc);
        }
    }

    unsafe fn render_compact_content(
        &mut self,
        buf: &mut [u8],
        w: usize,
        h: usize,
        x: f64,
        y: f64,
        cw: f64,
        ch: f64,
        snap: &IslandOverlayState,
        acc_r: u8,
        acc_g: u8,
        acc_b: u8,
    ) {
        // Left album / activity emblem pill
        let badge_sz = (ch - 10.0).clamp(18.0, 26.0);
        let bx = x + 7.0;
        let by = y + (ch - badge_sz) * 0.5;
        draw_rounded_sdf(buf, w, h, bx, by, badge_sz, badge_sz, 7.0, acc_r, acc_g, acc_b, 0.92);
        let glyph = match snap.primary_kind.as_str() {
            "music" => "♪",
            "timer" | "stopwatch" => "⏱",
            "call" => "☎",
            "notification" => "✉",
            "download" => "↓",
            _ => "◈",
        };
        self.draw_text(
            buf, w, h, self.font_bold, glyph,
            bx as i32, by as i32, badge_sz as i32, badge_sz as i32,
            DT_CENTER, 255, 255, 255, 0.98,
        );

        // Right live mini animated audio wave (when music playing!)
        let right_reserve = if snap.primary_kind == "music" { 42.0 } else { 14.0 };
        if snap.primary_kind == "music" {
            let wx0 = x + cw - 36.0;
            let wy_mid = y + ch * 0.5;
            if snap.music_style == "flow_wave" || snap.wave_seekbar_enabled {
                // Smooth moving sine wave inside compact capsule!
                draw_animated_wave(
                    buf, w, h,
                    wx0, wy_mid, 28.0,
                    if snap.is_playing { 6.0 } else { 1.8 },
                    1.0, self.wave_phase,
                    acc_r, acc_g, acc_b, acc_r, acc_g, acc_b,
                );
            } else {
                // 4 animated EQ bars
                for bi in 0..4 {
                    let phase = self.wave_phase * 1.4 + (bi as f64) * 1.3;
                    let bh = if snap.is_playing {
                        5.0 + (phase.sin() * 0.5 + 0.5) * 11.0
                    } else {
                        4.0
                    };
                    draw_rounded_sdf(
                        buf, w, h,
                        wx0 + (bi as f64) * 6.5, wy_mid - bh * 0.5,
                        3.5, bh, 1.75,
                        acc_r, acc_g, acc_b, 0.96,
                    );
                }
            }
        }

        // Center text (Track title / Timer / Clock)
        let tx = (bx + badge_sz + 8.0) as i32;
        let tw = (cw - (badge_sz + 15.0 + right_reserve)).max(40.0) as i32;
        let label = if !snap.timer_text.is_empty() && (snap.primary_kind == "timer" || snap.primary_kind == "stopwatch") {
            snap.timer_text.clone()
        } else if !snap.title.is_empty() {
            if snap.track_banner_enabled && snap.primary_kind == "music" && !snap.subtitle.is_empty() && tw > 145 {
                format!("{} — {}", snap.title, snap.subtitle)
            } else {
                snap.title.clone()
            }
        } else {
            "Luma OS".to_string()
        };
        self.draw_text(
            buf, w, h, self.font_bold, &label,
            tx, y as i32, tw, ch as i32,
            DT_LEFT, 248, 250, 252, 0.98,
        );
    }

    unsafe fn render_expanded_content(
        &mut self,
        buf: &mut [u8],
        w: usize,
        h: usize,
        x: f64,
        y: f64,
        cw: f64,
        ch: f64,
        snap: &IslandOverlayState,
        acc_r: u8,
        acc_g: u8,
        acc_b: u8,
    ) {
        let pad = 16.0;
        let mut cy = y + 12.0;

        // A. Active Track Banner strip (when enabled!)
        if snap.track_banner_enabled && snap.primary_kind == "music" {
            let banner_h = 22.0;
            draw_rounded_sdf(
                buf, w, h,
                x + pad, cy, cw - pad * 2.0, banner_h, 11.0,
                acc_r, acc_g, acc_b, 0.18,
            );
            draw_rounded_border_sdf(
                buf, w, h,
                x + pad, cy, cw - pad * 2.0, banner_h, 11.0, 0.9,
                acc_r, acc_g, acc_b, 0.45,
            );
            // Pulsing live dot
            draw_rounded_sdf(buf, w, h, x + pad + 8.0, cy + 7.5, 7.0, 7.0, 3.5, acc_r, acc_g, acc_b, 0.98);
            let src_lbl = if snap.source_app.is_empty() { "Windows Media" } else { &snap.source_app };
            let banner_txt = format!(
                "{}  ·  {}  ·  {}",
                if snap.is_playing { "СЕЙЧАС ИГРАЕТ" } else { "НА ПАУЗЕ" },
                snap.title,
                src_lbl
            );
            self.draw_text(
                buf, w, h, self.font_banner, &banner_txt,
                (x + pad + 20.0) as i32, cy as i32, (cw - pad * 2.0 - 28.0) as i32, banner_h as i32,
                DT_LEFT, 235, 246, 255, 0.95,
            );
            cy += banner_h + 8.0;
        }

        // B. Header row: Cover Art badge + Track Title + Artist
        let art_sz = 46.0;
        let art_r = if snap.music_style == "waves" { art_sz * 0.5 } else { 12.0 };
        draw_rounded_sdf(buf, w, h, x + pad, cy, art_sz, art_sz, art_r, acc_r, acc_g, acc_b, 0.88);
        if snap.music_style == "waves" {
            // Vinyl inner groove + center hole
            draw_rounded_border_sdf(buf, w, h, x + pad + 6.0, cy + 6.0, art_sz - 12.0, art_sz - 12.0, (art_sz - 12.0) * 0.5, 1.0, 255, 255, 255, 0.28);
            draw_rounded_sdf(buf, w, h, x + pad + art_sz * 0.5 - 5.0, cy + art_sz * 0.5 - 5.0, 10.0, 10.0, 5.0, 12, 12, 16, 0.95);
        } else {
            let icon = if snap.primary_kind == "music" { "♫" } else { "◈" };
            self.draw_text(
                buf, w, h, self.font_bold, icon,
                (x + pad) as i32, cy as i32, art_sz as i32, art_sz as i32,
                DT_CENTER, 255, 255, 255, 0.98,
            );
        }

        let tx = (x + pad + art_sz + 12.0) as i32;
        let tw = (cw - pad * 2.0 - art_sz - 16.0).max(80.0) as i32;
        self.draw_text(buf, w, h, self.font_bold, &snap.title, tx, cy as i32 + 2, tw, 22, DT_LEFT, 255, 255, 255, 0.98);
        self.draw_text(buf, w, h, self.font_sub, &snap.subtitle, tx, cy as i32 + 24, tw, 18, DT_LEFT, 185, 198, 218, 0.88);
        cy += art_sz + 10.0;

        // C. Word-by-Word Karaoke Lyrics spotlight!
        if snap.lyrics_enabled && snap.primary_kind == "music" && !snap.lyric_line.is_empty() {
            let lyr_h = 30.0;
            draw_rounded_sdf(buf, w, h, x + pad, cy, cw - pad * 2.0, lyr_h, 10.0, 255, 255, 255, 0.06);
            if snap.lyrics_word_highlight && !snap.lyric_words.is_empty() {
                self.render_karaoke_words(
                    buf, w, h,
                    x + pad + 10.0, cy, cw - pad * 2.0 - 20.0, lyr_h,
                    &snap.lyric_words, snap.active_word_idx,
                    acc_r, acc_g, acc_b,
                );
            } else {
                self.draw_text(
                    buf, w, h, self.font_karaoke, &snap.lyric_line,
                    (x + pad + 10.0) as i32, cy as i32, (cw - pad * 2.0 - 20.0) as i32, lyr_h as i32,
                    DT_CENTER, 255, 255, 255, 0.96,
                );
            }
            cy += lyr_h + 8.0;
        }

        // D. Interactive Moving Animated Audio Wave Timeline (60 FPS!)
        if snap.primary_kind == "music" {
            self.has_media_controls = true;
            let bar_x = x + pad;
            let bar_w = cw - pad * 2.0;
            let bar_h = 22.0;
            self.seek_rect = (bar_x, cy, bar_w, bar_h);

            let progress = if snap.duration_sec > 0.5 {
                (snap.position_sec / snap.duration_sec).clamp(0.0, 1.0)
            } else {
                (snap.progress_pct as f64 / 100.0).clamp(0.0, 1.0)
            };

            if snap.wave_seekbar_enabled || snap.music_style == "flow_wave" {
                draw_animated_wave(
                    buf, w, h,
                    bar_x, cy + bar_h * 0.5, bar_w,
                    if snap.is_playing { 6.2 } else { 2.0 },
                    progress, self.wave_phase,
                    acc_r, acc_g, acc_b, 90, 100, 120,
                );
            } else {
                draw_rounded_sdf(buf, w, h, bar_x, cy + 9.0, bar_w, 4.0, 2.0, 255, 255, 255, 0.16);
                draw_rounded_sdf(buf, w, h, bar_x, cy + 9.0, (bar_w * progress).max(4.0), 4.0, 2.0, acc_r, acc_g, acc_b, 0.98);
            }
            // Playhead glowing orb
            let px = bar_x + bar_w * progress;
            draw_rounded_sdf(buf, w, h, px - 5.0, cy + bar_h * 0.5 - 5.0, 10.0, 10.0, 5.0, 255, 255, 255, 0.98);
            cy += bar_h + 8.0;

            // E. Interactive Media Control Buttons (⏮  ⏯  ⏭)
            let btn_y = (y + ch - 44.0).max(cy);
            let mid_x = x + cw * 0.5;
            self.btn_prev_rect = (mid_x - 86.0, btn_y, 44.0, 32.0);
            self.btn_play_rect = (mid_x - 24.0, btn_y - 2.0, 48.0, 36.0);
            self.btn_next_rect = (mid_x + 42.0, btn_y, 44.0, 32.0);

            draw_rounded_sdf(buf, w, h, self.btn_prev_rect.0, self.btn_prev_rect.1, 44.0, 32.0, 14.0, 255, 255, 255, 0.10);
            draw_rounded_sdf(buf, w, h, self.btn_play_rect.0, self.btn_play_rect.1, 48.0, 36.0, 18.0, acc_r, acc_g, acc_b, 0.94);
            draw_rounded_sdf(buf, w, h, self.btn_next_rect.0, self.btn_next_rect.1, 44.0, 32.0, 14.0, 255, 255, 255, 0.10);

            self.draw_text(buf, w, h, self.font_bold, "⏮", self.btn_prev_rect.0 as i32, self.btn_prev_rect.1 as i32, 44, 32, DT_CENTER, 240, 245, 255, 0.95);
            self.draw_text(buf, w, h, self.font_bold, if snap.is_playing { "⏸" } else { "▶" }, self.btn_play_rect.0 as i32, self.btn_play_rect.1 as i32, 48, 36, DT_CENTER, 255, 255, 255, 0.98);
            self.draw_text(buf, w, h, self.font_bold, "⏭", self.btn_next_rect.0 as i32, self.btn_next_rect.1 as i32, 44, 32, DT_CENTER, 240, 245, 255, 0.95);
        } else {
            // Non-music expanded summary (Timer / Network / Battery)
            let info = format!(
                "↓ {:.1} МБ/с  ·  ↑ {:.1} МБ/с  ·  Батарея {}%  ·  ПКМ — свернуть",
                snap.net_down_mbps, snap.net_up_mbps, snap.battery_percent
            );
            self.draw_text(
                buf, w, h, self.font_sub, &info,
                (x + pad) as i32, (y + ch - 30.0) as i32, (cw - pad * 2.0) as i32, 22,
                DT_CENTER, 190, 204, 222, 0.90,
            );
        }
    }

    /// Renders a lyric line word-by-word, spotlighting the exact currently sung word with a glowing pill!
    unsafe fn render_karaoke_words(
        &mut self,
        buf: &mut [u8],
        w: usize,
        h: usize,
        x: f64,
        y: f64,
        max_w: f64,
        row_h: f64,
        words: &[String],
        active_idx: i32,
        acc_r: u8,
        acc_g: u8,
        acc_b: u8,
    ) {
        let old_font = SelectObject(self.text_dc, self.font_karaoke);
        let mut widths: Vec<f64> = Vec::with_capacity(words.len());
        let space_w = 5.5;
        let mut total_w = 0.0;
        for (i, word) in words.iter().enumerate() {
            let u16s: Vec<u16> = word.encode_utf16().collect();
            let mut sz = SIZE { cx: 0, cy: 0 };
            if !u16s.is_empty() {
                GetTextExtentPoint32W(self.text_dc, u16s.as_ptr(), u16s.len() as i32, &mut sz);
            }
            let ww = (sz.cx as f64).max(10.0);
            widths.push(ww);
            total_w += ww + if i > 0 { space_w } else { 0.0 };
        }
        SelectObject(self.text_dc, old_font);

        let mut cursor_x = if total_w < max_w {
            x + (max_w - total_w) * 0.5
        } else {
            x
        };

        for (i, word) in words.iter().enumerate() {
            let ww = widths[i];
            if cursor_x + ww > x + max_w + 8.0 {
                break;
            }
            let idx_i = i as i32;
            if idx_i == active_idx {
                // Active sung word: glowing accent karaoke pill + crisp bright text!
                draw_rounded_sdf(
                    buf, w, h,
                    cursor_x - 4.0, y + 4.0, ww + 8.0, row_h - 8.0, 6.0,
                    acc_r, acc_g, acc_b, 0.36,
                );
                self.draw_text(
                    buf, w, h, self.font_karaoke, word,
                    cursor_x as i32, y as i32, (ww + 4.0) as i32, row_h as i32,
                    DT_LEFT, 255, 255, 255, 1.0,
                );
            } else if active_idx >= 0 && idx_i < active_idx {
                // Already sung word
                self.draw_text(
                    buf, w, h, self.font_karaoke, word,
                    cursor_x as i32, y as i32, (ww + 4.0) as i32, row_h as i32,
                    DT_LEFT, 226, 232, 240, 0.86,
                );
            } else {
                // Upcoming word
                self.draw_text(
                    buf, w, h, self.font_karaoke, word,
                    cursor_x as i32, y as i32, (ww + 4.0) as i32, row_h as i32,
                    DT_LEFT, 160, 174, 196, 0.56,
                );
            }
            cursor_x += ww + space_w;
        }
    }

    /// Renders antialiased UTF-16 text into the premultiplied BGRA surface using the cached text DIB.
    unsafe fn draw_text(
        &mut self,
        dst: &mut [u8],
        w: usize,
        h: usize,
        font: HFONT,
        text: &str,
        rx: i32,
        ry: i32,
        rw: i32,
        rh: i32,
        align: UINT,
        r: u8,
        g: u8,
        b: u8,
        alpha: f64,
    ) {
        if text.is_empty() || rw <= 4 || rh <= 4 {
            return;
        }
        let cw = rw.min(TEXT_BUF_W);
        let ch = rh.min(TEXT_BUF_H);
        let mask_slice = std::slice::from_raw_parts_mut(self.text_bits, (TEXT_BUF_W * TEXT_BUF_H * 4) as usize);
        // Zero only the rows we'll render into
        let used_bytes = (ch * TEXT_BUF_W * 4) as usize;
        mask_slice[..used_bytes].fill(0);

        let old_font = SelectObject(self.text_dc, font);
        SetBkMode(self.text_dc, TRANSPARENT_BK);
        SetTextColor(self.text_dc, 0x00FF_FFFF);

        let u16s: Vec<u16> = text.encode_utf16().collect();
        let mut rc = RECT { left: 0, top: 0, right: cw, bottom: ch };
        DrawTextW(
            self.text_dc,
            u16s.as_ptr(),
            u16s.len() as i32,
            &mut rc,
            align | DT_VCENTER | DT_SINGLELINE | DT_END_ELLIPSIS | DT_NOPREFIX,
        );
        SelectObject(self.text_dc, old_font);

        for ty in 0..ch {
            let dy = ry + ty;
            if dy < 0 || dy >= h as i32 {
                continue;
            }
            let src_row = (ty * TEXT_BUF_W) as usize * 4;
            for tx in 0..cw {
                let dx = rx + tx;
                if dx < 0 || dx >= w as i32 {
                    continue;
                }
                let mi = src_row + (tx as usize) * 4;
                let lum = mask_slice[mi].max(mask_slice[mi + 1]).max(mask_slice[mi + 2]);
                if lum > 4 {
                    let cov = (lum as f64 / 255.0) * alpha;
                    blend_premul_pixel(dst, w, h, dx as usize, dy as usize, r, g, b, cov);
                }
            }
        }
    }
}

#[inline]
fn blend_premul_pixel(
    buf: &mut [u8],
    w: usize,
    h: usize,
    x: usize,
    y: usize,
    r: u8,
    g: u8,
    b: u8,
    alpha: f64,
) {
    if x >= w || y >= h || alpha <= 0.002 {
        return;
    }
    let a = alpha.clamp(0.0, 1.0);
    let idx = (y * w + x) * 4;
    let dst_b = buf[idx] as f64;
    let dst_g = buf[idx + 1] as f64;
    let dst_r = buf[idx + 2] as f64;
    let dst_a = buf[idx + 3] as f64 / 255.0;

    let inv = 1.0 - a;
    let out_a = a + dst_a * inv;
    buf[idx] = (b as f64 * a + dst_b * inv).clamp(0.0, 255.0) as u8;
    buf[idx + 1] = (g as f64 * a + dst_g * inv).clamp(0.0, 255.0) as u8;
    buf[idx + 2] = (r as f64 * a + dst_r * inv).clamp(0.0, 255.0) as u8;
    buf[idx + 3] = (out_a * 255.0).clamp(0.0, 255.0) as u8;
}

fn rounded_sdf(px: f64, py: f64, x: f64, y: f64, rw: f64, rh: f64, radius: f64) -> f64 {
    let rad = radius.min(rw * 0.5).min(rh * 0.5).max(0.0);
    let cx = x + rw * 0.5;
    let cy = y + rh * 0.5;
    let hx = (rw * 0.5 - rad).max(0.0);
    let hy = (rh * 0.5 - rad).max(0.0);
    let dx = ((px - cx).abs() - hx).max(0.0);
    let dy = ((py - cy).abs() - hy).max(0.0);
    dx.hypot(dy) - rad
}

fn draw_rounded_sdf(
    buf: &mut [u8],
    w: usize,
    h: usize,
    x: f64,
    y: f64,
    rw: f64,
    rh: f64,
    radius: f64,
    r: u8,
    g: u8,
    b: u8,
    alpha: f64,
) {
    let x0 = (x.floor() as i32 - 1).max(0) as usize;
    let y0 = (y.floor() as i32 - 1).max(0) as usize;
    let x1 = ((x + rw).ceil() as i32 + 1).min(w as i32 - 1) as usize;
    let y1 = ((y + rh).ceil() as i32 + 1).min(h as i32 - 1) as usize;
    for py in y0..=y1 {
        for px in x0..=x1 {
            let d = rounded_sdf(px as f64 + 0.5, py as f64 + 0.5, x, y, rw, rh, radius);
            if d < 0.75 {
                let cov = if d > -0.75 { (0.75 - d) / 1.5 } else { 1.0 };
                blend_premul_pixel(buf, w, h, px, py, r, g, b, alpha * cov);
            }
        }
    }
}

fn draw_rounded_border_sdf(
    buf: &mut [u8],
    w: usize,
    h: usize,
    x: f64,
    y: f64,
    rw: f64,
    rh: f64,
    radius: f64,
    stroke: f64,
    r: u8,
    g: u8,
    b: u8,
    alpha: f64,
) {
    let x0 = (x.floor() as i32 - 2).max(0) as usize;
    let y0 = (y.floor() as i32 - 2).max(0) as usize;
    let x1 = ((x + rw).ceil() as i32 + 2).min(w as i32 - 1) as usize;
    let y1 = ((y + rh).ceil() as i32 + 2).min(h as i32 - 1) as usize;
    let half = stroke * 0.5;
    for py in y0..=y1 {
        for px in x0..=x1 {
            let d = rounded_sdf(px as f64 + 0.5, py as f64 + 0.5, x, y, rw, rh, radius).abs() - half;
            if d < 0.75 {
                let cov = if d > -0.75 { (0.75 - d) / 1.5 } else { 1.0 };
                blend_premul_pixel(buf, w, h, px, py, r, g, b, alpha * cov);
            }
        }
    }
}

fn draw_radial_glow(
    buf: &mut [u8],
    w: usize,
    h: usize,
    gx: f64,
    gy: f64,
    rad: f64,
    cx: f64,
    cy: f64,
    cw: f64,
    ch: f64,
    cr: f64,
    r: u8,
    g: u8,
    b: u8,
    max_alpha: f64,
) {
    let x0 = (cx.floor() as i32).max(0) as usize;
    let y0 = (cy.floor() as i32).max(0) as usize;
    let x1 = ((cx + cw).ceil() as i32).min(w as i32 - 1) as usize;
    let y1 = ((cy + ch).ceil() as i32).min(h as i32 - 1) as usize;
    for py in y0..=y1 {
        for px in x0..=x1 {
            let dist = ((px as f64 - gx).hypot(py as f64 - gy)) / rad;
            if dist < 1.0 {
                let d_cap = rounded_sdf(px as f64 + 0.5, py as f64 + 0.5, cx, cy, cw, ch, cr);
                if d_cap <= 0.0 {
                    let falloff = (1.0 - dist) * (1.0 - dist);
                    blend_premul_pixel(buf, w, h, px, py, r, g, b, max_alpha * falloff);
                }
            }
        }
    }
}

/// Renders a 60 FPS moving multi-harmonic animated audio wave seekbar with anti-aliased thickness!
fn draw_animated_wave(
    buf: &mut [u8],
    w: usize,
    h: usize,
    x0: f64,
    y_mid: f64,
    wave_w: f64,
    amp: f64,
    progress: f64,
    phase: f64,
    ar: u8,
    ag: u8,
    ab: u8,
    ir: u8,
    ig: u8,
    ib: u8,
) {
    let split_x = x0 + wave_w * progress.clamp(0.0, 1.0);
    let steps = (wave_w as i32).max(16);
    for i in 0..=steps {
        let t = i as f64 / steps as f64;
        let px = x0 + t * wave_w;
        let active = px <= split_x;
        let local_amp = if active { amp } else { amp * 0.35 };
        // Smooth edge taper
        let env = (t * std::f64::consts::PI).sin().powf(0.45);
        let y_off = ((t * 22.0 - phase).sin() * 0.65 + (t * 37.0 - phase * 1.45).sin() * 0.35)
            * local_amp
            * env;
        let py = y_mid + y_off;
        let (cr, cg, cb, al) = if active {
            (ar, ag, ab, 0.96)
        } else {
            (ir, ig, ib, 0.42)
        };
        let ix = px.round() as i32;
        let iy = py.round() as i32;
        for dy in -1..=1 {
            let yy = iy + dy;
            if ix >= 0 && ix < w as i32 && yy >= 0 && yy < h as i32 {
                let weight = if dy == 0 { 1.0 } else { 0.45 };
                blend_premul_pixel(buf, w, h, ix as usize, yy as usize, cr, cg, cb, al * weight);
            }
        }
    }
}
