package system

import (
	"context"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0: LUMA CONNECT 2.0 ECOSYSTEM ====================
const CompanionAPK = "LumaConnect_H26.12.11.apk"
const CompanionURL = "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/" + CompanionAPK

type PhoneContact struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Phone  string `json:"phone"`
	Avatar string `json:"avatar"`
}

type PhoneCallRecord struct {
	ID        string `json:"id"`
	Contact   string `json:"contact"`
	Phone     string `json:"phone"`
	Direction string `json:"direction"` // incoming | outgoing | missed
	Status    string `json:"status"`    // ringing | active | ended | rejected
	Duration  string `json:"duration"`
	Time      string `json:"time"`
	SIM       int    `json:"sim"`
}

type PhoneSMSMessage struct {
	ID        string `json:"id"`
	Sender    string `json:"sender"`
	Phone     string `json:"phone"`
	Text      string `json:"text"`
	Direction string `json:"direction"` // incoming | outgoing
	SIM       int    `json:"sim"`
	Time      string `json:"time"`
	OTPCode   string `json:"otp_code,omitempty"`
}

type UnlockChallenge struct {
	ID           string `json:"id"`
	PCName       string `json:"pc_name"`
	Method       string `json:"method"` // lockscreen | faceid | pin | manual
	Status       string `json:"status"` // pending | approved | denied | expired
	CreatedAtMs  int64  `json:"created_at_ms"`
	ExpiresAtMs  int64  `json:"expires_at_ms"`
	ResolvedAtMs int64  `json:"resolved_at_ms,omitempty"`
	ResolvedBy   string `json:"resolved_by,omitempty"`
}

type PhoneRemoteInput struct {
	Kind string  `json:"kind"` // tap | swipe | back | home | recents | text | screenshot
	X    float64 `json:"x,omitempty"`
	Y    float64 `json:"y,omitempty"`
	X2   float64 `json:"x2,omitempty"`
	Y2   float64 `json:"y2,omitempty"`
	Text string  `json:"text,omitempty"`
	Ts   int64   `json:"ts"`
}

type Connect20State struct {
	Paired                bool              `json:"paired"`
	DeviceName            string            `json:"device_name"`
	DeviceIP              string            `json:"device_ip"`
	ConnectionMode        string            `json:"connection_mode"` // wifi_mdns | usb_direct | offline
	BatteryPercent        int               `json:"battery_percent"`
	NetworkLabel          string            `json:"network_label"`
	MirrorFPS             int               `json:"mirror_fps"`
	MirrorCodec           string            `json:"mirror_codec"` // H.265 | H.264 | MJPEG
	PhoneScreenOff        bool              `json:"phone_screen_off"`
	LiveMirrorActive      bool              `json:"live_mirror_active"`
	LastPhoneFrameMs      int64             `json:"last_phone_frame_ms,omitempty"`
	RequirePhoneUnlock    bool              `json:"require_phone_unlock"`
	LockdownActive        bool              `json:"lockdown_active"`
	LockdownReason        string            `json:"lockdown_reason,omitempty"`
	ActiveUnlockChallenge *UnlockChallenge  `json:"active_unlock_challenge,omitempty"`
	APKVersion            string            `json:"apk_version"`
	APKGitHubURL          string            `json:"apk_github_url"`
	ActiveCall            *PhoneCallRecord  `json:"active_call,omitempty"`
	Contacts              []PhoneContact    `json:"contacts"`
	CallHistory           []PhoneCallRecord `json:"call_history"`
	Messages              []PhoneSMSMessage `json:"messages"`
	SharedClipboard       string            `json:"shared_clipboard"`
}

var (
	c20Mu            sync.RWMutex
	c20State         *Connect20State
	reOTP            = regexp.MustCompile(`\b(\d{4,8})\b`)
	c20LockOSFn      func()
	c20VerifyPINFn   func(pin string) bool
	phoneFrameMu     sync.Mutex
	phoneFrameCond   = sync.NewCond(&phoneFrameMu)
	phoneFrameJPEG   []byte
	phoneFrameTime   time.Time
	phoneFrameSeq    uint64
	phoneInputMu     sync.Mutex
	phoneInputs      []PhoneRemoteInput
	challengeNotifyM sync.Mutex
	challengeNotifyC = make(chan struct{})
)

