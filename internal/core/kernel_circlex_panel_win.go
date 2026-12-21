//go:build windows

package core

import (
	"bytes"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"github.com/jchv/go-webview2"
)

// ==================== LUMA OS BETA H26.12.8: CIRCLEX NATIVE WEBVIEW2 RESULTS PANEL ====================
// Real integrated Chromium WebView2 browser panel for CircleX Search on Windows:
//  - Renders https://lens.google.com/search?... and ANY website at its TRUE HTTPS origin
//    (ZERO CORS breakage, ZERO X-Frame-Options blocking, ZERO blank white pages!)
//  - Shares %APPDATA%\LumaOS\WebView2 cookie profile so Google Lens language & session persist
//  - Supports dock / fullscreen / minimize / back / forward / reload / close seamlessly

var (
	procCxSetForeground = user32WinDLL.NewProc("SetForegroundWindow")

	cxPanelMu      sync.Mutex
	cxPanelWV      webview2.WebView
	cxPanelHwnd    uintptr
	cxPanelOpen    atomic.Bool
	cxPanelURL     string
	cxPanelMode    = "docked" // docked | fullscreen | minimized
)

func isCircleXNativePanelVisible() bool {
	return cxPanelOpen.Load()
}

// notifyRustIslandTempHide tells the Rust LumaCore-RS 4.0 gateway to hide/restore the native
// Win32 Dynamic Island overlay for 1 clean frame during screen capture.
func notifyRustIslandTempHide(hidden bool) {
	gwPort := strings.TrimSpace(os.Getenv("LUMA_RUST_GATEWAY_PORT"))
	if gwPort == "" {
		gwPort = "49216"
	}
	tok := strings.TrimSpace(os.Getenv("LUMA_SESSION_TOKEN"))
	body := `{"hidden":false}`
	if hidden {
		body = `{"hidden":true}`
	}
	req, err := http.NewRequest(http.MethodPost, fmt.Sprintf("http://127.0.0.1:%s/api/kernel/rust/island-temp-hide", gwPort), bytes.NewBufferString(body))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if tok != "" {
		req.Header.Set("X-Luma-Token", tok)
	}
	client := &http.Client{Timeout: 450 * time.Millisecond}
	if resp, err := client.Do(req); err == nil && resp != nil {
		_ = resp.Body.Close()
	}
}

// captureBehindLumaWindow briefly hides Luma OS's own native window + Rust Dynamic Island so
// the user can freeze and circle ANY Windows app sitting behind Luma OS with 1 click!
func captureBehindLumaWindow() (string, int, int, error) {
	nativeWinMu.Lock()
	wv := nativeWebView
	nativeWinMu.Unlock()

	var lumaHwnd uintptr
	if wv != nil {
		doneHide := make(chan struct{})
		wv.Dispatch(func() {
			lumaHwnd = uintptr(wv.Window())
			if lumaHwnd != 0 {
				_, _, _ = procShowWindow.Call(lumaHwnd, swHide)
			}
			close(doneHide)
		})
		select {
		case <-doneHide:
		case <-time.After(300 * time.Millisecond):
		}
	}

	notifyRustIslandTempHide(true)
	time.Sleep(160 * time.Millisecond)

	b64, w, h, err := captureFullScreenJPEG(2560, 92)
	if err != nil || b64 == "" {
		b64, w, h, err = captureFullScreenPNG()
	}

	notifyRustIslandTempHide(false)

	if wv != nil && lumaHwnd != 0 {
		wv.Dispatch(func() {
			_, _, _ = procShowWindow.Call(lumaHwnd, swShow)
			forceBringLumaToFront(lumaHwnd, false)
		})
	}
	return b64, w, h, err
}

