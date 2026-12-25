package system

import (
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0.4: USER CUSTOM APPS ENGINE ====================
// Enables users to design, test, package, and install their own native Luma OS apps
// directly from Luma Code Studio. Apps persist under %APPDATA%/LumaOS/custom_apps/<id>/
// and run inside isolated Luma DexWindow containers with the window.LumaAppAPI bridge.

type CustomSystemApp struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Version     string `json:"version"`
	Category    string `json:"category"`
	Description string `json:"description"`
	Author      string `json:"author"`
	Icon        string `json:"icon"`
	Color       string `json:"color"`
	Width       int    `json:"width"`
	Height      int    `json:"height"`
	PinDesktop  bool   `json:"pin_desktop"`
	PinTaskbar  bool   `json:"pin_taskbar"`
	HTML        string `json:"html"`
	CSS         string `json:"css"`
	JS          string `json:"js"`
	CreatedAt   string `json:"created_at"`
	UpdatedAt   string `json:"updated_at"`
}

var (
	customAppsMu  sync.RWMutex
	customAppIDRe = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{1,48}$`)
)

func customAppsRootDir() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || strings.TrimSpace(cfgDir) == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS", "custom_apps")
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

func sanitizeCustomAppID(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		} else if r == ' ' || r == '.' {
			b.WriteRune('_')
		}
	}
	res := strings.Trim(b.String(), "_-")
	if len(res) < 2 {
		res = fmt.Sprintf("app_%d", time.Now().Unix()%100000)
	}
	if len(res) > 48 {
		res = res[:48]
	}
	if !customAppIDRe.MatchString(res) {
		res = "app_" + fmt.Sprintf("%d", time.Now().Unix()%100000)
	}
	return res
}

func listCustomAppsLocked() []CustomSystemApp {
	root := customAppsRootDir()
	entries, err := os.ReadDir(root)
	if err != nil {
		return []CustomSystemApp{}
	}
	out := make([]CustomSystemApp, 0, len(entries))
	for _, ent := range entries {
		if !ent.IsDir() {
			continue
		}
		mfPath := filepath.Join(root, ent.Name(), "manifest.json")
		raw, errRead := os.ReadFile(mfPath)
		if errRead != nil {
			continue
		}
		var app CustomSystemApp
		if json.Unmarshal(raw, &app) != nil || app.ID == "" {
			continue
		}
		if b, e := os.ReadFile(filepath.Join(root, ent.Name(), "index.html")); e == nil {
			app.HTML = string(b)
		}
		if b, e := os.ReadFile(filepath.Join(root, ent.Name(), "style.css")); e == nil {
			app.CSS = string(b)
		}
		if b, e := os.ReadFile(filepath.Join(root, ent.Name(), "app.js")); e == nil {
			app.JS = string(b)
		}
		out = append(out, app)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].UpdatedAt > out[j].UpdatedAt
	})
	return out
}

func loadCustomAppLocked(id string) (*CustomSystemApp, bool) {
	if !customAppIDRe.MatchString(id) {
		return nil, false
	}
	dir := filepath.Join(customAppsRootDir(), id)
	raw, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil {
		return nil, false
	}
	var app CustomSystemApp
	if json.Unmarshal(raw, &app) != nil {
		return nil, false
	}
	if b, e := os.ReadFile(filepath.Join(dir, "index.html")); e == nil {
		app.HTML = string(b)
	}
	if b, e := os.ReadFile(filepath.Join(dir, "style.css")); e == nil {
		app.CSS = string(b)
	}
	if b, e := os.ReadFile(filepath.Join(dir, "app.js")); e == nil {
		app.JS = string(b)
	}
	return &app, true
}

func buildCustomAppRuntimeHTML(app *CustomSystemApp) string {
	safeTitle := html.EscapeString(app.Name)
	safeID := html.EscapeString(app.ID)
	safeVer := html.EscapeString(app.Version)

	bridgeJS := fmt.Sprintf(`
(function(){
  const APP_ID = %q;
  const APP_NAME = %q;
  const APP_VERSION = %q;
  window.LumaAppAPI = {
    appId: APP_ID,
    appName: APP_NAME,
    version: APP_VERSION,
    notify: function(title, message, level) {
      try { window.parent.postMessage({ type: 'luma-app-notify', appId: APP_ID, title: title || APP_NAME, message: String(message || ''), level: level || 'info' }, '*'); } catch(e) {}
    },
    getSystemStatus: async function() {
      const r = await fetch('/api/kernel/status');
      return r.ok ? await r.json() : null;
    },
    getMonitors: async function() {
      const r = await fetch('/api/kernel/monitors/status');
      return r.ok ? await r.json() : null;
    },
    getAudioDevices: async function() {
      const r = await fetch('/api/kernel/audio/devices');
      return r.ok ? await r.json() : null;
    },
    storage: {
      get: function(k, fallback) {
        try { const v = localStorage.getItem('luma_uapp_' + APP_ID + '_' + k); return v !== null ? JSON.parse(v) : fallback; } catch(e) { return fallback; }
      },
      set: function(k, val) {
        try { localStorage.setItem('luma_uapp_' + APP_ID + '_' + k, JSON.stringify(val)); } catch(e) {}
      }
    },
    openSystemApp: function(winId) {
      try { window.parent.postMessage({ type: 'luma-app-open-win', winId: String(winId || '') }, '*'); } catch(e) {}
    }
  };
})();
`, app.ID, app.Name, app.Version)

	// If user authored a complete HTML document, inject LumaAppAPI + CSS + JS cleanly
	trimmedHTML := strings.TrimSpace(app.HTML)
	if strings.Contains(strings.ToLower(trimmedHTML), "<html") {
		inject := fmt.Sprintf("<style>%s</style><script>%s</script>", app.CSS, bridgeJS)
		if idx := strings.Index(strings.ToLower(trimmedHTML), "</head>"); idx >= 0 {
			trimmedHTML = trimmedHTML[:idx] + inject + trimmedHTML[idx:]
		} else {
			trimmedHTML = inject + trimmedHTML
		}
		if strings.TrimSpace(app.JS) != "" {
			jsTag := fmt.Sprintf("<script>\n%s\n</script>", app.JS)
			if idx := strings.LastIndex(strings.ToLower(trimmedHTML), "</body>"); idx >= 0 {
				trimmedHTML = trimmedHTML[:idx] + jsTag + trimmedHTML[idx:]
			} else {
				trimmedHTML += jsTag
			}
		}
		return trimmedHTML
	}

	return fmt.Sprintf(`<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>%s (v%s · %s)</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-height: 100%%; font-family: 'Inter', system-ui, -apple-system, sans-serif; background: #0b0f1a; color: #f1f5f9; }
    %s
  </style>
  <script>%s</script>
</head>
<body>
%s
<script>
try {
%s
} catch (err) {
  document.body.insertAdjacentHTML('beforeend', '<pre style="margin:16px;padding:12px;border-radius:10px;background:#3f121b;color:#fecdd3;font-size:12px;">Runtime Error: ' + String(err) + '</pre>');
}
</script>
</body>
</html>`, safeTitle, safeVer, safeID, app.CSS, bridgeJS, app.HTML, app.JS)
}

// RegisterCustomAppsRoutes mounts User Custom Apps management & sandbox runtime routes.
func RegisterCustomAppsRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/custom-apps", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		customAppsMu.RLock()
		apps := listCustomAppsLocked()
		customAppsMu.RUnlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":    true,
			"count": len(apps),
			"apps":  apps,
		})
	})

	mux.HandleFunc("/api/kernel/custom-apps/save", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req CustomSystemApp
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8*1024*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Неверный формат данных приложения"})
			return
		}
		if strings.TrimSpace(req.Name) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Укажите название приложения"})
			return
		}
		req.ID = sanitizeCustomAppID(req.ID)
		if req.ID == "" {
			req.ID = sanitizeCustomAppID(req.Name)
		}
		if strings.TrimSpace(req.Version) == "" {
			req.Version = "1.0.0"
		}
		if strings.TrimSpace(req.Category) == "" {
			req.Category = "Мои приложения"
		}
		if strings.TrimSpace(req.Author) == "" {
			req.Author = "Пользователь Luma OS"
		}
		if strings.TrimSpace(req.Icon) == "" {
			req.Icon = "Sparkles"
		}
		if strings.TrimSpace(req.Color) == "" {
			req.Color = "from-sky-500 to-indigo-600"
		}
		if req.Width < 360 || req.Width > 1800 {
			req.Width = 920
		}
		if req.Height < 280 || req.Height > 1100 {
			req.Height = 620
		}

		now := time.Now().UTC().Format(time.RFC3339)
		customAppsMu.Lock()
		defer customAppsMu.Unlock()

		dir := filepath.Join(customAppsRootDir(), req.ID)
		_ = os.MkdirAll(dir, 0o755)
		if prev, ok := loadCustomAppLocked(req.ID); ok && prev.CreatedAt != "" {
			req.CreatedAt = prev.CreatedAt
		} else {
			req.CreatedAt = now
		}
		req.UpdatedAt = now

		// Save separate source files for easy editing & manifest metadata
		_ = os.WriteFile(filepath.Join(dir, "index.html"), []byte(req.HTML), 0o644)
		_ = os.WriteFile(filepath.Join(dir, "style.css"), []byte(req.CSS), 0o644)
		_ = os.WriteFile(filepath.Join(dir, "app.js"), []byte(req.JS), 0o644)

		metaCopy := req
		metaCopy.HTML = ""
		metaCopy.CSS = ""
		metaCopy.JS = ""
		if b, err := json.MarshalIndent(metaCopy, "", "  "); err == nil {
			_ = os.WriteFile(filepath.Join(dir, "manifest.json"), b, 0o644)
		}

		apps := listCustomAppsLocked()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"app":     req,
			"run_url": "/api/kernel/custom-apps/run/" + req.ID,
			"apps":    apps,
		})
	})

	mux.HandleFunc("/api/kernel/custom-apps/delete", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID string `json:"id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if !customAppIDRe.MatchString(req.ID) {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Неверный ID приложения"})
			return
		}
		customAppsMu.Lock()
		if err := os.RemoveAll(filepath.Join(customAppsRootDir(), req.ID)); err != nil {
			customAppsMu.Unlock()
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не удалось удалить приложение"})
			return
		}
		apps := listCustomAppsLocked()
		customAppsMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "apps": apps})
	})

	mux.HandleFunc("/api/kernel/custom-apps/run/", func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimPrefix(r.URL.Path, "/api/kernel/custom-apps/run/")
		id = strings.Trim(strings.SplitN(id, "/", 2)[0], "/")
		customAppsMu.RLock()
		app, ok := loadCustomAppLocked(id)
		customAppsMu.RUnlock()
		if !ok || app == nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write([]byte(buildCustomAppRuntimeHTML(app)))
	})
}
