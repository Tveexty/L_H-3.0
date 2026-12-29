package core

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/ai"
	"github.com/Tveexty/L_H-3.0/internal/system"
	"github.com/Tveexty/L_H-3.0/products"
)

// Each executable has its own renderer and only the service groups it uses.
// Never call Run or NewLumaKernel here: those own the Windows desktop, watchdog,
// shell RPC, global shortcuts, location probe and system tray.
func standaloneAPI(id string, web fs.FS) (http.Handler, func()) {
	mux := http.NewServeMux()
	k := &LumaKernel{bootTime: time.Now(), probe: newPlatformProbe(), processes: map[string]*ActiveProcess{}}
	cleanup := func() {}
	switch id {
	case "office_suite":
		registerAppOffice(mux)
		registerAppAssist(mux)
	case "photo_editor":
		registerAppPicker(mux, k)
		registerAppPhoto(mux)
	case "broadcast_studio", "cut_studio":
		bcCleanup := system.RegisterBroadcastStudioRoutes(mux)
		if id == "broadcast_studio" {
			cleanup = bcCleanup
			registerAppWindows(mux, k)
			registerAppAudio(mux, k)
			registerAppStatus(mux, k)
			system.RegisterMultiMonitorRoutes(mux)
		} else {
			cutCleanup := system.RegisterCutRenderRoutes(mux)
			cleanup = func() {
				cutCleanup()
				bcCleanup()
			}
			ai.RegisterLumaAI20Routes(mux, getCachedCurrencyRates)
		}
	case "connect20":
		embeddedDist = web
		mux.HandleFunc("/api/download/beta.apk", serveBetaCompanion)
		registerSharedConnect(mux, k)
	case "notes_canvas":
		system.RegisterNotesRoutes(mux)
		registerAppCapture(mux)
	case "calendar":
		system.RegisterCalendarRoutes(mux)
		ai.RegisterLumaAI20Routes(mux, getCachedCurrencyRates)
	case "calculator":
		// The calculator runs entirely in the local renderer.
	case "gamepad_studio":
		registerAppGamepad(mux)
	case "tracker":
		registerAppWindows(mux, k)
		registerAppTracker(mux, k)
	case "scenarios":
		registerAppWindows(mux, k)
		registerAppStatus(mux, k)
		registerAppScenarios(mux, k)
		registerAppMic(mux)
		recorder := NewNativeScreenRecorder(k.probe)
		registerAppRecorder(mux, recorder)
		cleanup = func() {
			if recorder.Status()["running"] == true {
				_, _ = recorder.Stop()
			}
		}
	case "code_studio":
		k.trash = newLumaTrashStore()
		registerAppStatus(mux, k)
		registerAppPicker(mux, k)
		registerAppAssist(mux)
		registerAppCode(mux, k)
		system.RegisterCustomAppsRoutes(mux)
	case "sdk_studio":
		registerAppSDK(mux, k)
		registerAppStatus(mux, k)
		registerAppWindows(mux, k)
		registerAppAudio(mux, k)
		system.RegisterCustomAppsRoutes(mux)
		// The sandbox can inspect service status, never manage another application's processes.
		info := http.NewServeMux()
		system.RegisterAppStoreRoutes(info, func(string) bool { return false })
		system.RegisterMultiMonitorRoutes(info)
		system.RegisterVPNRoutes(info)
		system.RegisterWallpaperEngineRoutes(info)
		system.RegisterSettingsBackupRoutes(info)
		cleanup = system.RegisterBroadcastStudioRoutes(info)
		ai.RegisterLumaAI20Routes(info, getCachedCurrencyRates)
		for _, route := range []string{"vpn/status", "monitors/status", "settings/backup", "store/apps", "wallpaper-engine/status", "broadcast/codecs"} {
			mux.Handle("GET /api/kernel/"+route, info)
		}
		mux.Handle("POST /api/kernel/ai2/chat", info)
	case "luma_vpn":
		registerAppStatus(mux, k)
		system.RegisterVPNRoutes(mux)
	}
	return mux, cleanup
}

