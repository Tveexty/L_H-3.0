package core

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// ==================== 1. ETERNAL VERSION-INDEPENDENT STATE STORE ====================
// Persists desktop widgets, shortcuts, universal folders, apps, themes, wallpapers,
// language, and settings in %APPDATA%/LumaOS/luma_permanent_state.json (+ .bak backup)
// so upgrading to any future Luma OS version or clearing WebView2 cache NEVER loses data!

type EternalStateStore struct {
	mu             sync.RWMutex
	dir            string
	filePath       string
	bakPath        string
	preUpgradePath string
	data           map[string]json.RawMessage
}

func resolveEternalLumaDir() string {
	cfg, err := os.UserConfigDir()
	if err != nil || cfg == "" {
		cfg = os.TempDir()
	}
	dir := filepath.Join(cfg, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return dir
}

func NewEternalStateStore() *EternalStateStore {
	dir := resolveEternalLumaDir()
	s := &EternalStateStore{
		dir:            dir,
		filePath:       filepath.Join(dir, "luma_permanent_state.json"),
		bakPath:        filepath.Join(dir, "luma_permanent_state.bak.json"),
		preUpgradePath: filepath.Join(dir, "luma_permanent_state.pre_upgrade.json"),
		data:           make(map[string]json.RawMessage),
	}
	s.loadFromDisk()
	return s
}

func extractShellUpdatedAt(raw json.RawMessage) int64 {
	if len(raw) < 2 {
		return 0
	}
	var meta struct {
		UpdatedAt int64 `json:"updated_at"`
	}
	if json.Unmarshal(raw, &meta) == nil {
		return meta.UpdatedAt
	}
	return 0
}

func isDefaultBootShellState(raw json.RawMessage) bool {
	if len(raw) < 2 {
		return false
	}
	var meta struct {
		IsDefaultBoot bool `json:"is_default_boot"`
	}
	return json.Unmarshal(raw, &meta) == nil && meta.IsDefaultBoot
}

func parseStateFile(path string) map[string]json.RawMessage {
	raw, err := os.ReadFile(path)
	if err != nil || len(raw) < 2 {
		return nil
	}
	var parsed map[string]json.RawMessage
	if json.Unmarshal(raw, &parsed) == nil && len(parsed) > 0 {
		return parsed
	}
	return nil
}

func (s *EternalStateStore) loadFromDisk() {
	s.mu.Lock()
	defer s.mu.Unlock()

	primary := parseStateFile(s.filePath)
	bak := parseStateFile(s.bakPath)
	pre := parseStateFile(s.preUpgradePath)

	chosen := primary
	if chosen == nil {
		chosen = bak
	}
	if chosen == nil {
		chosen = pre
	}
	if chosen == nil {
		return
	}

	// Self-healing merge: if primary lost local_storage_mirror or shell_state during an older update race,
	// recover missing user branches automatically from rolling .bak or .pre_upgrade!
	for _, fallback := range []map[string]json.RawMessage{bak, pre} {
		if fallback == nil {
			continue
		}
		if _, hasMirror := chosen["local_storage_mirror"]; !hasMirror {
			if m, ok := fallback["local_storage_mirror"]; ok && len(m) > 2 {
				chosen["local_storage_mirror"] = m
			}
		}
		if _, hasShell := chosen["shell_state"]; !hasShell {
			if sh, ok := fallback["shell_state"]; ok && len(sh) > 2 {
				chosen["shell_state"] = sh
			}
		}
	}

	s.data = chosen

	// Keep a rolling pre-upgrade safety copy whenever valid user settings exist on disk
	if len(s.data) > 0 {
		if raw, err := json.MarshalIndent(s.data, "", "  "); err == nil && len(raw) > 2 {
			if existingPre, errPre := os.ReadFile(s.preUpgradePath); errPre != nil || len(raw) >= len(existingPre) {
				_ = os.WriteFile(s.preUpgradePath, raw, 0o600)
			}
		}
	}
}

func (s *EternalStateStore) GetAll() map[string]json.RawMessage {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make(map[string]json.RawMessage, len(s.data))
	for k, v := range s.data {
		out[k] = v
	}
	return out
}

func (s *EternalStateStore) MergeAndSave(patch map[string]json.RawMessage) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	forceReset := false
	if rawForce, ok := patch["force_reset"]; ok {
		var b bool
		if json.Unmarshal(rawForce, &b) == nil && b {
			forceReset = true
		}
	}

	for k, v := range patch {
		if k == "force_reset" || len(v) == 0 || string(v) == "null" {
			continue
		}

		// Per-key deep merge for local_storage_mirror so partial updates NEVER erase other saved settings
		if k == "local_storage_mirror" && !forceReset {
			var incoming map[string]json.RawMessage
			if json.Unmarshal(v, &incoming) == nil && incoming != nil {
				merged := make(map[string]json.RawMessage)
				if existingRaw, exists := s.data[k]; exists && len(existingRaw) > 2 {
					_ = json.Unmarshal(existingRaw, &merged)
				}
				for mk, mv := range incoming {
					if len(mv) == 0 || string(mv) == "null" {
						delete(merged, mk)
					} else {
						merged[mk] = mv
					}
				}
				if encoded, err := json.Marshal(merged); err == nil {
					s.data[k] = encoded
				}
				continue
			}
		}

		// Anti-wipe guard for shell_state: never let an older or unhydrated default boot overwrite newer saved user settings!
		if k == "shell_state" && !forceReset {
			if existingRaw, exists := s.data[k]; exists && len(existingRaw) > 2 {
				if isDefaultBootShellState(v) {
					continue
				}
				existingTs := extractShellUpdatedAt(existingRaw)
				incomingTs := extractShellUpdatedAt(v)
				if existingTs > 0 && incomingTs > 0 && incomingTs < existingTs {
					continue
				}
			}
		}

		s.data[k] = v
	}

	raw, err := json.MarshalIndent(s.data, "", "  ")
	if err != nil {
		return err
	}
	// Preserve previous good file as rolling .bak before atomic swap
	if existing, err := os.ReadFile(s.filePath); err == nil && len(existing) > 2 {
		_ = os.WriteFile(s.bakPath, existing, 0o600)
	}
	tmp := s.filePath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.filePath)
}