func positionCircleXNativePanel(hwnd uintptr, mode string, reqX, reqY, reqW, reqH int) {
	if hwnd == 0 {
		return
	}
	scrW, _, _ := procGetSystemMetrics.Call(smCXScreen)
	scrH, _, _ := procGetSystemMetrics.Call(smCYScreen)
	if scrW == 0 || scrH == 0 {
		scrW, scrH = 1920, 1080
	}

	const swpShowWindowLocal = 0x0040
	switch mode {
	case "fullscreen":
		_, _, _ = procSetWindowPos.Call(hwnd, hwndTopmost, 0, 0, scrW, scrH, swpShowWindowLocal|swpFrameChanged)
	default:
		w := reqW
		h := reqH
		x := reqX
		y := reqY
		if w < 360 || h < 260 {
			w = int(scrW) - 64
			if w > 1240 {
				w = 1240
			}
			h = int(scrH) * 56 / 100
			if h < 420 {
				h = 420
			}
			x = (int(scrW) - w) / 2
			y = int(scrH) - h - 24
		}
		_, _, _ = procSetWindowPos.Call(hwnd, hwndTopmost, uintptr(x), uintptr(y), uintptr(w), uintptr(h), swpShowWindowLocal|swpFrameChanged)
	}
	_, _, _ = procCxSetForeground.Call(hwnd)
}

func ensureCircleXNativePanel(initialURL string, mode string, reqX, reqY, reqW, reqH int) bool {
	cxPanelMu.Lock()
	existing := cxPanelWV
	hwnd := cxPanelHwnd
	cxPanelMu.Unlock()

	if existing != nil && hwnd != 0 {
		cxPanelMu.Lock()
		if initialURL != "" {
			cxPanelURL = initialURL
		}
		if mode != "" {
			cxPanelMode = mode
		}
		m := cxPanelMode
		cxPanelMu.Unlock()

		cxPanelOpen.Store(true)
		existing.Dispatch(func() {
			if initialURL != "" {
				existing.Navigate(initialURL)
			}
			_, _, _ = procShowWindow.Call(hwnd, swShow)
			positionCircleXNativePanel(hwnd, m, reqX, reqY, reqW, reqH)
		})
		return true
	}

	readyCh := make(chan bool, 1)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()

		cfgDir, err := os.UserConfigDir()
		if err != nil || cfgDir == "" {
			cfgDir = os.TempDir()
		}
		dataPath := filepath.Join(cfgDir, "LumaOS", "WebView2_Browser")
		_ = os.MkdirAll(dataPath, 0o700)

		w := webview2.NewWithOptions(webview2.WebViewOptions{
			Debug:     false,
			AutoFocus: true,
			DataPath:  dataPath,
			WindowOptions: webview2.WindowOptions{
				Title:  "CircleX Search · Google Lens",
				Width:  1120,
				Height: 620,
				IconId: 1,
				Center: true,
			},
		})
		if w == nil {
			readyCh <- false
			return
		}

		h := uintptr(w.Window())
		enableDarkTitlebar(h)
		hideWindowFromWindowsTaskbar(h)

		cxPanelMu.Lock()
		cxPanelWV = w
		cxPanelHwnd = h
		cxPanelURL = initialURL
		if mode != "" {
			cxPanelMode = mode
		} else {
			cxPanelMode = "docked"
		}
		m := cxPanelMode
		cxPanelMu.Unlock()
		cxPanelOpen.Store(true)

		positionCircleXNativePanel(h, m, reqX, reqY, reqW, reqH)
		if initialURL != "" {
			w.Navigate(initialURL)
		}
		readyCh <- true

		w.Run()

		cxPanelOpen.Store(false)
		cxPanelMu.Lock()
		cxPanelWV = nil
		cxPanelHwnd = 0
		cxPanelMu.Unlock()
		w.Destroy()
	}()

	select {
	case ok := <-readyCh:
		return ok
	case <-time.After(3500 * time.Millisecond):
		return false
	}
}