func notifyUnlockChallengeChanged() {
	challengeNotifyM.Lock()
	close(challengeNotifyC)
	challengeNotifyC = make(chan struct{})
	challengeNotifyM.Unlock()
}

func getUnlockChallengeNotifyChan() <-chan struct{} {
	challengeNotifyM.Lock()
	ch := challengeNotifyC
	challengeNotifyM.Unlock()
	return ch
}

// SetConnect20LockOSHandler registers an optional OS LockWorkStation callback when phone denies unlock.
func SetConnect20LockOSHandler(fn func()) {
	c20Mu.Lock()
	c20LockOSFn = fn
	c20Mu.Unlock()
}

// SetConnect20PINVerifier registers the SecondScreen/Connect PIN verifier callback.
func SetConnect20PINVerifier(fn func(pin string) bool) {
	c20Mu.Lock()
	c20VerifyPINFn = fn
	c20Mu.Unlock()
}

func verifyConnect20Auth(r *http.Request) bool {
	// Accept valid Luma session token (local UI / Rust gateway)
	if expected := strings.TrimSpace(os.Getenv("LUMA_SESSION_TOKEN")); expected != "" {
		got := strings.TrimSpace(r.Header.Get("X-Luma-Token"))
		if got != "" && subtle.ConstantTimeCompare([]byte(got), []byte(expected)) == 1 {
			return true
		}
	}
	// Accept valid pairing PIN via header (preferred) or legacy query
	pin := strings.TrimSpace(r.Header.Get("X-Luma-Pin"))
	if pin == "" {
		pin = strings.TrimSpace(r.Header.Get("X-Oxygen-PIN"))
	}
	if pin == "" {
		pin = strings.TrimSpace(r.URL.Query().Get("pin"))
	}
	c20Mu.RLock()
	verifier := c20VerifyPINFn
	c20Mu.RUnlock()
	if verifier != nil {
		return pin != "" && verifier(pin)
	}
	return pin != ""
}

func extractOTPCode(text string) string {
	low := strings.ToLower(text)
	if !strings.Contains(low, "код") && !strings.Contains(low, "code") && !strings.Contains(low, "парол") && !strings.Contains(low, "подтвер") && !strings.Contains(low, "2fa") && !strings.Contains(low, "otp") {
		return ""
	}
	m := reOTP.FindStringSubmatch(text)
	if len(m) >= 2 {
		return m[1]
	}
	return ""
}

func connect20Path() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "luma_connect_20.json")
}

func loadConnect20Locked() *Connect20State {
	if c20State != nil {
		return c20State
	}
	st := &Connect20State{
		Paired:         false,
		DeviceName:     "Смартфон Luma Connect",
		ConnectionMode: "wifi_mdns",
		MirrorCodec:    "MJPEG",
	}
	if b, err := os.ReadFile(connect20Path()); err == nil {
		_ = json.Unmarshal(b, st)
	}
	st.APKVersion = "2.0.6-beta"
	st.APKGitHubURL = CompanionURL
	c20State = st
	return c20State
}

func saveConnect20Locked() {
	if c20State == nil {
		return
	}
	if b, err := json.MarshalIndent(c20State, "", "  "); err == nil {
		_ = os.WriteFile(connect20Path(), b, 0o600)
	}
}

func snapshotConnect20Locked() Connect20State {
	st := loadConnect20Locked()
	// Expire stale pending challenges (>2 min)
	if st.ActiveUnlockChallenge != nil && st.ActiveUnlockChallenge.Status == "pending" && time.Now().UnixMilli() > st.ActiveUnlockChallenge.ExpiresAtMs {
		st.ActiveUnlockChallenge.Status = "expired"
	}
	phoneFrameMu.Lock()
	lastT := phoneFrameTime
	hasFrame := len(phoneFrameJPEG) > 0
	phoneFrameMu.Unlock()
	st.LiveMirrorActive = hasFrame && time.Since(lastT) < 6*time.Second
	if hasFrame {
		st.LastPhoneFrameMs = lastT.UnixMilli()
	}
	return *st
}

// ==================== SHARED HTTP HANDLERS (BOTH 127.0.0.1:49216 AND LAN 0.0.0.0:49218) ====================

