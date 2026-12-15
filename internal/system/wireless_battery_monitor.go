package system

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS BETA H26.12.5: WIRELESS DEVICE BATTERY MONITOR ENGINE ====================
// Inspired by ZGMFX01A/Wireless-Device-Battery-Monitor:
// - Unified 2.4 GHz USB HID + Bluetooth + BLE battery monitoring with honest "Unknown" state (never fakes 0%)
// - Anomaly filtering ("Прежние показания" / Held readings) preventing false jumps/0% drops on waking radios
// - Recognition Modes: Normal (verified rules), Compatible (shared 2.4G receivers), Probe Unknown (read-only opt-in)
// - Persistent Daily JSONL Battery History (hid-YYYY-MM-DD.jsonl / bt-YYYY-MM-DD.jsonl) with gap detection & retention
// - Per-device custom alias, custom icon (6 categories), custom accent color (#RRGGBB), and taskbar pinning
// - Taskbar indicator styles (capsule / vertical / number / circle), display priority, layout & low-battery hysteresis
// - Privacy-redacted 1-click Diagnostics report (zero serial numbers, zero MAC addresses, zero local paths)

type RawWirelessBatterySample struct {
	ID                 string `json:"id,omitempty"`
	Name               string `json:"name"`
	DeviceType         string `json:"device_type"` // mouse | keyboard | headphones | gamepad | watch | phone | other
	BatteryPercent     int    `json:"battery_percent"`
	ChargingState      string `json:"charging_state,omitempty"` // discharging | charging | full | unknown
	Connected          bool   `json:"connected"`
	Transport          string `json:"transport"`
	Source             string `json:"source"`
	VendorID           string `json:"vendor_id,omitempty"`
	ProductID          string `json:"product_id,omitempty"`
	Manufacturer       string `json:"manufacturer,omitempty"`
	IsMouse            bool   `json:"is_mouse,omitempty"`
	CompatibleInferred bool   `json:"compatible_inferred,omitempty"`
}

type WirelessDeviceOverride struct {
	Alias         string `json:"alias,omitempty"`
	CustomIcon    string `json:"custom_icon,omitempty"`  // mouse | keyboard | headset | gamepad | bluetooth | receiver24g
	CustomColor   string `json:"custom_color,omitempty"` // #RRGGBB
	TaskbarPinned bool   `json:"taskbar_pinned"`
	Hidden        bool   `json:"hidden,omitempty"`
}

type WirelessMonitorPrefs struct {
	IndicatorStyle       string                            `json:"indicator_style"`        // capsule | vertical | number | circle
	DisplayPriority      string                            `json:"display_priority"`       // mouse | keyboard | bluetooth | headset | lowest
	TaskbarLayout        string                            `json:"taskbar_layout"`         // inline | stacked
	TaskbarPosition      string                            `json:"taskbar_position"`       // tray_left | taskbar_left
	RecognitionMode      string                            `json:"recognition_mode"`       // normal | compatible
	ProbeUnknownDevices  bool                              `json:"probe_unknown_devices"`  // experimental read-only probe inside compatible mode
	PollIntervalSecs     int                               `json:"poll_interval_secs"`     // 5, 10, 15, 30, 60, 120, 300
	RescanIntervalSecs   int                               `json:"rescan_interval_secs"`   // 0, 60, 180, 300, 600, 1800
	LowBatteryThreshold  int                               `json:"low_battery_threshold"`  // 0 (off), 10..50
	HistoryRetentionDays int                               `json:"history_retention_days"` // 1..30
	ShowFloatingPill     bool                              `json:"show_floating_pill"`
	ShowTaskbarWidget    bool                              `json:"show_taskbar_widget"`
	DeviceOverrides      map[string]WirelessDeviceOverride `json:"device_overrides"`
}

type WirelessMonitorDevice struct {
	ID                 string `json:"id"`
	RawName            string `json:"raw_name"`
	DisplayName        string `json:"display_name"`
	Alias              string `json:"alias,omitempty"`
	Category           string `json:"category"` // mouse | keyboard | headset | gamepad | bluetooth | receiver24g
	Icon               string `json:"icon"`     // resolved icon (custom or category)
	CustomIcon         string `json:"custom_icon,omitempty"`
	CustomColor        string `json:"custom_color,omitempty"`
	Connection         string `json:"connection"` // 2.4GHz | Bluetooth | Bluetooth LE | USB
	Transport          string `json:"transport"`
	Source             string `json:"source"`
	VendorID           string `json:"vendor_id,omitempty"`
	ProductID          string `json:"product_id,omitempty"`
	Manufacturer       string `json:"manufacturer,omitempty"`
	Percentage         int    `json:"percentage"` // -1 when unknown (NEVER faked as 0%)
	PercentageKnown    bool   `json:"percentage_known"`
	ChargingState      string `json:"charging_state"` // discharging | charging | full | unknown
	Online             bool   `json:"online"`
	Held               bool   `json:"held"` // "Прежние показания" (anomaly filtered)
	HeldReason         string `json:"held_reason,omitempty"`
	CompatibleInferred bool   `json:"compatible_inferred,omitempty"`
	TaskbarPinned      bool   `json:"taskbar_pinned"`
	LowAlertActive     bool   `json:"low_alert_active"`
	LastUpdatedAt      string `json:"last_updated_at"`
	LastReliableAt     string `json:"last_reliable_at,omitempty"`
}

