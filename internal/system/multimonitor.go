package system

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sync"
)

// ==================== LUMA OS 2.0: MULTI-MONITOR DISPLAY ENGINE ====================
// Supports Hybrid Mode (Luma OS on Display 1 + native Windows on Display 2, or vice versa)
// and Full Multi-Monitor Mode (Luma OS across all displays with independent panels, wallpapers & desktops).

type MonitorDisplay struct {
	Index      int    `json:"index"` // 1-based display number
	ID         string `json:"id"`
	Name       string `json:"name"`
	Primary    bool   `json:"primary"`
	X          int    `json:"x"`
	Y          int    `json:"y"`
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	WorkX      int    `json:"work_x"`
	WorkY      int    `json:"work_y"`
	WorkWidth  int    `json:"work_width"`
	WorkHeight int    `json:"work_height"`
	RefreshHz  int    `json:"refresh_hz"`
	Role       string `json:"role"` // luma | windows
}

type MultiMonitorConfig struct {
	Mode               string            `json:"mode"` // luma_on_1_win_on_2 | luma_on_2_win_on_1 | luma_all_screens
	AssignedLumaIndex  int               `json:"assigned_luma_index"`
	IndependentTaskbar bool              `json:"independent_taskbar"`
	IndependentDesktop bool              `json:"independent_desktop"`
	PerMonitorWall     map[string]string `json:"per_monitor_wallpapers"`
}

// OnApplyMonitorBoundsHook can be registered by internal/core to move/resize the native WebView2 shell window immediately.
var OnApplyMonitorBoundsHook func(mode string, monitors []MonitorDisplay, cfg MultiMonitorConfig)

var (
	mmMu  sync.RWMutex
	mmCfg *MultiMonitorConfig
)

func monitorConfigPath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "monitors.json")
}

func LoadMultiMonitorConfig() MultiMonitorConfig {
	mmMu.Lock()
	defer mmMu.Unlock()
	if mmCfg != nil {
		return *mmCfg
	}
	cfg := MultiMonitorConfig{
		Mode:               "luma_on_1_win_on_2",
		AssignedLumaIndex:  1,
		IndependentTaskbar: true,
		IndependentDesktop: true,
		PerMonitorWall:     map[string]string{},
	}
	if b, err := os.ReadFile(monitorConfigPath()); err == nil {
		_ = json.Unmarshal(b, &cfg)
	}
	if cfg.Mode == "" {
		cfg.Mode = "luma_on_1_win_on_2"
	}
	if cfg.PerMonitorWall == nil {
		cfg.PerMonitorWall = map[string]string{}
	}
	mmCfg = &cfg
	return cfg
}

func SaveMultiMonitorConfig(cfg MultiMonitorConfig) error {
	mmMu.Lock()
	mmCfg = &cfg
	mmMu.Unlock()
	b, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(monitorConfigPath(), b, 0o600)
}

func assignMonitorRoles(monitors []MonitorDisplay, cfg MultiMonitorConfig) []MonitorDisplay {
	out := make([]MonitorDisplay, len(monitors))
	for i, m := range monitors {
		role := "luma"
		switch cfg.Mode {
		case "luma_on_1_win_on_2":
			if m.Index == 1 {
				role = "luma"
			} else {
				role = "windows"
			}
		case "luma_on_2_win_on_1":
			if len(monitors) >= 2 {
				if m.Index == 2 {
					role = "luma"
				} else {
					role = "windows"
				}
			} else {
				role = "luma"
			}
		case "luma_all_screens":
			role = "luma"
		default:
			if m.Index == cfg.AssignedLumaIndex || cfg.AssignedLumaIndex <= 0 {
				role = "luma"
			} else {
				role = "windows"
			}
		}
		m.Role = role
		out[i] = m
	}
	return out
}

// EnumerateMonitors returns all active OS monitors annotated with their Luma OS / Windows role.
func EnumerateMonitors() []MonitorDisplay {
	cfg := LoadMultiMonitorConfig()
	raw := enumerateMonitorsNative()
	if len(raw) == 0 {
		raw = []MonitorDisplay{{
			Index: 1, ID: "DISPLAY1", Name: "Основной дисплей", Primary: true,
			X: 0, Y: 0, Width: 1920, Height: 1080,
			WorkX: 0, WorkY: 0, WorkWidth: 1920, WorkHeight: 1040, RefreshHz: 60,
		}}
	}
	return assignMonitorRoles(raw, cfg)
}

// RegisterMultiMonitorRoutes mounts Multi-Monitor enumeration and mode switching endpoints.
func RegisterMultiMonitorRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/monitors/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		cfg := LoadMultiMonitorConfig()
		mons := EnumerateMonitors()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"count":         len(mons),
			"multi_monitor": len(mons) > 1,
			"config":        cfg,
			"monitors":      mons,
		})
	})

	mux.HandleFunc("/api/kernel/monitors/mode", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		cur := LoadMultiMonitorConfig()
		var req struct {
			Mode               string            `json:"mode"`
			AssignedLumaIndex  int               `json:"assigned_luma_index"`
			IndependentTaskbar *bool             `json:"independent_taskbar"`
			IndependentDesktop *bool             `json:"independent_desktop"`
			PerMonitorWall     map[string]string `json:"per_monitor_wallpapers"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		if req.Mode != "" {
			cur.Mode = req.Mode
		}
		if req.AssignedLumaIndex > 0 {
			cur.AssignedLumaIndex = req.AssignedLumaIndex
		} else if cur.Mode == "luma_on_2_win_on_1" {
			cur.AssignedLumaIndex = 2
		} else if cur.Mode == "luma_on_1_win_on_2" {
			cur.AssignedLumaIndex = 1
		}
		if req.IndependentTaskbar != nil {
			cur.IndependentTaskbar = *req.IndependentTaskbar
		}
		if req.IndependentDesktop != nil {
			cur.IndependentDesktop = *req.IndependentDesktop
		}
		if req.PerMonitorWall != nil {
			for k, v := range req.PerMonitorWall {
				cur.PerMonitorWall[k] = v
			}
		}
		_ = SaveMultiMonitorConfig(cur)
		mons := EnumerateMonitors()
		if OnApplyMonitorBoundsHook != nil {
			go OnApplyMonitorBoundsHook(cur.Mode, mons, cur)
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"config":   cur,
			"monitors": mons,
		})
	})
}