func HandleConnect20Status(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	c20Mu.Lock()
	cp := snapshotConnect20Locked()
	c20Mu.Unlock()
	_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "connect": cp})
}

func HandleConnect20Settings(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req struct {
		RequirePhoneUnlock *bool  `json:"require_phone_unlock"`
		LockdownActive     *bool  `json:"lockdown_active"`
		LockdownReason     string `json:"lockdown_reason"`
		PhoneScreenOff     *bool  `json:"phone_screen_off"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	c20Mu.Lock()
	st := loadConnect20Locked()
	if req.RequirePhoneUnlock != nil {
		st.RequirePhoneUnlock = *req.RequirePhoneUnlock
	}
	if req.LockdownActive != nil {
		st.LockdownActive = *req.LockdownActive
		if !st.LockdownActive {
			st.LockdownReason = ""
		} else if req.LockdownReason != "" {
			st.LockdownReason = req.LockdownReason
		}
	}
	if req.PhoneScreenOff != nil {
		st.PhoneScreenOff = *req.PhoneScreenOff
	}
	saveConnect20Locked()
	cp := snapshotConnect20Locked()
	c20Mu.Unlock()
	_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "connect": cp})
}

func HandleConnect20UnlockChallengeCreate(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req struct {
		Method string `json:"method"`
		PCName string `json:"pc_name"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req)
	if strings.TrimSpace(req.Method) == "" {
		req.Method = "lockscreen"
	}
	pcName := strings.TrimSpace(req.PCName)
	if pcName == "" {
		if h, err := os.Hostname(); err == nil && h != "" {
			pcName = h
		} else {
			pcName = "Luma OS PC"
		}
	}
	now := time.Now()
	ch := &UnlockChallenge{
		ID:          fmt.Sprintf("uch_%d", now.UnixNano()),
		PCName:      pcName,
		Method:      req.Method,
		Status:      "pending",
		CreatedAtMs: now.UnixMilli(),
		ExpiresAtMs: now.Add(2 * time.Minute).UnixMilli(),
	}
	c20Mu.Lock()
	st := loadConnect20Locked()
	st.ActiveUnlockChallenge = ch
	saveConnect20Locked()
	cp := snapshotConnect20Locked()
	c20Mu.Unlock()
	notifyUnlockChallengeChanged()
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"ok":        true,
		"challenge": ch,
		"connect":   cp,
	})
}

func HandleConnect20UnlockChallengeStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	// Optional long-polling support (?wait_ms=12000) used by Android UnlockGuardService
	if waitStr := strings.TrimSpace(r.URL.Query().Get("wait_ms")); waitStr != "" {
		if waitMs, err := strconv.Atoi(waitStr); err == nil && waitMs > 0 {
			if waitMs > 25000 {
				waitMs = 25000
			}
			c20Mu.Lock()
			cp0 := snapshotConnect20Locked()
			hasPending := cp0.ActiveUnlockChallenge != nil && cp0.ActiveUnlockChallenge.Status == "pending"
			c20Mu.Unlock()
			if !hasPending {
				ch := getUnlockChallengeNotifyChan()
				timer := time.NewTimer(time.Duration(waitMs) * time.Millisecond)
				select {
				case <-ch:
					timer.Stop()
				case <-timer.C:
				case <-r.Context().Done():
					timer.Stop()
					return
				}
			}
		}
	}
	c20Mu.Lock()
	cp := snapshotConnect20Locked()
	c20Mu.Unlock()
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"ok":                   true,
		"require_phone_unlock": cp.RequirePhoneUnlock,
		"lockdown_active":      cp.LockdownActive,
		"lockdown_reason":      cp.LockdownReason,
		"paired":               cp.Paired,
		"device_name":          cp.DeviceName,
		"challenge":            cp.ActiveUnlockChallenge,
	})
}