type WirelessHistoryPoint struct {
	Ts       int64  `json:"ts"`
	DeviceID string `json:"device_id"`
	Pct      int    `json:"pct"`
	Charging bool   `json:"charging"`
	Online   bool   `json:"online"`
	Gap      bool   `json:"gap,omitempty"`
}

type WirelessLowBatteryAlert struct {
	DeviceID    string `json:"device_id"`
	DisplayName string `json:"display_name"`
	Percentage  int    `json:"percentage"`
	Threshold   int    `json:"threshold"`
	TriggeredAt string `json:"triggered_at"`
}

type wirelessDeviceState struct {
	dev              WirelessMonitorDevice
	lastReliablePct  int
	lastReliableTime time.Time
	lastSeenTime     time.Time
	suspectPct       int
	suspectCount     int
	lastHistoryTs    time.Time
	lastHistoryPct   int
	lastHistoryChg   bool
	lastHistoryOn    bool
	lowAlertNotified bool
}

type WirelessBatteryMonitor struct {
	mu           sync.RWMutex
	dataDir      string
	prefsPath    string
	historyDir   string
	prefs        WirelessMonitorPrefs
	devices      map[string]*wirelessDeviceState
	order        []string
	pendingAlert []WirelessLowBatteryAlert
	probeFn      func(force bool, mode string, probeUnknown bool) []RawWirelessBatterySample
	lastPollAt   time.Time
	lastRescanAt time.Time
	stopCh       chan struct{}
}

var (
	reValidHexColor = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
	reSafeSlug      = regexp.MustCompile(`[^a-z0-9]+`)
	reMacRedact     = regexp.MustCompile(`(?i)([0-9a-f]{2}[:-]){5}[0-9a-f]{2}`)
)

func defaultWirelessMonitorPrefs() WirelessMonitorPrefs {
	return WirelessMonitorPrefs{
		IndicatorStyle:       "capsule",
		DisplayPriority:      "lowest",
		TaskbarLayout:        "inline",
		TaskbarPosition:      "tray_left",
		RecognitionMode:      "normal",
		ProbeUnknownDevices:  false,
		PollIntervalSecs:     30,
		RescanIntervalSecs:   300,
		LowBatteryThreshold:  20,
		HistoryRetentionDays: 7,
		ShowFloatingPill:     true,
		ShowTaskbarWidget:    true,
		DeviceOverrides:      map[string]WirelessDeviceOverride{},
	}
}

func resolveMonitorDataDir() string {
	if base, err := os.UserConfigDir(); err == nil && base != "" {
		return filepath.Join(base, "LumaOS", "wireless_battery_monitor")
	}
	return filepath.Join(os.TempDir(), "luma_wireless_battery_monitor")
}

func NewWirelessBatteryMonitor(probeFn func(force bool, mode string, probeUnknown bool) []RawWirelessBatterySample) *WirelessBatteryMonitor {
	dir := resolveMonitorDataDir()
	_ = os.MkdirAll(filepath.Join(dir, "battery-history"), 0o700)
	m := &WirelessBatteryMonitor{
		dataDir:    dir,
		prefsPath:  filepath.Join(dir, "wireless_battery_monitor.json"),
		historyDir: filepath.Join(dir, "battery-history"),
		prefs:      defaultWirelessMonitorPrefs(),
		devices:    map[string]*wirelessDeviceState{},
		order:      []string{},
		probeFn:    probeFn,
		stopCh:     make(chan struct{}),
	}
	m.loadPrefsLocked()
	// Start gentle background poll/history goroutine
	go m.backgroundLoop()
	return m
}

func (m *WirelessBatteryMonitor) loadPrefsLocked() {
	raw, err := os.ReadFile(m.prefsPath)
	if err != nil {
		return
	}
	var p WirelessMonitorPrefs
	if err := json.Unmarshal(raw, &p); err != nil {
		return
	}
	m.prefs = sanitizeWirelessPrefs(p)
}

