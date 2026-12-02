package system

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// ==================== LUMA OS 1.9 (FLUORINE · F-10): GO BACKGROUND WATCHDOG & SAFE RECOVERY ====================
// Lightweight background supervisor that monitors both process crashes and UI freezes:
//   - Main shell runs with normal UI and spawns a hidden companion `-watchdog-monitor` child process.
//   - Frontend sends a lightweight heartbeat every ~4s to /api/kernel/watchdog/heartbeat.
//   - Intentional shutdown writes clean_exit.flag so Watchdog exits peacefully and never fights the user.
//   - Unexpected crash or UI freeze (>22s without heartbeat) triggers immediate safety cleanup
//     (restores Win+L registry policy & Windows Taskbar) and automatic restart in 1–2 seconds!
//   - Built-in crash-loop breaker (max 4 automatic restarts within 90s).

type WatchdogConfig struct {
	Enabled             bool `json:"enabled"`
	AutoRestartOnCrash  bool `json:"auto_restart_on_crash"`
	AutoRestartOnFreeze bool `json:"auto_restart_on_freeze"`
	FreezeTimeoutSec    int  `json:"freeze_timeout_sec"`
}

type WatchdogEvent struct {
	Timestamp string `json:"timestamp"`
	Kind      string `json:"kind"` // crash_restart | freeze_restart | manual_restart | emergency_lock_recovery | started
	Detail    string `json:"detail"`
	PID       int    `json:"pid"`
}

type WatchdogStatus struct {
	OK               bool            `json:"ok"`
	Active           bool            `json:"active"`
	MonitorPID       int             `json:"monitor_pid"`
	MainPID          int             `json:"main_pid"`
	RecoveredSession bool            `json:"recovered_session"`
	LastHeartbeatAgo int64           `json:"last_heartbeat_ago_ms"`
	UIAlive          bool            `json:"ui_alive"`
	RestartCount     int             `json:"restart_count"`
	Config           WatchdogConfig  `json:"config"`
	RecentEvents     []WatchdogEvent `json:"recent_events"`
}

var (
	wdMu              sync.RWMutex
	wdConfig          = WatchdogConfig{Enabled: true, AutoRestartOnCrash: true, AutoRestartOnFreeze: false, FreezeTimeoutSec: 60}
	wdMonitorPID      int
	wdRecoveredFlag   bool
	wdLastHeartbeatMs int64
	wdBootTimeMs      = time.Now().UnixMilli()
	wdUISeenOnce      int32
	wdCleanExitSet    int32
)

func watchdogDir() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return dir
}

func watchdogConfigPath() string {
	return filepath.Join(watchdogDir(), "watchdog_config.json")
}

func watchdogLogPath() string {
	return filepath.Join(watchdogDir(), "watchdog_log.json")
}

func watchdogPidFilePath() string {
	return filepath.Join(watchdogDir(), "watchdog_supervisor.pid")
}

func watchdogCleanExitFlagPath(pid int) string {
	return filepath.Join(watchdogDir(), fmt.Sprintf("clean_exit_%d.flag", pid))
}