func HandleConnect20UnlockChallengeRespond(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if !verifyConnect20Auth(r) {
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "unauthorized: valid pairing PIN or session token required"})
		return
	}
	var req struct {
		ChallengeID string `json:"challenge_id"`
		Decision    string `json:"decision"` // approve | deny
		DeviceName  string `json:"device_name"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	dec := strings.ToLower(strings.TrimSpace(req.Decision))
	if dec != "approve" && dec != "deny" {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "decision must be approve or deny"})
		return
	}

	c20Mu.Lock()
	st := loadConnect20Locked()
	lockFn := c20LockOSFn
	if st.ActiveUnlockChallenge == nil || st.ActiveUnlockChallenge.Status != "pending" {
		c20Mu.Unlock()
		w.WriteHeader(http.StatusConflict)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "no active pending unlock challenge"})
		return
	}
	if strings.TrimSpace(req.ChallengeID) == "" || subtle.ConstantTimeCompare([]byte(req.ChallengeID), []byte(st.ActiveUnlockChallenge.ID)) != 1 {
		c20Mu.Unlock()
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "challenge_id mismatch"})
		return
	}
	if st.ActiveUnlockChallenge.ExpiresAtMs > 0 && time.Now().UnixMilli() > st.ActiveUnlockChallenge.ExpiresAtMs {
		st.ActiveUnlockChallenge.Status = "expired"
		saveConnect20Locked()
		c20Mu.Unlock()
		w.WriteHeader(http.StatusGone)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "unlock challenge expired"})
		return
	}
	resolver := st.DeviceName
	if strings.TrimSpace(req.DeviceName) != "" {
		resolver = strings.TrimSpace(req.DeviceName)
	}
	st.ActiveUnlockChallenge.ResolvedAtMs = time.Now().UnixMilli()
	st.ActiveUnlockChallenge.ResolvedBy = resolver
	if dec == "approve" {
		st.ActiveUnlockChallenge.Status = "approved"
		st.LockdownActive = false
		st.LockdownReason = ""
	} else {
		st.ActiveUnlockChallenge.Status = "denied"
		st.LockdownActive = true
		st.LockdownReason = fmt.Sprintf("Доступ заблокирован владельцем (%s · %s)", resolver, time.Now().Format("15:04:05"))
	}
	saveConnect20Locked()
	cp := snapshotConnect20Locked()
	c20Mu.Unlock()
	notifyUnlockChallengeChanged()

	if dec == "deny" && lockFn != nil {
		go lockFn()
	}

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"ok":              true,
		"decision":        dec,
		"lockdown_active": cp.LockdownActive,
		"challenge":       cp.ActiveUnlockChallenge,
	})
}

// HandleConnect20PhoneFrame receives live JPEG screen frames from the Android APK (MediaProjection).
func HandleConnect20PhoneFrame(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if !verifyConnect20Auth(r) {
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "unauthorized phone frame"})
		return
	}
	var jpg []byte
	ct := strings.ToLower(r.Header.Get("Content-Type"))
	if strings.Contains(ct, "application/json") {
		var req struct {
			FrameBase64 string `json:"frame_base64"`
			DeviceName  string `json:"device_name"`
			Battery     int    `json:"battery_percent"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 4*1024*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		raw := req.FrameBase64
		if idx := strings.Index(raw, ","); idx >= 0 {
			raw = raw[idx+1:]
		}
		dec, err := base64.StdEncoding.DecodeString(strings.TrimSpace(raw))
		if err != nil || len(dec) < 100 {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		jpg = dec
		c20Mu.Lock()
		st := loadConnect20Locked()
		if st.Paired {
			if req.DeviceName != "" {
				st.DeviceName = req.DeviceName
			}
			if req.Battery > 0 {
				st.BatteryPercent = req.Battery
			}
		}
		c20Mu.Unlock()
	} else {
		body, err := io.ReadAll(io.LimitReader(r.Body, 4*1024*1024))
		if err != nil || len(body) < 100 {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		jpg = body
		if devName := strings.TrimSpace(r.Header.Get("X-Luma-Device")); devName != "" {
			c20Mu.Lock()
			st := loadConnect20Locked()
			if st.Paired {
				st.DeviceName = devName
			}
			c20Mu.Unlock()
		}
	}

	phoneFrameMu.Lock()
	phoneFrameJPEG = jpg
	phoneFrameTime = time.Now()
	phoneFrameSeq++
	seq := phoneFrameSeq
	phoneFrameCond.Broadcast()
	phoneFrameMu.Unlock()

	_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "seq": seq, "bytes": len(jpg)})
}