func (m *WirelessBatteryMonitor) savePrefsLocked() {
	data, err := json.MarshalIndent(m.prefs, "", "  ")
	if err != nil {
		return
	}
	_ = os.MkdirAll(m.dataDir, 0o700)
	_ = os.WriteFile(m.prefsPath, data, 0o600)
}

func sanitizeWirelessPrefs(p WirelessMonitorPrefs) WirelessMonitorPrefs {
	def := defaultWirelessMonitorPrefs()
	switch p.IndicatorStyle {
	case "capsule", "vertical", "number", "circle":
	default:
		p.IndicatorStyle = def.IndicatorStyle
	}
	switch p.DisplayPriority {
	case "mouse", "keyboard", "bluetooth", "headset", "lowest":
	default:
		p.DisplayPriority = def.DisplayPriority
	}
	switch p.TaskbarLayout {
	case "inline", "stacked":
	default:
		p.TaskbarLayout = def.TaskbarLayout
	}
	switch p.TaskbarPosition {
	case "tray_left", "taskbar_left":
	default:
		p.TaskbarPosition = def.TaskbarPosition
	}
	switch p.RecognitionMode {
	case "normal", "compatible":
	default:
		p.RecognitionMode = def.RecognitionMode
	}
	if p.RecognitionMode != "compatible" {
		p.ProbeUnknownDevices = false
	}
	validPolls := map[int]bool{5: true, 10: true, 15: true, 30: true, 60: true, 120: true, 300: true}
	if !validPolls[p.PollIntervalSecs] {
		p.PollIntervalSecs = def.PollIntervalSecs
	}
	validRescans := map[int]bool{0: true, 60: true, 180: true, 300: true, 600: true, 1800: true}
	if !validRescans[p.RescanIntervalSecs] {
		p.RescanIntervalSecs = def.RescanIntervalSecs
	}
	if p.LowBatteryThreshold < 0 {
		p.LowBatteryThreshold = 0
	} else if p.LowBatteryThreshold > 50 {
		p.LowBatteryThreshold = 50
	}
	if p.HistoryRetentionDays < 1 || p.HistoryRetentionDays > 30 {
		p.HistoryRetentionDays = def.HistoryRetentionDays
	}
	if p.DeviceOverrides == nil {
		p.DeviceOverrides = map[string]WirelessDeviceOverride{}
	}
	return p
}

func makeStableWirelessID(s RawWirelessBatterySample) string {
	if id := strings.TrimSpace(s.ID); id != "" {
		return id
	}
	slug := strings.Trim(reSafeSlug.ReplaceAllString(strings.ToLower(strings.TrimSpace(s.Name)), "_"), "_")
	if slug == "" {
		slug = "device"
	}
	lowTr := strings.ToLower(s.Transport)
	if strings.Contains(lowTr, "bluetooth") || strings.Contains(lowTr, "ble") {
		return "bt:" + slug
	}
	if s.VendorID != "" && s.ProductID != "" {
		return fmt.Sprintf("hid:%s:%s:%s", strings.ToLower(s.VendorID), strings.ToLower(s.ProductID), slug)
	}
	return "hid:" + slug
}

func mapCategoryAndIcon(s RawWirelessBatterySample) string {
	switch strings.ToLower(strings.TrimSpace(s.DeviceType)) {
	case "mouse":
		return "mouse"
	case "keyboard":
		return "keyboard"
	case "headphones", "headset", "audio":
		return "headset"
	case "gamepad", "controller":
		return "gamepad"
	}
	if s.IsMouse {
		return "mouse"
	}
	lowTr := strings.ToLower(s.Transport)
	if strings.Contains(lowTr, "bluetooth") || strings.Contains(lowTr, "ble") {
		return "bluetooth"
	}
	return "receiver24g"
}

func normalizeConnectionLabel(transport string) string {
	low := strings.ToLower(transport)
	switch {
	case strings.Contains(low, "ble") || strings.Contains(low, "bluetooth le"):
		return "Bluetooth LE"
	case strings.Contains(low, "bluetooth"):
		return "Bluetooth"
	case strings.Contains(low, "2.4") || strings.Contains(low, "радио"):
		return "2.4GHz"
	case strings.Contains(low, "usb"):
		return "USB"
	default:
		if strings.TrimSpace(transport) != "" {
			return transport
		}
		return "2.4GHz"
	}
}

func (m *WirelessBatteryMonitor) backgroundLoop() {
	// Initial quick warm-up after boot
	time.Sleep(4 * time.Second)
	m.PollNow(false, false)

	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-m.stopCh:
			return
		case <-ticker.C:
			m.mu.RLock()
			pollEvery := time.Duration(m.prefs.PollIntervalSecs) * time.Second
			rescanEvery := time.Duration(m.prefs.RescanIntervalSecs) * time.Second
			lastPoll := m.lastPollAt
			lastRescan := m.lastRescanAt
			m.mu.RUnlock()

			now := time.Now()
			needRescan := rescanEvery > 0 && now.Sub(lastRescan) >= rescanEvery
			needPoll := now.Sub(lastPoll) >= pollEvery
			if needRescan || needPoll {
				m.PollNow(needRescan, needRescan)
			}
		}
	}
}

