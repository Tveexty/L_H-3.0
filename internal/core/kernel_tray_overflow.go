package core

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
)

// ==================== LUMA OS BETA H26.12.7: SYSTEM TRAY HIDDEN ICONS OVERFLOW ====================
// Enumerates real Windows hidden system tray / resident background applications with native .ico
// PNG icons, tooltips, PIDs, and memory usage, and exposes actions (focus/restore, close, open
// native Windows NotifyIconOverflowWindow) for the taskbar chevron (^) flyout.

type SystemTrayIconItem struct {
	ID           string  `json:"id"`
	PID          int     `json:"pid"`
	HWND         uint64  `json:"hwnd,omitempty"`
	ProcessName  string  `json:"process_name"`
	FriendlyName string  `json:"friendly_name"`
	Tooltip      string  `json:"tooltip"`
	ExePath      string  `json:"exe_path,omitempty"`
	IconURL      string  `json:"icon_url,omitempty"`
	MemMB        float64 `json:"mem_mb"`
	Source       string  `json:"source"` // "tray_overflow" | "resident_app" | "system"
	HasWindow    bool    `json:"has_window"`
}

func registerSystemTrayOverflowRoutes(mux *http.ServeMux, kernel *LumaKernel) {
	mux.HandleFunc("/api/kernel/tray/icons", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		items, nativeAvail := listSystemTrayOverflowIcons(kernel)
		if items == nil {
			items = []SystemTrayIconItem{}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                        true,
			"icons":                     items,
			"count":                     len(items),
			"native_overflow_available": nativeAvail,
		})
	})

	mux.HandleFunc("/api/kernel/tray/action", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action  string `json:"action"` // focus | open | close | open_native_overflow
			PID     int    `json:"pid"`
			HWND    uint64 `json:"hwnd"`
			ExePath string `json:"exe_path"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		act := strings.ToLower(strings.TrimSpace(req.Action))
		if err := performSystemTrayIconAction(kernel, act, req.PID, req.HWND, req.ExePath); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"action": act,
			"pid":    req.PID,
		})
	})
}