func handleCircleXNativePanelAction(action, targetURL string, x, y, w, h int) map[string]interface{} {
	act := strings.ToLower(strings.TrimSpace(action))
	if act == "" {
		act = "status"
	}

	switch act {
	case "status":
		cxPanelMu.Lock()
		u := cxPanelURL
		m := cxPanelMode
		cxPanelMu.Unlock()
		return map[string]interface{}{
			"ok":        true,
			"supported": true,
			"open":      cxPanelOpen.Load(),
			"url":       u,
			"mode":      m,
		}

	case "open", "navigate":
		cleanURL := strings.TrimSpace(targetURL)
		if cleanURL == "" {
			cleanURL = "https://lens.google.com/"
		}
		if !strings.HasPrefix(strings.ToLower(cleanURL), "http://") && !strings.HasPrefix(strings.ToLower(cleanURL), "https://") {
			cleanURL = "https://" + cleanURL
		}
		ok := ensureCircleXNativePanel(cleanURL, "docked", x, y, w, h)
		return map[string]interface{}{
			"ok":        ok,
			"supported": true,
			"open":      ok,
			"url":       cleanURL,
		}

	case "back", "forward", "reload":
		cxPanelMu.Lock()
		wv := cxPanelWV
		cxPanelMu.Unlock()
		if wv == nil {
			return map[string]interface{}{"ok": false, "supported": true, "open": false}
		}
		js := "window.location.reload();"
		if act == "back" {
			js = "window.history.back();"
		} else if act == "forward" {
			js = "window.history.forward();"
		}
		wv.Dispatch(func() { wv.Eval(js) })
		return map[string]interface{}{"ok": true, "supported": true, "open": cxPanelOpen.Load()}

	case "fullscreen", "dock":
		cxPanelMu.Lock()
		wv := cxPanelWV
		hwnd := cxPanelHwnd
		if act == "fullscreen" {
			cxPanelMode = "fullscreen"
		} else {
			cxPanelMode = "docked"
		}
		m := cxPanelMode
		cxPanelMu.Unlock()
		if wv != nil && hwnd != 0 {
			cxPanelOpen.Store(true)
			wv.Dispatch(func() {
				_, _, _ = procShowWindow.Call(hwnd, swShow)
				positionCircleXNativePanel(hwnd, m, x, y, w, h)
			})
		}
		return map[string]interface{}{"ok": true, "supported": true, "mode": m}

	case "minimize":
		cxPanelMu.Lock()
		wv := cxPanelWV
		hwnd := cxPanelHwnd
		cxPanelMode = "minimized"
		cxPanelMu.Unlock()
		cxPanelOpen.Store(false)
		if wv != nil && hwnd != 0 {
			wv.Dispatch(func() {
				_, _, _ = procShowWindow.Call(hwnd, swHide)
			})
		}
		return map[string]interface{}{"ok": true, "supported": true, "open": false, "mode": "minimized"}

	case "close":
		closeCircleXNativePanel()
		return map[string]interface{}{"ok": true, "supported": true, "open": false}

	default:
		return map[string]interface{}{"ok": false, "error": "unknown native panel action"}
	}
}

func closeCircleXNativePanel() {
	cxPanelMu.Lock()
	wv := cxPanelWV
	hwnd := cxPanelHwnd
	cxPanelMu.Unlock()
	cxPanelOpen.Store(false)
	if wv != nil && hwnd != 0 {
		wv.Dispatch(func() {
			_, _, _ = procShowWindow.Call(hwnd, swHide)
		})
	}
}

// resolveLumaHostExe returns the real user-launched LumaOS_*.exe path when supervised by Rust
// (so Autostart, UAC Restart, and OTA Self-Update never point to extracted temp subsystem binaries).
func resolveLumaHostExe() (string, error) {
	if host := strings.TrimSpace(os.Getenv("LUMA_HOST_EXE")); host != "" {
		if st, err := os.Stat(host); err == nil && !st.IsDir() {
			return host, nil
		}
	}
	return os.Executable()
}

// enableProcessDPIAwarenessWin enables Per-Monitor DPI Awareness v2 so GDI screenshots,
// monitor metrics, work areas, and WebView2 coordinates are 100% physical-pixel accurate.
func enableProcessDPIAwarenessWin() {
	procSetDpiCtx := user32WinDLL.NewProc("SetProcessDpiAwarenessContext")
	if procSetDpiCtx.Find() == nil {
		// DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (HANDLE)-4
		ctxVal := ^uintptr(3)
		if r, _, _ := procSetDpiCtx.Call(ctxVal); r != 0 {
			return
		}
	}
	procSetDpiAware := user32WinDLL.NewProc("SetProcessDPIAware")
	if procSetDpiAware.Find() == nil {
		_, _, _ = procSetDpiAware.Call()
	}
	_ = unsafe.Sizeof(uintptr(0))
	_ = syscall.Errno(0)
}