func (m *WirelessBatteryMonitor) PollNow(forceRefresh bool, isRescan bool) []WirelessMonitorDevice {
	m.mu.RLock()
	mode := m.prefs.RecognitionMode
	probeUnknown := m.prefs.ProbeUnknownDevices && mode == "compatible"
	probeFn := m.probeFn
	m.mu.RUnlock()

	var raw []RawWirelessBatterySample
	if probeFn != nil {
		raw = probeFn(forceRefresh || isRescan, mode, probeUnknown)
	}

	now := time.Now()
	nowStr := now.Format("15:04:05")

	m.mu.Lock()
	defer m.mu.Unlock()

	m.lastPollAt = now
	if isRescan || m.lastRescanAt.IsZero() {
		m.lastRescanAt = now
	}

	seenNow := make(map[string]bool, len(raw))
	for _, sample := range raw {
		if strings.TrimSpace(sample.Name) == "" {
			continue
		}
		id := makeStableWirelessID(sample)
		seenNow[id] = true

		st, exists := m.devices[id]
		if !exists {
			st = &wirelessDeviceState{
				lastReliablePct: -1,
				suspectPct:      -1,
				lastHistoryPct:  -2,
			}
			m.devices[id] = st
			m.order = append(m.order, id)
		}

		ov := m.prefs.DeviceOverrides[id]
		cat := mapCategoryAndIcon(sample)
		icon := cat
		if ov.CustomIcon != "" {
			icon = ov.CustomIcon
		}
		dispName := sample.Name
		if strings.TrimSpace(ov.Alias) != "" {
			dispName = strings.TrimSpace(ov.Alias)
		}

		chgState := strings.ToLower(strings.TrimSpace(sample.ChargingState))
		if chgState != "charging" && chgState != "discharging" && chgState != "full" {
			if sample.BatteryPercent == 100 {
				chgState = "full"
			} else if sample.BatteryPercent >= 0 {
				chgState = "discharging"
			} else {
				chgState = "unknown"
			}
		}

		// Honest percentage & Anomaly Filtering ("Прежние показания" / Held reading):
		// Never turn unknown (-1) into 0%. Reject sudden implausible >35% drops/spikes on non-charging devices until confirmed!
		pct := sample.BatteryPercent
		if pct > 100 {
			pct = 100
		}
		pctKnown := pct >= 0 && pct <= 100
		held := false
		heldReason := ""

		if pctKnown {
			if st.lastReliablePct >= 0 && chgState != "charging" && now.Sub(st.lastReliableTime) < 6*time.Minute {
				diff := int(math.Abs(float64(pct - st.lastReliablePct)))
				suspiciousZero := pct == 0 && st.lastReliablePct >= 15
				if diff > 35 || suspiciousZero {
					if st.suspectPct >= 0 && int(math.Abs(float64(pct-st.suspectPct))) <= 5 {
						st.suspectCount++
					} else {
						st.suspectPct = pct
						st.suspectCount = 1
					}
					if st.suspectCount < 2 {
						// Hold previous reliable value until confirmed by a second consistent sample
						held = true
						heldReason = fmt.Sprintf("Скачок с %d%% до %d%% отфильтрован — удерживаются прежние показания", st.lastReliablePct, pct)
						pct = st.lastReliablePct
					} else {
						// Confirmed genuine change
						st.lastReliablePct = pct
						st.lastReliableTime = now
						st.suspectPct = -1
						st.suspectCount = 0
					}
				} else {
					st.lastReliablePct = pct
					st.lastReliableTime = now
					st.suspectPct = -1
					st.suspectCount = 0
				}
			} else {
				st.lastReliablePct = pct
				st.lastReliableTime = now
				st.suspectPct = -1
				st.suspectCount = 0
			}
		} else if st.lastReliablePct >= 0 && sample.Connected && now.Sub(st.lastReliableTime) < 30*time.Minute {
			// Device awake/connected but radio briefly returned unknown -> hold last reliable sample honestly!
			pct = st.lastReliablePct
			pctKnown = true
			held = true
			heldReason = "Устройство временно не ответило — показаны прежние надёжные показания"
		} else {
			pct = -1
			pctKnown = false
		}

		// Low-battery alert with hysteresis (notify once per discharge below threshold; never while charging/full)
		lowActive := false
		thresh := m.prefs.LowBatteryThreshold
		if thresh > 0 && pctKnown && sample.Connected && chgState != "charging" && chgState != "full" {
			if pct <= thresh {
				lowActive = true
				if !st.lowAlertNotified {
					st.lowAlertNotified = true
					m.pendingAlert = append(m.pendingAlert, WirelessLowBatteryAlert{
						DeviceID:    id,
						DisplayName: dispName,
						Percentage:  pct,
						Threshold:   thresh,
						TriggeredAt: nowStr,
					})
					if len(m.pendingAlert) > 12 {
						m.pendingAlert = m.pendingAlert[len(m.pendingAlert)-12:]
					}
				}
			} else if pct >= thresh+5 {
				st.lowAlertNotified = false
			}
		} else if chgState == "charging" || chgState == "full" {
			st.lowAlertNotified = false
		}

		lastRelStr := ""
		if !st.lastReliableTime.IsZero() {
			lastRelStr = st.lastReliableTime.Format("15:04:05")
		}

		st.lastSeenTime = now
		st.dev = WirelessMonitorDevice{
			ID:                 id,
			RawName:            sample.Name,
			DisplayName:        dispName,
			Alias:              strings.TrimSpace(ov.Alias),
			Category:           cat,
			Icon:               icon,
			CustomIcon:         ov.CustomIcon,
			CustomColor:        ov.CustomColor,
			Connection:         normalizeConnectionLabel(sample.Transport),
			Transport:          sample.Transport,
			Source:             sample.Source,
			VendorID:           sample.VendorID,
			ProductID:          sample.ProductID,
			Manufacturer:       sample.Manufacturer,
			Percentage:         pct,
			PercentageKnown:    pctKnown,
			ChargingState:      chgState,
			Online:             sample.Connected,
			Held:               held,
			HeldReason:         heldReason,
			CompatibleInferred: sample.CompatibleInferred,
			TaskbarPinned:      ov.TaskbarPinned,
			LowAlertActive:     lowActive,
			LastUpdatedAt:      nowStr,
			LastReliableAt:     lastRelStr,
		}

		// Record persistent JSONL history sample when meaningful change or every 5 min
		m.maybeAppendHistoryLocked(st, now)
	}

	// Mark previously seen devices that went offline / into sleep mode cleanly (keeping their last reliable %)
	for id, st := range m.devices {
		if seenNow[id] {
			continue
		}
		if st.dev.Online {
			st.dev.Online = false
			st.dev.Held = st.lastReliablePct >= 0
			if st.dev.Held {
				st.dev.HeldReason = "Устройство спит или отключено — показан последний известный заряд"
			}
			st.dev.LastUpdatedAt = nowStr
			m.maybeAppendHistoryLocked(st, now)
		}
	}

	return m.snapshotDevicesLocked()
}

