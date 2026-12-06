package system

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"os"
	"runtime"
	"strings"
	"sync"
)

// ==================== LUMA OS 1.8.1: SYSTEM LOCK SCREEN (WIN + L REPLACEMENT & REAL WINDOWS PASSWORD AUTH) ====================

type LockScreenConfig struct {
	ReplaceWinL      bool   `json:"replace_win_l"`
	HasCustomPin     bool   `json:"has_custom_pin"`
	CustomPinHash    string `json:"-"`
	LockWallpaperDim int    `json:"lock_wallpaper_dim"`
}

var (
	lockStateMu sync.RWMutex
	lockConfig  = LockScreenConfig{
		ReplaceWinL:      false,
		LockWallpaperDim: 38,
	}
	lockScreenActive bool
)

func isWinLToLumaEnabled() bool {
	return false
}

func hashLockPin(pin string) string {
	sum := sha256.Sum256([]byte("luma_os_lock_pin_v181::" + strings.TrimSpace(pin)))
	return hex.EncodeToString(sum[:])
}

func getSystemLockUserInfo() map[string]interface{} {
	username, displayName, domain := getNativeOSUserIdentity()
	return map[string]interface{}{
		"ok":                 true,
		"username":           username,
		"display_name":       displayName,
		"domain":             domain,
		"os":                 runtime.GOOS,
		"windows_auth_ready": runtime.GOOS == "windows",
		"replace_win_l":      false,
		"has_custom_pin":     false,
		"lock_wallpaper_dim": 38,
		"locked":             false,
		"policy_active":      false,
		"custom_lock_removed": true,
	}
}

func registerLock181Routes(mux *http.ServeMux) {
	// Luma OS 2.0.4b: Always auto-heal Windows registry on startup by removing any leftover DisableLockWorkstation policy!
	if runtime.GOOS == "windows" {
		cleanupWinLockPolicy()
	}

	mux.HandleFunc("/api/kernel/lock/info", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(getSystemLockUserInfo())
	})

	mux.HandleFunc("/api/kernel/lock/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		// Custom Win+L lock screen has been permanently removed; always guarantee registry policy stays clean.
		lockStateMu.Lock()
		lockConfig.ReplaceWinL = false
		lockScreenActive = false
		lockStateMu.Unlock()
		if runtime.GOOS == "windows" {
			cleanupWinLockPolicy()
		}
		_ = json.NewEncoder(w).Encode(getSystemLockUserInfo())
	})

	mux.HandleFunc("/api/kernel/lock/verify", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		lockStateMu.Lock()
		lockScreenActive = false
		lockStateMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"method": "unlocked",
			"detail": "Кастомный экран блокировки отключён",
		})
	})

	mux.HandleFunc("/api/kernel/lock/native-windows-lock", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "POST required"})
			return
		}
		triggerNativeWindowsLockTemporarily()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
	})

	// Luma OS 1.9: Emergency Safe Recovery — unloads custom Lock Screen, restores DisableLockWorkstation
	// and Windows Taskbar, and launches native Windows LogonUI.exe immediately!
	mux.HandleFunc("/api/kernel/lock/emergency-recovery", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "POST required"})
			return
		}
		var req struct {
			Reason string `json:"reason"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		res := TriggerEmergencyLogonUIRecovery(req.Reason)
		_ = json.NewEncoder(w).Encode(res)
	})
}

// TriggerEmergencyLogonUIRecovery permanently restores native Windows Win+L policy & triggers LogonUI.exe.
// Invoked via global Ctrl+Alt+Shift+Backspace hotkey (works even if UI freezes) or Lock Screen button.
func TriggerEmergencyLogonUIRecovery(reason string) map[string]interface{} {
	if strings.TrimSpace(reason) == "" {
		reason = "ctrl_alt_shift_backspace"
	}
	lockStateMu.Lock()
	lockScreenActive = false
	lockConfig.ReplaceWinL = false
	lockStateMu.Unlock()

	cleanupWinLockPolicy()
	RestoreWindowsTaskbarEmergency()
	AppendWatchdogEvent("emergency_lock_recovery", "Аварийный сброс экрана блокировки ("+reason+") -> возвращён стандартный LogonUI.exe", os.Getpid())
	triggerEmergencyLogonUINative()

	return map[string]interface{}{
		"ok":            true,
		"reason":        reason,
		"replace_win_l": false,
		"locked":        false,
		"policy_active": isWinLockPolicyActive(),
		"message":       "Кастомный экран блокировки выгружен — восстановлен стандартный вход Windows (LogonUI.exe).",
	}
}

func fallbackEnvUsername() string {
	for _, k := range []string{"USERNAME", "USER", "LOGNAME"} {
		if v := strings.TrimSpace(os.Getenv(k)); v != "" {
			return v
		}
	}
	return "Пользователь"
}
