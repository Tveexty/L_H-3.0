package system

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0: REAL PRIVACY & HARDWARE SENSOR INSPECTOR ====================
// Zero false positives! Cross-checks Windows CapabilityAccessManager ConsentStore (microphone, webcam, location)
// against live running Win32 PIDs & boot FILETIME, plus reads real audio input devices, Bluetooth, and Wi-Fi status.

type SensorAppUsage struct {
	Name        string `json:"name"`
	Exe         string `json:"exe,omitempty"`
	PID         uint32 `json:"pid,omitempty"`
	DurationSec int64  `json:"duration_sec"`
	Packaged    bool   `json:"packaged"`
}

type SensorChannelState struct {
	Active  bool             `json:"active"`
	Apps    []SensorAppUsage `json:"apps"`
	Devices []string         `json:"devices"`
	Summary string           `json:"summary"`
}

type PrivacySensorsSnapshot struct {
	OK         bool               `json:"ok"`
	Microphone SensorChannelState `json:"microphone"`
	Camera     SensorChannelState `json:"camera"`
	Location   SensorChannelState `json:"location"`
	Bluetooth  SensorChannelState `json:"bluetooth"`
	WiFi       SensorChannelState `json:"wifi"`
	UpdatedAt  string             `json:"updated_at"`
}

type MicUsageStatus struct {
	OK      bool             `json:"ok"`
	InUse   bool             `json:"in_use"`
	Apps    []string         `json:"apps"`
	Details []SensorAppUsage `json:"details"`
	Devices []string         `json:"devices"`
}

// PrivacyHardwareProvider lets internal/core inject live Bluetooth & Wi-Fi telemetry into the unified privacy snapshot.
type PrivacyHardwareProvider struct {
	GetBluetooth func() SensorChannelState
	GetWiFi      func() SensorChannelState
}

var (
	privHwMu       sync.RWMutex
	privHwProvider PrivacyHardwareProvider
)

func SetPrivacyHardwareProvider(p PrivacyHardwareProvider) {
	privHwMu.Lock()
	privHwProvider = p
	privHwMu.Unlock()
}

// GetPrivacySensorsSnapshot returns live Microphone, Camera, GPS/Location, Bluetooth, and Wi-Fi usage details.
func GetPrivacySensorsSnapshot() PrivacySensorsSnapshot {
	mic, cam, loc := detectPrivacySensorsNative()
	privHwMu.RLock()
	p := privHwProvider
	privHwMu.RUnlock()

	bt := SensorChannelState{Apps: []SensorAppUsage{}, Devices: []string{}, Summary: "Bluetooth"}
	if p.GetBluetooth != nil {
		bt = p.GetBluetooth()
	}
	wifi := SensorChannelState{Apps: []SensorAppUsage{}, Devices: []string{}, Summary: "Wi-Fi"}
	if p.GetWiFi != nil {
		wifi = p.GetWiFi()
	}
	return PrivacySensorsSnapshot{
		OK:         true,
		Microphone: mic,
		Camera:     cam,
		Location:   loc,
		Bluetooth:  bt,
		WiFi:       wifi,
		UpdatedAt:  time.Now().Format("15:04:05"),
	}
}

// GetOSMicUsage returns backwards-compatible active OS microphone capture status.
func GetOSMicUsage() MicUsageStatus {
	snap := GetPrivacySensorsSnapshot()
	names := make([]string, 0, len(snap.Microphone.Apps))
	for _, a := range snap.Microphone.Apps {
		names = append(names, a.Name)
	}
	return MicUsageStatus{
		OK:      true,
		InUse:   snap.Microphone.Active,
		Apps:    names,
		Details: snap.Microphone.Apps,
		Devices: snap.Microphone.Devices,
	}
}

// RegisterMicUsageRoutes mounts /api/kernel/system/mic-status and /api/kernel/system/privacy-sensors.
func RegisterMicUsageRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/system/mic-status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(GetOSMicUsage())
	})
	mux.HandleFunc("/api/kernel/system/privacy-sensors", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(GetPrivacySensorsSnapshot())
	})
}