func (m *WirelessBatteryMonitor) maybeAppendHistoryLocked(st *wirelessDeviceState, now time.Time) {
	if st == nil || (!st.dev.PercentageKnown && st.lastHistoryPct < 0) {
		return
	}
	isChg := st.dev.ChargingState == "charging"
	changed := st.dev.Percentage != st.lastHistoryPct || isChg != st.lastHistoryChg || st.dev.Online != st.lastHistoryOn
	elapsed := now.Sub(st.lastHistoryTs)
	if !changed && !st.lastHistoryTs.IsZero() && elapsed < 5*time.Minute {
		return
	}
	gapThreshold := time.Duration(m.prefs.PollIntervalSecs*6) * time.Second
	if gapThreshold < 15*time.Minute {
		gapThreshold = 15 * time.Minute
	}
	isGap := !st.lastHistoryTs.IsZero() && elapsed > gapThreshold

	pt := WirelessHistoryPoint{
		Ts:       now.Unix(),
		DeviceID: st.dev.ID,
		Pct:      st.dev.Percentage,
		Charging: isChg,
		Online:   st.dev.Online,
		Gap:      isGap,
	}
	prefix := "hid"
	if strings.HasPrefix(st.dev.ID, "bt:") {
		prefix = "bt"
	}
	dayFile := filepath.Join(m.historyDir, fmt.Sprintf("%s-%s.jsonl", prefix, now.Format("2006-01-02")))
	if line, err := json.Marshal(pt); err == nil {
		if f, err := os.OpenFile(dayFile, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600); err == nil {
			_, _ = f.Write(append(line, '\n'))
			_ = f.Close()
		}
	}
	st.lastHistoryTs = now
	st.lastHistoryPct = st.dev.Percentage
	st.lastHistoryChg = isChg
	st.lastHistoryOn = st.dev.Online

	m.pruneOldHistoryLocked(now)
}