// ==================== 2. BATTERY ANALYTICS & SCREEN-ON TIME TRACKER ====================

type BatteryHistoryPoint struct {
	Timestamp int64  `json:"ts"`
	Label     string `json:"label"`
	Percent   int    `json:"percent"`
	Charging  bool   `json:"charging"`
}

type ScreenTimeDay struct {
	Date    string `json:"date"`    // YYYY-MM-DD
	Weekday string `json:"weekday"` // Mon/Tue/...
	Minutes int    `json:"minutes"`
}

type BatteryAnalyticsDisk struct {
	History     []BatteryHistoryPoint `json:"history"`
	ScreenDays  []ScreenTimeDay       `json:"screen_days"`
	LastUpdated int64                 `json:"last_updated"`
}

type BatteryTracker struct {
	mu       sync.RWMutex
	filePath string
	disk     BatteryAnalyticsDisk
	probe    *platformProbe
}

func NewBatteryTracker(probe *platformProbe) *BatteryTracker {
	dir := resolveEternalLumaDir()
	bt := &BatteryTracker{
		filePath: filepath.Join(dir, "battery_history.json"),
		probe:    probe,
	}
	bt.load()
	bt.recordSample()
	go bt.loop()
	return bt
}

func (b *BatteryTracker) load() {
	b.mu.Lock()
	defer b.mu.Unlock()
	raw, err := os.ReadFile(b.filePath)
	if err == nil {
		_ = json.Unmarshal(raw, &b.disk)
	}
	if b.disk.History == nil {
		b.disk.History = []BatteryHistoryPoint{}
	}
	if b.disk.ScreenDays == nil {
		b.disk.ScreenDays = []ScreenTimeDay{}
	}
}

func (b *BatteryTracker) saveLocked() {
	raw, err := json.Marshal(b.disk)
	if err == nil {
		_ = os.WriteFile(b.filePath, raw, 0o600)
	}
}

func (b *BatteryTracker) loop() {
	defer func() { _ = recover() }()
	ticker := time.NewTicker(60 * time.Second)
	defer ticker.Stop()
	for range ticker.C {
		func() {
			defer func() { _ = recover() }()
			b.recordSample()
		}()
	}
}

func (b *BatteryTracker) recordSample() {
	if b.probe == nil {
		return
	}
	snap := b.probe.Collect(LocationInfo{})
	now := time.Now()
	today := now.Format("2006-01-02")
	wd := now.Format("Mon")

	b.mu.Lock()
	defer b.mu.Unlock()

	pt := BatteryHistoryPoint{
		Timestamp: now.Unix(),
		Label:     now.Format("15:04"),
		Percent:   snap.BatteryPercent,
		Charging:  snap.BatteryCharging,
	}
	// Append if last point is > 2 min old or changed
	n := len(b.disk.History)
	if n == 0 || now.Unix()-b.disk.History[n-1].Timestamp >= 120 || b.disk.History[n-1].Percent != pt.Percent || b.disk.History[n-1].Charging != pt.Charging {
		b.disk.History = append(b.disk.History, pt)
		// Keep last 288 samples (~24 hours at 5-min / 1-min granularity)
		if len(b.disk.History) > 288 {
			b.disk.History = b.disk.History[len(b.disk.History)-288:]
		}
	}

	// Track real screen-on minutes for today
	found := false
	for i := range b.disk.ScreenDays {
		if b.disk.ScreenDays[i].Date == today {
			if now.Unix()-b.disk.LastUpdated >= 50 {
				b.disk.ScreenDays[i].Minutes++
			}
			found = true
			break
		}
	}
	if !found {
		b.disk.ScreenDays = append(b.disk.ScreenDays, ScreenTimeDay{
			Date:    today,
			Weekday: wd,
			Minutes: 1,
		})
		if len(b.disk.ScreenDays) > 7 {
			b.disk.ScreenDays = b.disk.ScreenDays[len(b.disk.ScreenDays)-7:]
		}
	}
	b.disk.LastUpdated = now.Unix()
	b.saveLocked()
}

func (b *BatteryTracker) Report() map[string]interface{} {
	details := BatteryHardwareDetails{
		Present:               false,
		Percent:               100,
		Charging:              true,
		HealthPercent:         100,
		DesignCapacityMWh:     0,
		FullChargeCapacityMWh: 0,
		CycleCount:            0,
		PowerWatts:            0,
		VoltageMV:             0,
		EstimatedMinutes:      0,
		StatusText:            "Питание от сети",
		Chemistry:             "Li-Ion",
	}
	if b.probe != nil {
		details = b.probe.GetBatteryDetails()
	}

	b.mu.RLock()
	hist := make([]BatteryHistoryPoint, len(b.disk.History))
	copy(hist, b.disk.History)
	days := make([]ScreenTimeDay, len(b.disk.ScreenDays))
	copy(days, b.disk.ScreenDays)
	b.mu.RUnlock()

	today := time.Now().Format("2006-01-02")
	todayMin := 0
	for _, d := range days {
		if d.Date == today {
			todayMin = d.Minutes
		}
	}

	return map[string]interface{}{
		"ok":                   true,
		"details":              details,
		"history":              hist,
		"screen_time_today_min": todayMin,
		"screen_time_7d":       days,
	}
}
