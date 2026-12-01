package uibridge

import (
	"encoding/json"
	"net/http"
	"sync/atomic"
)

// ==================== LUMA OS 1.9: GLOBAL HOTKEY COORDINATION BRIDGE ====================
// Coordinates global WH_KEYBOARD_LL hooks for:
//   - Alt + Space               -> Luma Quick Search Global Command Center
//   - Win + V                   -> Luma Smart Clipboard (30 items + screenshots)
//   - Ctrl + Alt + Shift + Backspace -> Emergency Lock Screen Recovery -> Windows LogonUI.exe

var (
	altSpaceSpotlightEnabled int32 = 1
	winVClipboardEnabled     int32 = 1
)

func IsAltSpaceSpotlightEnabled() bool {
	return atomic.LoadInt32(&altSpaceSpotlightEnabled) == 1
}

func SetAltSpaceSpotlightEnabled(enabled bool) {
	if enabled {
		atomic.StoreInt32(&altSpaceSpotlightEnabled, 1)
	} else {
		atomic.StoreInt32(&altSpaceSpotlightEnabled, 0)
	}
}

func IsWinVClipboardEnabled() bool {
	return atomic.LoadInt32(&winVClipboardEnabled) == 1
}

func SetWinVClipboardEnabled(enabled bool) {
	if enabled {
		atomic.StoreInt32(&winVClipboardEnabled, 1)
	} else {
		atomic.StoreInt32(&winVClipboardEnabled, 0)
	}
}

func RegisterHotkeyBridgeRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/uibridge/hotkeys", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				AltSpaceSpotlight *bool `json:"alt_space_spotlight"`
				WinVClipboard     *bool `json:"win_v_clipboard"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err == nil {
				if req.AltSpaceSpotlight != nil {
					SetAltSpaceSpotlightEnabled(*req.AltSpaceSpotlight)
				}
				if req.WinVClipboard != nil {
					SetWinVClipboardEnabled(*req.WinVClipboard)
				}
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                        true,
			"alt_space_spotlight":       IsAltSpaceSpotlightEnabled(),
			"win_v_clipboard":           IsWinVClipboardEnabled(),
			"emergency_lock_recovery":   "Ctrl+Alt+Shift+Backspace",
		})
	})
}