func (m *WirelessBatteryMonitor) pruneOldHistoryLocked(now time.Time) {
	cutoff := now.AddDate(0, 0, -m.prefs.HistoryRetentionDays)
	entries, err := os.ReadDir(m.historyDir)
	if err != nil {
		return
	}
	for _, e := range entries {
		name := e.Name()
		if !strings.HasSuffix(name, ".jsonl") {
			continue
		}
		// Expected format: hid-YYYY-MM-DD.jsonl or bt-YYYY-MM-DD.jsonl
		base := strings.TrimSuffix(name, ".jsonl")
		parts := strings.SplitN(base, "-", 2)
		if len(parts) != 2 {
			continue
		}
		if day, err := time.Parse("2006-01-02", parts[1]); err == nil && day.Before(cutoff) {
			_ = os.Remove(filepath.Join(m.historyDir, name))
		}
	}
}

func (m *WirelessBatteryMonitor) snapshotDevicesLocked() []WirelessMonitorDevice {
	out := make([]WirelessMonitorDevice, 0, len(m.order))
	for _, id := range m.order {
		st, ok := m.devices[id]
		if !ok {
			continue
		}
		ov := m.prefs.DeviceOverrides[id]
		if ov.Hidden {
			continue
		}
		d := st.dev
		if strings.TrimSpace(ov.Alias) != "" {
			d.Alias = strings.TrimSpace(ov.Alias)
			d.DisplayName = d.Alias
		} else {
			d.Alias = ""
			d.DisplayName = d.RawName
		}
		if ov.CustomIcon != "" {
			d.CustomIcon = ov.CustomIcon
			d.Icon = ov.CustomIcon
		} else {
			d.CustomIcon = ""
			d.Icon = d.Category
		}
		d.CustomColor = ov.CustomColor
		d.TaskbarPinned = ov.TaskbarPinned
		out = append(out, d)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Online != out[j].Online {
			return out[i].Online
		}
		if out[i].TaskbarPinned != out[j].TaskbarPinned {
			return out[i].TaskbarPinned
		}
		if out[i].PercentageKnown != out[j].PercentageKnown {
			return out[i].PercentageKnown
		}
		return strings.ToLower(out[i].DisplayName) < strings.ToLower(out[j].DisplayName)
	})
	return out
}

func (m *WirelessBatteryMonitor) ReadHistory(deviceID string, days int) []WirelessHistoryPoint {
	if days < 1 {
		days = 1
	}
	if days > 30 {
		days = 30
	}
	m.mu.RLock()
	hDir := m.historyDir
	m.mu.RUnlock()

	now := time.Now()
	minTs := now.Add(-time.Duration(days) * 24 * time.Hour).Unix()
	prefixes := []string{"hid", "bt"}
	if strings.HasPrefix(deviceID, "bt:") {
		prefixes = []string{"bt"}
	} else if strings.HasPrefix(deviceID, "hid:") {
		prefixes = []string{"hid"}
	}

	points := make([]WirelessHistoryPoint, 0, 128)
	for d := days; d >= 0; d-- {
		dayStr := now.AddDate(0, 0, -d).Format("2006-01-02")
		for _, pref := range prefixes {
			fp := filepath.Join(hDir, fmt.Sprintf("%s-%s.jsonl", pref, dayStr))
			f, err := os.Open(fp)
			if err != nil {
				continue
			}
			sc := bufio.NewScanner(f)
			for sc.Scan() {
				var pt WirelessHistoryPoint
				if json.Unmarshal(sc.Bytes(), &pt) != nil {
					continue
				}
				if pt.Ts < minTs {
					continue
				}
				if deviceID != "" && pt.DeviceID != deviceID {
					continue
				}
				points = append(points, pt)
			}
			_ = f.Close()
		}
	}
	sort.Slice(points, func(i, j int) bool { return points[i].Ts < points[j].Ts })
	// Downsample cleanly if huge (> 360 points) while preserving gaps and endpoints
	if len(points) > 360 {
		step := len(points) / 360
		if step < 1 {
			step = 1
		}
		slim := make([]WirelessHistoryPoint, 0, 365)
		for i, pt := range points {
			if i == 0 || i == len(points)-1 || pt.Gap || i%step == 0 {
				slim = append(slim, pt)
			}
		}
		points = slim
	}
	return points
}

