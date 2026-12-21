//go:build windows

package core

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jchv/go-webview2"
)

// ==================== LUMA OS 2.1.0: LUMA BROWSER NATIVE CHROMIUM (WEBVIEW2) ====================
// Dedicated persistent Chromium WebView2 browser engine (%APPDATA%\LumaOS\WebView2_LumaBrowser)
// giving Luma Browser true HTTPS origin, full cookies/sessions, zero CORS/X-Frame-Options blocking,
// and optional Luma Shield cosmetic ad/tracker hiding!

var (
	lbNativeMu     sync.Mutex
	lbNativeWV     webview2.WebView
	lbNativeHwnd   uintptr
	lbNativeOpen   atomic.Bool
	lbNativeURL    string
	lbNativeMode   = "docked" // docked | fullscreen | minimized
	lbNativeShield atomic.Bool
)

const lumaBrowserShieldJS = `
(function(){
  if (window.__lumaShieldApplied) return;
  window.__lumaShieldApplied = true;
  try {
    var style = document.createElement('style');
    style.id = 'luma-shield-cosmetic';
    style.textContent = [
      'ins.adsbygoogle',
      'iframe[src*="doubleclick.net"]',
      'iframe[src*="googlesyndication.com"]',
      '[id^="google_ads_iframe"]',
      '.adsbygoogle',
      '[data-ad-slot]',
      '.ad-banner',
      '.yandex-rtb-block',
      '[id^="yandex_rtb_"]'
    ].join(',') + '{ display: none !important; visibility: hidden !important; height: 0 !important; }';
    (document.head || document.documentElement).appendChild(style);
  } catch(e) {}
})();
`

func isLumaBrowserNativeSupported() bool {
	return true
}

func isLumaBrowserNativeVisible() bool {
	return lbNativeOpen.Load()
}

func positionLumaBrowserWindow(hwnd uintptr, mode string, reqX, reqY, reqW, reqH int) {
	if hwnd == 0 {
		return
	}
	const lbSwpShowWindow = 0x0040
	scrW, _, _ := procGetSystemMetrics.Call(smCXScreen)
	scrH, _, _ := procGetSystemMetrics.Call(smCYScreen)
	if scrW == 0 || scrH == 0 {
		scrW, scrH = 1920, 1080
	}
	switch mode {
	case "fullscreen":
		_, _, _ = procSetWindowPos.Call(hwnd, hwndTopmost, 0, 0, scrW, scrH, lbSwpShowWindow|swpFrameChanged)
	default:
		w, h, x, y := reqW, reqH, reqX, reqY
		if w < 420 || h < 300 {
			w = int(scrW) * 82 / 100
			if w > 1380 {
				w = 1380
			}
			h = int(scrH) * 78 / 100
			if h > 860 {
				h = 860
			}
			x = (int(scrW) - w) / 2
			y = (int(scrH)-h)/2 - 12
		}
		_, _, _ = procSetWindowPos.Call(hwnd, hwndTopmost, uintptr(x), uintptr(y), uintptr(w), uintptr(h), lbSwpShowWindow|swpFrameChanged)
	}
	_, _, _ = procCxSetForeground.Call(hwnd)
}

