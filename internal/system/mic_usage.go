package system

import (
	"encoding/json"
	"net/http"
)

// ==================== LUMA OS 2.0: REAL OS MICROPHONE-IN-USE DETECTOR ====================
// Zero false positives! Queries Windows Privacy CapabilityAccessManager registry
// (LastUsedTimeStart > 0 && LastUsedTimeStop == 0) to know whether ANY app is genuinely capturing the microphone.

type MicUsageStatus struct {
	OK    bool     `json:"ok"`
	InUse bool     `json:"in_use"`
	Apps  []string `json:"apps"`
}

// GetOSMicUsage returns real active OS microphone capture status.
func GetOSMicUsage() MicUsageStatus {
	inUse, apps := detectRealMicInUseNative()
	if apps == nil {
		apps = []string{}
	}
	return MicUsageStatus{
		OK:    true,
		InUse: inUse,
		Apps:  apps,
	}
}

// RegisterMicUsageRoutes mounts /api/kernel/system/mic-status.
func RegisterMicUsageRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/system/mic-status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(GetOSMicUsage())
	})
}