// BuildRedactedDiagnostics creates a privacy-safe support report matching Wireless-Device-Battery-Monitor:
// zero serial numbers, zero MAC addresses, zero local filesystem paths!
func (m *WirelessBatteryMonitor) BuildRedactedDiagnostics() string {
	devs := m.PollNow(true, false)
	m.mu.RLock()
	prefs := m.prefs
	entries, _ := os.ReadDir(m.historyDir)
	m.mu.RUnlock()

	var b strings.Builder
	b.WriteString("# Luma OS Wireless Device Battery Monitor — Diagnostics (Redacted)\n")
	b.WriteString(fmt.Sprintf("GeneratedAtUTC: %s\n", time.Now().UTC().Format(time.RFC3339)))
	b.WriteString(fmt.Sprintf("OS: %s/%s\n", runtime.GOOS, runtime.GOARCH))
	b.WriteString(fmt.Sprintf("RecognitionMode: %s (ProbeUnknown=%v)\n", prefs.RecognitionMode, prefs.ProbeUnknownDevices))
	b.WriteString(fmt.Sprintf("Polling: %ds | Rescan: %ds | LowAlert: %d%% | Retention: %dd\n",
		prefs.PollIntervalSecs, prefs.RescanIntervalSecs, prefs.LowBatteryThreshold, prefs.HistoryRetentionDays))
	b.WriteString(fmt.Sprintf("IndicatorStyle: %s | Priority: %s | Layout: %s | FloatingPill: %v\n",
		prefs.IndicatorStyle, prefs.DisplayPriority, prefs.TaskbarLayout, prefs.ShowFloatingPill))
	b.WriteString(fmt.Sprintf("HistoryFiles: %d\n", len(entries)))
	b.WriteString(fmt.Sprintf("DetectedDevices: %d\n\n", len(devs)))

	for i, d := range devs {
		safeName := reMacRedact.ReplaceAllString(d.RawName, "[REDACTED-MAC]")
		pctLabel := "unknown"
		if d.PercentageKnown {
			pctLabel = fmt.Sprintf("%d%%", d.Percentage)
		}
		vidPid := "n/a"
		if d.VendorID != "" || d.ProductID != "" {
			vidPid = fmt.Sprintf("VID_%s&PID_%s", d.VendorID, d.ProductID)
		}
		b.WriteString(fmt.Sprintf("[%d] Name=%q | Category=%s | Conn=%s | %s | Pct=%s | Charging=%s | Online=%v | Held=%v | Compat=%v | Source=%q\n",
			i+1, safeName, d.Category, d.Connection, vidPid, pctLabel, d.ChargingState, d.Online, d.Held, d.CompatibleInferred, d.Source))
	}
	b.WriteString("\nPrivacyNotice: Serial numbers, Bluetooth MAC addresses, usernames, and local filesystem paths are strictly omitted.\n")
	return b.String()
}