func HandleConnect20PhoneScreenJPG(w http.ResponseWriter, r *http.Request) {
	phoneFrameMu.Lock()
	jpg := phoneFrameJPEG
	ts := phoneFrameTime
	phoneFrameMu.Unlock()
	if len(jpg) == 0 || time.Since(ts) > 15*time.Second {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(jpg)
}

func HandleConnect20PhoneStreamMJPEG(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		HandleConnect20PhoneScreenJPG(w, r)
		return
	}
	w.Header().Set("Content-Type", "multipart/x-mixed-replace; boundary=lumaframe")
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()

	// Wake condition waiters when HTTP client disconnects so no goroutine leaks
	stopWake := context.AfterFunc(ctx, func() {
		phoneFrameMu.Lock()
		phoneFrameCond.Broadcast()
		phoneFrameMu.Unlock()
	})
	defer stopWake()

	var lastSeq uint64
	for {
		phoneFrameMu.Lock()
		for ctx.Err() == nil && (phoneFrameSeq == 0 || phoneFrameSeq == lastSeq || len(phoneFrameJPEG) == 0) {
			phoneFrameCond.Wait()
		}
		if ctx.Err() != nil {
			phoneFrameMu.Unlock()
			return
		}
		seq := phoneFrameSeq
		jpg := phoneFrameJPEG
		phoneFrameMu.Unlock()

		lastSeq = seq
		if _, err := fmt.Fprintf(w, "--lumaframe\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n", len(jpg)); err != nil {
			return
		}
		if _, err := w.Write(jpg); err != nil {
			return
		}
		if _, err := w.Write([]byte("\r\n")); err != nil {
			return
		}
		flusher.Flush()
	}
}

func HandleConnect20PhoneInput(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var inp PhoneRemoteInput
	if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&inp); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	inp.Ts = time.Now().UnixMilli()
	phoneInputMu.Lock()
	phoneInputs = append(phoneInputs, inp)
	if len(phoneInputs) > 40 {
		phoneInputs = phoneInputs[len(phoneInputs)-40:]
	}
	phoneInputMu.Unlock()
	_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
}

func HandleConnect20PhoneInputPoll(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	phoneInputMu.Lock()
	out := phoneInputs
	phoneInputs = nil
	phoneInputMu.Unlock()
	if out == nil {
		out = []PhoneRemoteInput{}
	}
	_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "inputs": out})
}

// RegisterConnect20Routes mounts Luma Connect 2.0 Calls, SMS, Pairing, Live Screen Mirror & Unlock Guard routes.
func RegisterConnect20Routes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/connect2/status", HandleConnect20Status)
	mux.HandleFunc("/api/kernel/connect2/settings", HandleConnect20Settings)
	mux.HandleFunc("/api/kernel/connect2/unlock-challenge", HandleConnect20UnlockChallengeCreate)
	mux.HandleFunc("/api/kernel/connect2/unlock-challenge/status", HandleConnect20UnlockChallengeStatus)
	mux.HandleFunc("/api/kernel/connect2/unlock-challenge/respond", HandleConnect20UnlockChallengeRespond)
	mux.HandleFunc("/api/kernel/connect2/phone-frame", HandleConnect20PhoneFrame)
	mux.HandleFunc("/api/kernel/connect2/phone-screen.jpg", HandleConnect20PhoneScreenJPG)
	mux.HandleFunc("/api/kernel/connect2/phone-stream.mjpeg", HandleConnect20PhoneStreamMJPEG)
	mux.HandleFunc("/api/kernel/connect2/phone-input", HandleConnect20PhoneInput)
	mux.HandleFunc("/api/kernel/connect2/phone-input/poll", HandleConnect20PhoneInputPoll)

	// Legacy simulations must never be reported as completed Android operations.
	for _, route := range []string{"call", "sms", "pair"} {
		mux.HandleFunc("/api/kernel/connect2/"+route, func(w http.ResponseWriter, r *http.Request) {
			http.Error(w, "Откройте Luma Connect H26.12.11", http.StatusGone)
		})
	}
}

func ClearPhoneMirror() {
	phoneFrameMu.Lock()
	phoneFrameJPEG = nil
	phoneFrameTime = time.Time{}
	phoneFrameMu.Unlock()
}