func isWatchdogSupervisorAlreadyRunning() (bool, int) {
	raw, err := os.ReadFile(watchdogPidFilePath())
	if err != nil {
		return false, 0
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	if err != nil || pid <= 0 || pid == os.Getpid() {
		return false, 0
	}
	if isProcessAliveNative(pid) {
		return true, pid
	}
	return false, 0
}

func loadWatchdogConfig() WatchdogConfig {
	cfg := WatchdogConfig{
		Enabled:             true,
		AutoRestartOnCrash:  true,
		AutoRestartOnFreeze: false,
		FreezeTimeoutSec:    60,
	}
	if raw, err := os.ReadFile(watchdogConfigPath()); err == nil {
		_ = json.Unmarshal(raw, &cfg)
	}
	if cfg.FreezeTimeoutSec < 25 {
		cfg.FreezeTimeoutSec = 60
	}
	if cfg.FreezeTimeoutSec > 180 {
		cfg.FreezeTimeoutSec = 180
	}
	wdMu.Lock()
	wdConfig = cfg
	wdMu.Unlock()
	return cfg
}

func saveWatchdogConfig(cfg WatchdogConfig) {
	if cfg.FreezeTimeoutSec < 10 {
		cfg.FreezeTimeoutSec = 10
	}
	if cfg.FreezeTimeoutSec > 120 {
		cfg.FreezeTimeoutSec = 120
	}
	wdMu.Lock()
	wdConfig = cfg
	wdMu.Unlock()
	if raw, err := json.MarshalIndent(cfg, "", "  "); err == nil {
		_ = os.WriteFile(watchdogConfigPath(), raw, 0o600)
	}
}

func readWatchdogEvents() []WatchdogEvent {
	var events []WatchdogEvent
	if raw, err := os.ReadFile(watchdogLogPath()); err == nil {
		_ = json.Unmarshal(raw, &events)
	}
	if events == nil {
		events = []WatchdogEvent{}
	}
	return events
}

// AppendWatchdogEvent persists a diagnostic event (capped at 25 entries).
func AppendWatchdogEvent(kind, detail string, pid int) {
	events := readWatchdogEvents()
	events = append([]WatchdogEvent{{
		Timestamp: time.Now().Format("2006-01-02 15:04:05"),
		Kind:      kind,
		Detail:    detail,
		PID:       pid,
	}}, events...)
	if len(events) > 25 {
		events = events[:25]
	}
	if raw, err := json.MarshalIndent(events, "", "  "); err == nil {
		_ = os.WriteFile(watchdogLogPath(), raw, 0o600)
	}
}

// RecordUIHeartbeat refreshes the last-seen UI heartbeat timestamp.
func RecordUIHeartbeat() {
	atomic.StoreInt64(&wdLastHeartbeatMs, time.Now().UnixMilli())
	atomic.StoreInt32(&wdUISeenOnce, 1)
}

// MarkCleanShutdown signals the companion Watchdog that the user intentionally exited Luma OS.
func MarkCleanShutdown() {
	if !atomic.CompareAndSwapInt32(&wdCleanExitSet, 1, 1) {
		atomic.StoreInt32(&wdCleanExitSet, 1)
	}
	pid := os.Getpid()
	_ = os.WriteFile(watchdogCleanExitFlagPath(pid), []byte(strconv.FormatInt(time.Now().Unix(), 10)), 0o600)
}

// SetWatchdogRecovered marks that this instance was started by the Watchdog after a crash/freeze.
func SetWatchdogRecovered(v bool) {
	wdMu.Lock()
	wdRecoveredFlag = v
	wdMu.Unlock()
}

// GetWatchdogStatus returns live supervisor telemetry for Settings UI & Diagnostics.
func GetWatchdogStatus() WatchdogStatus {
	cfg := loadWatchdogConfig()
	wdMu.RLock()
	monPID := wdMonitorPID
	rec := wdRecoveredFlag
	wdMu.RUnlock()

	lastHB := atomic.LoadInt64(&wdLastHeartbeatMs)
	agoMs := int64(0)
	uiAlive := true
	if lastHB > 0 {
		agoMs = time.Now().UnixMilli() - lastHB
		if agoMs > int64(cfg.FreezeTimeoutSec)*1000 {
			uiAlive = false
		}
	} else {
		agoMs = time.Now().UnixMilli() - wdBootTimeMs
	}

	events := readWatchdogEvents()
	restarts := 0
	for _, ev := range events {
		if ev.Kind == "crash_restart" || ev.Kind == "freeze_restart" {
			restarts++
		}
	}

	active := monPID > 0 && isProcessAliveNative(monPID)
	return WatchdogStatus{
		OK:               true,
		Active:           active,
		MonitorPID:       monPID,
		MainPID:          os.Getpid(),
		RecoveredSession: rec,
		LastHeartbeatAgo: agoMs,
		UIAlive:          uiAlive,
		RestartCount:     restarts,
		Config:           cfg,
		RecentEvents:     events,
	}
}

// StartCompanionWatchdog launches the hidden background Go Watchdog process monitoring this shell PID.
func StartCompanionWatchdog(httpPort int, headless bool) {
	cfg := loadWatchdogConfig()
	if headless || !cfg.Enabled {
		return
	}
	// Singleton guard: NEVER spawn a second Watchdog supervisor if one is already alive!
	if running, existPID := isWatchdogSupervisorAlreadyRunning(); running {
		wdMu.Lock()
		wdMonitorPID = existPID
		wdMu.Unlock()
		return
	}
	exePath, err := os.Executable()
	if err != nil || strings.TrimSpace(exePath) == "" {
		return
	}
	// Clean any stale clean-exit flag for this PID before launching monitor
	_ = os.Remove(watchdogCleanExitFlagPath(os.Getpid()))
	atomic.StoreInt64(&wdLastHeartbeatMs, time.Now().UnixMilli())

	pid, err := spawnDetachedWatchdogNative(exePath, os.Getpid(), httpPort)
	if err == nil && pid > 0 {
		wdMu.Lock()
		wdMonitorPID = pid
		wdMu.Unlock()
	}
}

// RunWatchdogMonitorLoop executes when the binary is launched with `-watchdog-monitor`.
// It monitors targetPID & httpPort and safely restarts Luma OS within 1–2 seconds on crash.
func RunWatchdogMonitorLoop(targetPID int, httpPort int, exePath string) {
	if targetPID <= 0 || strings.TrimSpace(exePath) == "" {
		return
	}
	// Singleton supervisor lock: exit immediately if another Watchdog supervisor is already active!
	if running, _ := isWatchdogSupervisorAlreadyRunning(); running {
		return
	}
	myPID := os.Getpid()
	_ = os.WriteFile(watchdogPidFilePath(), []byte(strconv.Itoa(myPID)), 0o600)
	defer func() {
		if raw, err := os.ReadFile(watchdogPidFilePath()); err == nil && strings.TrimSpace(string(raw)) == strconv.Itoa(myPID) {
			_ = os.Remove(watchdogPidFilePath())
		}
	}()

	client := &http.Client{Timeout: 2500 * time.Millisecond}
	pingURL := fmt.Sprintf("http://127.0.0.1:%d/api/kernel/watchdog/ping", httpPort)

	var restartTimes []time.Time
	consecutivePingFail := 0
	lastTickWall := time.Now()
	curPID := targetPID

	for {
		time.Sleep(1500 * time.Millisecond)

		// Guard against PC sleep/hibernate wall-clock jumps so waking from sleep never falsely triggers a freeze restart!
		now := time.Now()
		if now.Sub(lastTickWall) > 10*time.Second {
			consecutivePingFail = 0
			lastTickWall = now
			continue
		}
		lastTickWall = now

		cfg := loadWatchdogConfig()
		if !cfg.Enabled {
			return
		}

		// Intentional user exit? Exit Watchdog cleanly!
		flagPath := watchdogCleanExitFlagPath(curPID)
		if _, err := os.Stat(flagPath); err == nil {
			_ = os.Remove(flagPath)
			return
		}

		alive := isProcessAliveNative(curPID)
		if !alive {
			// Check clean exit flag once more in case it was written milliseconds before exit
			time.Sleep(150 * time.Millisecond)
			if _, err := os.Stat(flagPath); err == nil {
				_ = os.Remove(flagPath)
				return
			}
			if !cfg.AutoRestartOnCrash {
				CleanupWinLockPolicy()
				RestoreWindowsTaskbarEmergency()
				return
			}

			// Crash-loop guard: max 4 automatic restarts in 90 seconds
			cutoff := time.Now().Add(-90 * time.Second)
			filtered := restartTimes[:0]
			for _, t := range restartTimes {
				if t.After(cutoff) {
					filtered = append(filtered, t)
				}
			}
			restartTimes = filtered
			if len(restartTimes) >= 4 {
				CleanupWinLockPolicy()
				RestoreWindowsTaskbarEmergency()
				AppendWatchdogEvent("crash_loop_halt", "Превышен лимит авто-перезапусков (4 за 90с), восстановлен стандартный рабочий стол Windows", curPID)
				return
			}

			// Safety first: restore Win+L policy and Windows Taskbar before relaunching
			CleanupWinLockPolicy()
			RestoreWindowsTaskbarEmergency()
			AppendWatchdogEvent("crash_restart", fmt.Sprintf("Процесс оболочки (PID %d) аварийно завершился — перезапуск за 1.2с", curPID), curPID)

			time.Sleep(1200 * time.Millisecond)
			newPID, err := spawnRecoveredShellNative(exePath)
			if err != nil || newPID <= 0 {
				return
			}
			restartTimes = append(restartTimes, time.Now())
			curPID = newPID
			consecutivePingFail = 0
			// Wait a few seconds for recovered instance to boot before polling pings
			time.Sleep(6 * time.Second)
			lastTickWall = time.Now()
			continue
		}

		// Process is alive -> check UI responsiveness if Freeze Auto-Restart is enabled
		if !cfg.AutoRestartOnFreeze || httpPort <= 0 {
			continue
		}
		resp, err := client.Get(pingURL)
		if err != nil {
			consecutivePingFail++
		} else {
			var payload struct {
				OK               bool  `json:"ok"`
				UISeen           bool  `json:"ui_seen"`
				LastHeartbeatAgo int64 `json:"last_heartbeat_ago_ms"`
			}
			_ = json.NewDecoder(resp.Body).Decode(&payload)
			_ = resp.Body.Close()

			freezeLimitMs := int64(cfg.FreezeTimeoutSec) * 1000
			if payload.OK && (!payload.UISeen || payload.LastHeartbeatAgo <= freezeLimitMs) {
				consecutivePingFail = 0
			} else {
				consecutivePingFail++
			}
		}

		// Require 4 consecutive unhealthy checks (~6s sustained after freeze timeout) to avoid false positives
		if consecutivePingFail >= 4 {
			CleanupWinLockPolicy()
			RestoreWindowsTaskbarEmergency()
			AppendWatchdogEvent("freeze_restart", fmt.Sprintf("Обнаружено зависание интерфейса (PID %d) — безопасный перезапуск оболочки", curPID), curPID)
			terminateHungProcessNative(curPID)
			time.Sleep(1200 * time.Millisecond)
			newPID, err := spawnRecoveredShellNative(exePath)
			if err != nil || newPID <= 0 {
				return
			}
			restartTimes = append(restartTimes, time.Now())
			curPID = newPID
			consecutivePingFail = 0
			time.Sleep(6 * time.Second)
			lastTickWall = time.Now()
		}
	}
}

// RegisterWatchdogRoutes mounts Watchdog heartbeat, status, config, and safe restart endpoints.
func RegisterWatchdogRoutes(mux *http.ServeMux, onTriggerSafeRestart func()) {
	mux.HandleFunc("/api/kernel/watchdog/ping", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		lastHB := atomic.LoadInt64(&wdLastHeartbeatMs)
		ago := int64(0)
		if lastHB > 0 {
			ago = time.Now().UnixMilli() - lastHB
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                    true,
			"pid":                   os.Getpid(),
			"ui_seen":               atomic.LoadInt32(&wdUISeenOnce) == 1,
			"last_heartbeat_ago_ms": ago,
		})
	})

	mux.HandleFunc("/api/kernel/watchdog/heartbeat", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		RecordUIHeartbeat()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"ts_ms":   atomic.LoadInt64(&wdLastHeartbeatMs),
			"pid":     os.Getpid(),
			"monitor": GetWatchdogStatus().Active,
		})
	})

	mux.HandleFunc("/api/kernel/watchdog/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(GetWatchdogStatus())
	})

	mux.HandleFunc("/api/kernel/watchdog/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			_ = json.NewEncoder(w).Encode(GetWatchdogStatus())
			return
		}
		cfg := loadWatchdogConfig()
		var req struct {
			Enabled             *bool `json:"enabled"`
			AutoRestartOnCrash  *bool `json:"auto_restart_on_crash"`
			AutoRestartOnFreeze *bool `json:"auto_restart_on_freeze"`
			FreezeTimeoutSec    *int  `json:"freeze_timeout_sec"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		if req.Enabled != nil {
			cfg.Enabled = *req.Enabled
		}
		if req.AutoRestartOnCrash != nil {
			cfg.AutoRestartOnCrash = *req.AutoRestartOnCrash
		}
		if req.AutoRestartOnFreeze != nil {
			cfg.AutoRestartOnFreeze = *req.AutoRestartOnFreeze
		}
		if req.FreezeTimeoutSec != nil {
			cfg.FreezeTimeoutSec = *req.FreezeTimeoutSec
		}
		saveWatchdogConfig(cfg)
		_ = json.NewEncoder(w).Encode(GetWatchdogStatus())
	})

	mux.HandleFunc("/api/kernel/watchdog/restart", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "POST required"})
			return
		}
		AppendWatchdogEvent("manual_restart", "Запрошен безопасный перезапуск оболочки Luma OS", os.Getpid())
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"message": "Оболочка Luma OS безопасно перезапускается...",
		})
		if onTriggerSafeRestart != nil {
			go func() {
				time.Sleep(250 * time.Millisecond)
				onTriggerSafeRestart()
			}()
		}
	})
}