func RegisterWirelessBatteryMonitorRoutes(
	mux *http.ServeMux,
	probeFn func(force bool, mode string, probeUnknown bool) []RawWirelessBatterySample,
) *WirelessBatteryMonitor {
	mon := NewWirelessBatteryMonitor(probeFn)

	// 1. Live snapshot of all wireless devices + prefs + low-battery alerts
	mux.HandleFunc("/api/kernel/wireless-monitor/state", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		force := r.URL.Query().Get("refresh") == "1"
		rescan := r.URL.Query().Get("rescan") == "1"
		var devs []WirelessMonitorDevice
		if force || rescan {
			devs = mon.PollNow(force, rescan)
		} else {
			mon.mu.RLock()
			stale := mon.lastPollAt.IsZero() || time.Since(mon.lastPollAt) >= time.Duration(mon.prefs.PollIntervalSecs)*time.Second
			mon.mu.RUnlock()
			if stale {
				devs = mon.PollNow(false, false)
			} else {
				mon.mu.RLock()
				devs = mon.snapshotDevicesLocked()
				mon.mu.RUnlock()
			}
		}

		mon.mu.Lock()
		prefsCopy := mon.prefs
		alerts := make([]WirelessLowBatteryAlert, len(mon.pendingAlert))
		copy(alerts, mon.pendingAlert)
		if r.URL.Query().Get("ack_alerts") == "1" {
			mon.pendingAlert = nil
		}
		updatedAt := mon.lastPollAt.Format("15:04:05")
		mon.mu.Unlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"devices":    devs,
			"prefs":      prefsCopy,
			"low_alerts": alerts,
			"updated_at": updatedAt,
		})
	})

	// 2. Update global monitor settings (polling, rescan, recognition mode, style, priority, floating pill)
	mux.HandleFunc("/api/kernel/wireless-monitor/prefs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			mon.mu.RLock()
			p := mon.prefs
			mon.mu.RUnlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "prefs": p})
			return
		}
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "method not allowed"})
			return
		}
		var patch map[string]interface{}
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&patch); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "invalid json"})
			return
		}

		mon.mu.Lock()
		p := mon.prefs
		if v, ok := patch["indicator_style"].(string); ok {
			p.IndicatorStyle = v
		}
		if v, ok := patch["display_priority"].(string); ok {
			p.DisplayPriority = v
		}
		if v, ok := patch["taskbar_layout"].(string); ok {
			p.TaskbarLayout = v
		}
		if v, ok := patch["taskbar_position"].(string); ok {
			p.TaskbarPosition = v
		}
		modeChanged := false
		if v, ok := patch["recognition_mode"].(string); ok && v != p.RecognitionMode {
			p.RecognitionMode = v
			modeChanged = true
		}
		if v, ok := patch["probe_unknown_devices"].(bool); ok {
			if v != p.ProbeUnknownDevices {
				modeChanged = true
			}
			p.ProbeUnknownDevices = v
		}
		if v, ok := patch["poll_interval_secs"].(float64); ok {
			p.PollIntervalSecs = int(v)
		}
		if v, ok := patch["rescan_interval_secs"].(float64); ok {
			p.RescanIntervalSecs = int(v)
		}
		if v, ok := patch["low_battery_threshold"].(float64); ok {
			p.LowBatteryThreshold = int(v)
		}
		if v, ok := patch["history_retention_days"].(float64); ok {
			p.HistoryRetentionDays = int(v)
		}
		if v, ok := patch["show_floating_pill"].(bool); ok {
			p.ShowFloatingPill = v
		}
		if v, ok := patch["show_taskbar_widget"].(bool); ok {
			p.ShowTaskbarWidget = v
		}
		mon.prefs = sanitizeWirelessPrefs(p)
		mon.savePrefsLocked()
		saved := mon.prefs
		mon.mu.Unlock()

		var devs []WirelessMonitorDevice
		if modeChanged {
			devs = mon.PollNow(true, true)
		} else {
			mon.mu.RLock()
			devs = mon.snapshotDevicesLocked()
			mon.mu.RUnlock()
		}

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"prefs":   saved,
			"devices": devs,
		})
	})

	// 3. Per-device customization (custom alias, custom icon, custom RGB color, taskbar pin, forget offline)
	mux.HandleFunc("/api/kernel/wireless-monitor/device", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "method not allowed"})
			return
		}
		var req struct {
			ID            string  `json:"id"`
			Alias         *string `json:"alias,omitempty"`
			CustomIcon    *string `json:"custom_icon,omitempty"`
			CustomColor   *string `json:"custom_color,omitempty"`
			TaskbarPinned *bool   `json:"taskbar_pinned,omitempty"`
			Forget        bool    `json:"forget,omitempty"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 256<<10)).Decode(&req); err != nil || strings.TrimSpace(req.ID) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "missing device id"})
			return
		}

		id := strings.TrimSpace(req.ID)
		mon.mu.Lock()
		if req.Forget {
			delete(mon.devices, id)
			delete(mon.prefs.DeviceOverrides, id)
			filtered := mon.order[:0]
			for _, oid := range mon.order {
				if oid != id {
					filtered = append(filtered, oid)
				}
			}
			mon.order = filtered
		} else {
			ov := mon.prefs.DeviceOverrides[id]
			if req.Alias != nil {
				ov.Alias = strings.TrimSpace(*req.Alias)
			}
			if req.CustomIcon != nil {
				ic := strings.TrimSpace(*req.CustomIcon)
				switch ic {
				case "", "mouse", "keyboard", "headset", "gamepad", "bluetooth", "receiver24g":
					ov.CustomIcon = ic
				}
			}
			if req.CustomColor != nil {
				col := strings.TrimSpace(*req.CustomColor)
				if col == "" || reValidHexColor.MatchString(col) {
					ov.CustomColor = strings.ToUpper(col)
				}
			}
			if req.TaskbarPinned != nil {
				ov.TaskbarPinned = *req.TaskbarPinned
			}
			mon.prefs.DeviceOverrides[id] = ov
		}
		mon.savePrefsLocked()
		devs := mon.snapshotDevicesLocked()
		saved := mon.prefs
		mon.mu.Unlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"devices": devs,
			"prefs":   saved,
		})
	})

	// 4. Battery discharge/charge history time-series (JSONL daily log with gap detection)
	mux.HandleFunc("/api/kernel/wireless-monitor/history", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		devID := strings.TrimSpace(r.URL.Query().Get("device_id"))
		days, _ := strconv.Atoi(r.URL.Query().Get("days"))
		if days <= 0 {
			days = 1
		}
		pts := mon.ReadHistory(devID, days)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":        true,
			"device_id": devID,
			"days":      days,
			"points":    pts,
			"count":     len(pts),
		})
	})

	// 5. Privacy-redacted 1-click Diagnostics report
	mux.HandleFunc("/api/kernel/wireless-monitor/diagnostics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		report := mon.BuildRedactedDiagnostics()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"report": report,
		})
	})

	return mon
}