func ensureLumaBrowserWindow(initialURL string, mode string, adShield bool, reqX, reqY, reqW, reqH int) bool {
	lbNativeShield.Store(adShield)
	lbNativeMu.Lock()
	existing := lbNativeWV
	hwnd := lbNativeHwnd
	lbNativeMu.Unlock()

	if existing != nil && hwnd != 0 {
		lbNativeMu.Lock()
		if initialURL != "" {
			lbNativeURL = initialURL
		}
		if mode != "" {
			lbNativeMode = mode
		}
		m := lbNativeMode
		lbNativeMu.Unlock()
		lbNativeOpen.Store(true)
		existing.Dispatch(func() {
			if initialURL != "" {
				existing.Navigate(initialURL)
			}
			if adShield {
				existing.Eval(lumaBrowserShieldJS)
			}
			_, _, _ = procShowWindow.Call(hwnd, swShow)
			positionLumaBrowserWindow(hwnd, m, reqX, reqY, reqW, reqH)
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
		dataPath := filepath.Join(cfgDir, "LumaOS", "WebView2_LumaBrowser")
		_ = os.MkdirAll(dataPath, 0o700)

		w := webview2.NewWithOptions(webview2.WebViewOptions{
			Debug:     false,
			AutoFocus: true,
			DataPath:  dataPath,
			WindowOptions: webview2.WindowOptions{
				Title:  "Luma Browser (Chromium)",
				Width:  1280,
				Height: 800,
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
		if adShield {
			w.Init(lumaBrowserShieldJS)
		}

		lbNativeMu.Lock()
		lbNativeWV = w
		lbNativeHwnd = h
		lbNativeURL = initialURL
		if mode != "" {
			lbNativeMode = mode
		} else {
			lbNativeMode = "docked"
		}
		m := lbNativeMode
		lbNativeMu.Unlock()
		lbNativeOpen.Store(true)

		positionLumaBrowserWindow(h, m, reqX, reqY, reqW, reqH)
		if initialURL != "" {
			w.Navigate(initialURL)
		}
		readyCh <- true

		w.Run()

		lbNativeOpen.Store(false)
		lbNativeMu.Lock()
		lbNativeWV = nil
		lbNativeHwnd = 0
		lbNativeMu.Unlock()
		w.Destroy()
	}()

	select {
	case ok := <-readyCh:
		return ok
	case <-time.After(4000 * time.Millisecond):
		return false
	}
}

func handleLumaBrowserNativeAction(action, targetURL string, adShield bool, x, y, w, h int) map[string]interface{} {
	act := strings.ToLower(strings.TrimSpace(action))
	if act == "" {
		act = "status"
	}
	switch act {
	case "status":
		lbNativeMu.Lock()
		u := lbNativeURL
		m := lbNativeMode
		lbNativeMu.Unlock()
		return map[string]interface{}{
			"ok":        true,
			"supported": true,
			"open":      lbNativeOpen.Load(),
			"url":       u,
			"mode":      m,
			"ad_shield": lbNativeShield.Load(),
		}
	case "open", "navigate":
		cleanURL := strings.TrimSpace(targetURL)
		if cleanURL == "" || strings.HasPrefix(cleanURL, "luma://") {
			cleanURL = "https://www.google.com/"
		}
		if !strings.HasPrefix(strings.ToLower(cleanURL), "http://") && !strings.HasPrefix(strings.ToLower(cleanURL), "https://") {
			cleanURL = "https://" + cleanURL
		}
		ok := ensureLumaBrowserWindow(cleanURL, "docked", adShield, x, y, w, h)
		return map[string]interface{}{
			"ok":        ok,
			"supported": true,
			"open":      ok,
			"url":       cleanURL,
			"ad_shield": adShield,
		}
	case "back", "forward", "reload":
		lbNativeMu.Lock()
		wv := lbNativeWV
		lbNativeMu.Unlock()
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
		return map[string]interface{}{"ok": true, "supported": true, "open": lbNativeOpen.Load()}
	case "set_ad_shield":
		lbNativeShield.Store(adShield)
		lbNativeMu.Lock()
		wv := lbNativeWV
		lbNativeMu.Unlock()
		if wv != nil {
			wv.Dispatch(func() {
				if adShield {
					wv.Eval(lumaBrowserShieldJS)
				} else {
					wv.Eval("var s=document.getElementById('luma-shield-cosmetic'); if(s) s.remove();")
				}
			})
		}
		return map[string]interface{}{"ok": true, "supported": true, "ad_shield": adShield}
	case "fullscreen", "dock":
		lbNativeMu.Lock()
		wv := lbNativeWV
		hwnd := lbNativeHwnd
		if act == "fullscreen" {
			lbNativeMode = "fullscreen"
		} else {
			lbNativeMode = "docked"
		}
		m := lbNativeMode
		lbNativeMu.Unlock()
		if wv != nil && hwnd != 0 {
			lbNativeOpen.Store(true)
			wv.Dispatch(func() {
				_, _, _ = procShowWindow.Call(hwnd, swShow)
				positionLumaBrowserWindow(hwnd, m, x, y, w, h)
			})
		}
		return map[string]interface{}{"ok": true, "supported": true, "mode": m}
	case "minimize":
		lbNativeMu.Lock()
		wv := lbNativeWV
		hwnd := lbNativeHwnd
		lbNativeMode = "minimized"
		lbNativeMu.Unlock()
		lbNativeOpen.Store(false)
		if wv != nil && hwnd != 0 {
			wv.Dispatch(func() { _, _, _ = procShowWindow.Call(hwnd, swHide) })
		}
		return map[string]interface{}{"ok": true, "supported": true, "open": false, "mode": "minimized"}
	case "close":
		closeLumaBrowserNativeWindow()
		return map[string]interface{}{"ok": true, "supported": true, "open": false}
	default:
		return map[string]interface{}{"ok": false, "error": "unknown browser action"}
	}
}

func closeLumaBrowserNativeWindow() {
	lbNativeMu.Lock()
	wv := lbNativeWV
	hwnd := lbNativeHwnd
	lbNativeMu.Unlock()
	lbNativeOpen.Store(false)
	if wv != nil && hwnd != 0 {
		wv.Dispatch(func() {
			_, _, _ = procShowWindow.Call(hwnd, swHide)
		})
	}
}
