package system

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// ==================== LUMA OS 2.1.0: FULL OS AUTONOMY CENTER ====================
// Lets the user switch default browser (Luma Browser, Chrome, Edge, Firefox, Yandex, Brave,
// Opera, Vivaldi, Arc, or custom .exe), configure file/protocol handlers, and inspect/toggle
// autonomous standalone applications cleanly without changing OS version.

type DetectedBrowser struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ExecPath  string `json:"exec_path"`
	Installed bool   `json:"installed"`
	IsBuiltin bool   `json:"is_builtin"`
	Icon      string `json:"icon"`
}

type AutonomyConfig struct {
	DefaultBrowserID       string            `json:"default_browser_id"`
	CustomBrowserPath      string            `json:"custom_browser_path"`
	OpenLinksInLumaBrowser bool              `json:"open_links_in_luma_browser"`
	FileHandlers           map[string]string `json:"file_handlers"`
}

var (
	autonomyMu     sync.RWMutex
	autonomyLoaded bool
	autonomyCfg    AutonomyConfig
)

func autonomyConfigPath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "autonomy_config.json")
}

func defaultAutonomyConfig() AutonomyConfig {
	return AutonomyConfig{
		DefaultBrowserID:       "luma_browser",
		CustomBrowserPath:      "",
		OpenLinksInLumaBrowser: true,
		FileHandlers: map[string]string{
			"web":      "luma_browser",
			"image":    "luma_photo",
			"video":    "luma_cut",
			"audio":    "windows_default",
			"code":     "luma_code",
			"document": "luma_office",
			"archive":  "luma_explorer",
			"folder":   "luma_explorer",
		},
	}
}

func GetAutonomyConfig() AutonomyConfig {
	autonomyMu.Lock()
	defer autonomyMu.Unlock()
	if autonomyLoaded {
		cp := autonomyCfg
		cp.FileHandlers = cloneStringMap(autonomyCfg.FileHandlers)
		return cp
	}
	autonomyLoaded = true
	autonomyCfg = defaultAutonomyConfig()
	if raw, err := os.ReadFile(autonomyConfigPath()); err == nil && len(raw) > 2 {
		var parsed AutonomyConfig
		if json.Unmarshal(raw, &parsed) == nil {
			if strings.TrimSpace(parsed.DefaultBrowserID) != "" {
				autonomyCfg.DefaultBrowserID = strings.TrimSpace(parsed.DefaultBrowserID)
			}
			autonomyCfg.CustomBrowserPath = strings.TrimSpace(parsed.CustomBrowserPath)
			autonomyCfg.OpenLinksInLumaBrowser = parsed.OpenLinksInLumaBrowser
			if len(parsed.FileHandlers) > 0 {
				for k, v := range parsed.FileHandlers {
					if strings.TrimSpace(v) != "" {
						autonomyCfg.FileHandlers[k] = strings.TrimSpace(v)
					}
				}
			}
		}
	}
	cp := autonomyCfg
	cp.FileHandlers = cloneStringMap(autonomyCfg.FileHandlers)
	return cp
}

func SaveAutonomyConfig(cfg AutonomyConfig) AutonomyConfig {
	autonomyMu.Lock()
	defer autonomyMu.Unlock()
	def := defaultAutonomyConfig()
	if strings.TrimSpace(cfg.DefaultBrowserID) == "" {
		cfg.DefaultBrowserID = def.DefaultBrowserID
	}
	handlers := cloneStringMap(def.FileHandlers)
	for k, v := range cfg.FileHandlers {
		if strings.TrimSpace(v) != "" {
			handlers[k] = strings.TrimSpace(v)
		}
	}
	cfg.FileHandlers = handlers
	cfg.CustomBrowserPath = strings.TrimSpace(cfg.CustomBrowserPath)
	cfg.OpenLinksInLumaBrowser = strings.EqualFold(cfg.DefaultBrowserID, "luma_browser")
	autonomyCfg = cfg
	autonomyLoaded = true
	if raw, err := json.MarshalIndent(cfg, "", "  "); err == nil {
		_ = os.WriteFile(autonomyConfigPath(), raw, 0o600)
	}
	cp := cfg
	cp.FileHandlers = cloneStringMap(cfg.FileHandlers)
	return cp
}

func cloneStringMap(src map[string]string) map[string]string {
	out := make(map[string]string, len(src))
	for k, v := range src {
		out[k] = v
	}
	return out
}

// ResolveBrowserExecutable returns the executable path for an external browser ID,
// or isLumaBrowser=true when Luma Browser should handle URLs.
func ResolveBrowserExecutable(browserID string) (exePath string, isLumaBrowser bool) {
	cfg := GetAutonomyConfig()
	id := strings.ToLower(strings.TrimSpace(browserID))
	if id == "" {
		id = strings.ToLower(strings.TrimSpace(cfg.DefaultBrowserID))
	}
	if id == "luma_browser" {
		return "", true
	}
	if id == "system_default" {
		return "", false
	}
	if id == "custom" {
		if cfg.CustomBrowserPath != "" {
			if st, err := os.Stat(cfg.CustomBrowserPath); err == nil && !st.IsDir() {
				return cfg.CustomBrowserPath, false
			}
		}
		return "", false
	}
	for _, b := range detectInstalledBrowsers() {
		if strings.EqualFold(b.ID, id) && b.Installed && b.ExecPath != "" {
			return b.ExecPath, false
		}
	}
	return "", false
}

func RegisterAutonomyRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/autonomy/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		cfg := GetAutonomyConfig()
		browsers := detectInstalledBrowsers()

		appStoreMu.Lock()
		apps := buildAppStoreViewsLocked()
		appStoreMu.Unlock()
		installedCount := 0
		removedCount := 0
		standaloneCount := 0
		for _, a := range apps {
			if a.Standalone {
				standaloneCount++
			}
			if a.Installed {
				installedCount++
			} else {
				removedCount++
			}
		}

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"config":   cfg,
			"browsers": browsers,
			"apps_summary": map[string]int{
				"total":      len(apps),
				"standalone": standaloneCount,
				"installed":  installedCount,
				"removed":    removedCount,
			},
		})
	})

	mux.HandleFunc("/api/kernel/autonomy/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req AutonomyConfig
			if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			saved := SaveAutonomyConfig(req)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":     true,
				"config": saved,
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"config": GetAutonomyConfig(),
		})
	})

	mux.HandleFunc("/api/kernel/autonomy/open-url", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			URL       string `json:"url"`
			BrowserID string `json:"browser_id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		target := strings.TrimSpace(req.URL)
		if target == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "empty url"})
			return
		}
		if !strings.HasPrefix(strings.ToLower(target), "http://") && !strings.HasPrefix(strings.ToLower(target), "https://") {
			target = "https://" + target
		}
		exe, isLuma := ResolveBrowserExecutable(req.BrowserID)
		if isLuma {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":                   true,
				"open_in_luma_browser": true,
				"url":                  target,
				"browser_id":           "luma_browser",
			})
			return
		}
		err := openURLWithExternalBrowser(target, exe)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                   true,
			"open_in_luma_browser": false,
			"url":                  target,
			"browser_exec":         exe,
		})
	})

	mux.HandleFunc("/api/kernel/autonomy/windows-defaults", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		err := openWindowsDefaultAppsSettings()
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
	})
}