// Keep a stable origin for WebView2 localStorage and IndexedDB. Refuse to open
// an occupied port instead of navigating to a different program's listener.
func appListener(profile string) (net.Listener, error) {
	path := filepath.Join(profile, "port")
	port := 0
	data, err := os.ReadFile(path)
	if err == nil {
		port, err = strconv.Atoi(strings.TrimSpace(string(data)))
		if err != nil || port < 1024 || port > 65535 {
			return nil, errors.New("Некорректный порт профиля")
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	ln, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		return nil, fmt.Errorf("Приложение уже запущено или порт профиля занят. %w", err)
	}
	if port == 0 {
		f, e := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if e == nil {
			_, e = fmt.Fprint(f, ln.Addr().(*net.TCPAddr).Port)
			if closeErr := f.Close(); e == nil {
				e = closeErr
			}
		}
		if e != nil {
			ln.Close()
			return nil, e
		}
	}
	return ln, nil
}

func appHandler(host, secret string, web fs.FS, api http.Handler) http.Handler {
	assets := http.FileServer(http.FS(web))
	valid := func(token string) bool {
		return token != "" && subtle.ConstantTimeCompare([]byte(secret), []byte(token)) == 1
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		origin := r.Header.Get("Origin")
		if r.Host != host || (origin != "" && origin != "http://"+host) {
			http.Error(w, "Forbidden", 403)
			return
		}
		if r.URL.Path == "/"+system.CompanionAPK {
			r.URL.Path = "/api/download/beta.apk"
		}
		path := r.URL.Path
		if strings.HasPrefix(path, "/api/") {
			// Image, media and download elements cannot attach custom headers.
			resource := r.Method == "GET" && r.Header.Get("Sec-Fetch-Site") == "same-origin" &&
				(path == "/api/kernel/fs/raw-file" || path == "/api/kernel/mobile/apk.svg" || path == "/api/kernel/connect2/phone-stream.mjpeg" ||
					path == "/api/kernel/oxygen-connect/inbox-file" || path == "/api/download/beta.apk" || path == "/api/kernel/broadcast/file" || path == "/api/kernel/cut/render/download")
			if !resource && !valid(r.Header.Get("X-Luma-Token")) {
				http.Error(w, "Forbidden", 403)
				return
			}
			api.ServeHTTP(w, r)
			return
		}
		if path == "/" {
			if !valid(r.URL.Query().Get("session")) {
				http.Error(w, "Forbidden", 403)
				return
			}
			w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; img-src 'self' blob: data: https:; media-src 'self' blob: data:; connect-src 'self' blob: data: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src 'self' blob: data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
		} else if path != "/app.js" && path != "/app.css" && path != "/icon.png" && !strings.HasPrefix(path, "/segment/") && !strings.HasPrefix(path, "/cut-demo/") {
			http.NotFound(w, r)
			return
		}
		assets.ServeHTTP(w, r)
	})
}

func RunStandalone(id string, web fs.FS) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	app, ok := products.Addons()[id]
	if !ok {
		return errors.New("Неизвестное приложение")
	}
	root, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	profile := filepath.Join(root, "Luma", "Profiles", id)
	if err = os.MkdirAll(profile, 0700); err != nil {
		return err
	}
	ln, err := appListener(profile)
	if err != nil {
		return err
	}
	defer ln.Close()
	var nonce [32]byte
	if _, err = rand.Read(nonce[:]); err != nil {
		return err
	}
	secret := hex.EncodeToString(nonce[:])
	host := ln.Addr().String()
	api, cleanup := standaloneAPI(id, web)
	defer cleanup()
	srv := http.Server{Handler: appHandler(host, secret, web, api), ReadHeaderTimeout: 5 * time.Second}
	go srv.Serve(ln)
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		if srv.Shutdown(ctx) != nil {
			_ = srv.Close()
		}
	}()
	return appWindow(app, profile, "http://"+host+"/?session="+secret)
}
