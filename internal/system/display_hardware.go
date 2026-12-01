package system

import (
	"encoding/json"
	"net/http"
	"sync"
)

// ==================== LUMA OS 2.0: REAL HARDWARE DISPLAY & KEEP-AWAKE ENGINE ====================
// Controls REAL physical display brightness (WMI laptop backlight + DDC/CI external monitor via dxva2.dll
// + OS-wide hardware gamma luminance fallback via gdi32.dll SetDeviceGammaRamp),
// REAL OS-wide Eye Care color warmth & color profile via hardware Display Gamma Ramp,
// REAL physical display refresh rate switching, and REAL Win32 SetThreadExecutionState keep-awake for Smart Stay.

type HardwareDisplayState struct {
	Brightness      int    `json:"brightness"`       // 10..100 real device brightness
	Warmth          int    `json:"warmth"`           // 0..100 Eye Care blue-light warmth
	ColorProfile    string `json:"color_profile"`    // standard | vivid | srgb
	EbookMode       bool   `json:"ebook_mode"`       // low-saturation / monochrome boost
	RefreshHz       int    `json:"refresh_hz"`       // current display Hz
	SupportedHz     []int  `json:"supported_hz"`     // hardware-supported Hz values
	Method          string `json:"method"`           // wmi_backlight | ddc_ci | hardware_gamma | simulated
	HardwareControl bool   `json:"hardware_control"` // true when real hardware control succeeded
	KeepAwakeActive bool   `json:"keep_awake_active"`
}

var (
	hwDispMu    sync.RWMutex
	hwDispState = HardwareDisplayState{
		Brightness:   80,
		Warmth:       0,
		ColorProfile: "standard",
		RefreshHz:    60,
		SupportedHz:  []int{60},
		Method:       "auto",
	}
)

// SetHardwareBrightness sets the real physical display brightness (10..100%) and returns (ok, detail).
func SetHardwareBrightness(pct int) (bool, string) {
	if pct < 10 {
		pct = 10
	}
	if pct > 100 {
		pct = 100
	}
	method, ok, detail := setHardwareBrightnessNative(pct)
	hwDispMu.Lock()
	hwDispState.Brightness = pct
	hwDispState.Method = method
	hwDispState.HardwareControl = ok
	hwDispMu.Unlock()
	return ok, detail
}

// GetHardwareDisplayState returns current real device brightness, gamma warmth, and supported refresh rates.
func GetHardwareDisplayState() HardwareDisplayState {
	if curB, method, ok := getHardwareBrightnessNative(); ok {
		hwDispMu.Lock()
		hwDispState.Brightness = curB
		hwDispState.Method = method
		hwDispState.HardwareControl = true
		hwDispMu.Unlock()
	}
	if curHz, listHz := getDisplayRefreshRatesNative(); curHz > 0 {
		hwDispMu.Lock()
		hwDispState.RefreshHz = curHz
		if len(listHz) > 0 {
			hwDispState.SupportedHz = listHz
		}
		hwDispMu.Unlock()
	}
	hwDispMu.RLock()
	defer hwDispMu.RUnlock()
	cp := hwDispState
	cp.SupportedHz = append([]int{}, hwDispState.SupportedHz...)
	return cp
}

// RegisterDisplayHardwareRoutes mounts real hardware display & Smart Stay keep-awake APIs.
func RegisterDisplayHardwareRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/display/brightness", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			st := GetHardwareDisplayState()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":               true,
				"brightness":       st.Brightness,
				"method":           st.Method,
				"hardware_control": st.HardwareControl,
				"display":          st,
			})
			return
		}
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Brightness int `json:"brightness"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		ok, detail := SetHardwareBrightness(req.Brightness)
		st := GetHardwareDisplayState()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"applied":          ok,
			"detail":           detail,
			"brightness":       st.Brightness,
			"method":           st.Method,
			"hardware_control": st.HardwareControl,
			"display":          st,
		})
	})

	mux.HandleFunc("/api/kernel/display/gamma", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Warmth       *int   `json:"warmth"`        // 0..100
			ColorProfile string `json:"color_profile"` // standard | vivid | srgb
			EbookMode    *bool  `json:"ebook_mode"`
			Reset        bool   `json:"reset"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		hwDispMu.Lock()
		if req.Reset {
			hwDispState.Warmth = 0
			hwDispState.ColorProfile = "standard"
			hwDispState.EbookMode = false
		} else {
			if req.Warmth != nil {
				v := *req.Warmth
				if v < 0 {
					v = 0
				}
				if v > 100 {
					v = 100
				}
				hwDispState.Warmth = v
			}
			if req.ColorProfile != "" {
				hwDispState.ColorProfile = req.ColorProfile
			}
			if req.EbookMode != nil {
				hwDispState.EbookMode = *req.EbookMode
			}
		}
		warmth := hwDispState.Warmth
		profile := hwDispState.ColorProfile
		ebook := hwDispState.EbookMode
		hwDispMu.Unlock()

		ok, detail := applyHardwareGammaNative(warmth, profile, ebook)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"applied": ok,
			"detail":  detail,
			"display": GetHardwareDisplayState(),
		})
	})

	mux.HandleFunc("/api/kernel/display/refresh-rate", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			curHz, listHz := getDisplayRefreshRatesNative()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":           true,
				"refresh_hz":   curHz,
				"supported_hz": listHz,
			})
			return
		}
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Hz int `json:"hz"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		ok, detail, actualHz := setDisplayRefreshRateNative(req.Hz)
		hwDispMu.Lock()
		if actualHz > 0 {
			hwDispState.RefreshHz = actualHz
		}
		hwDispMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"applied":    ok,
			"refresh_hz": actualHz,
			"detail":     detail,
		})
	})

	mux.HandleFunc("/api/kernel/power/keep-awake", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Active bool   `json:"active"`
			Reason string `json:"reason"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		ok := setDisplayKeepAwakeNative(req.Active)
		hwDispMu.Lock()
		hwDispState.KeepAwakeActive = req.Active && ok
		hwDispMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                true,
			"keep_awake_active": req.Active && ok,
			"reason":            req.Reason,
		})
	})
}
