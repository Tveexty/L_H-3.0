package system

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0: LUMA CONNECT 2.0 ECOSYSTEM (CALLS, SMS, NOTIFS, PAIRING) ====================
// Full bidirectional phone ecosystem hub: LAN/QR/USB pairing, 60-120 FPS screen control metadata,
// PC Calls (incoming/outgoing/accept/reject/hangup + Dialer + Contacts + History),
// SMS with SIM selector & 1-click 2FA code extraction, and Notification quick-reply.

type PhoneContact struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Phone  string `json:"phone"`
	Avatar string `json:"avatar"`
}

type PhoneCallRecord struct {
	ID         string `json:"id"`
	Contact    string `json:"contact"`
	Phone      string `json:"phone"`
	Direction  string `json:"direction"` // incoming | outgoing | missed
	Status     string `json:"status"`    // ringing | active | ended | rejected
	Duration   string `json:"duration"`
	Time       string `json:"time"`
	SIM        int    `json:"sim"`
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

type Connect20State struct {
	Paired          bool              `json:"paired"`
	DeviceName      string            `json:"device_name"`
	DeviceIP        string            `json:"device_ip"`
	ConnectionMode  string            `json:"connection_mode"` // wifi_mdns | usb_direct | offline
	BatteryPercent  int               `json:"battery_percent"`
	NetworkLabel    string            `json:"network_label"`
	MirrorFPS       int               `json:"mirror_fps"`
	MirrorCodec     string            `json:"mirror_codec"` // H.265 | H.264
	PhoneScreenOff  bool              `json:"phone_screen_off"`
	ActiveCall      *PhoneCallRecord  `json:"active_call,omitempty"`
	Contacts        []PhoneContact    `json:"contacts"`
	CallHistory     []PhoneCallRecord `json:"call_history"`
	Messages        []PhoneSMSMessage `json:"messages"`
	SharedClipboard string            `json:"shared_clipboard"`
}

var (
	c20Mu    sync.RWMutex
	c20State *Connect20State
	reOTP    = regexp.MustCompile(`\b(\d{4,8})\b`)
)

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
		BatteryPercent: 84,
		NetworkLabel:   "5G · Wi-Fi 6",
		MirrorFPS:      120,
		MirrorCodec:    "H.265",
		Contacts: []PhoneContact{
			{ID: "cnt_1", Name: "Александр (Работа)", Phone: "+7 999 120-44-10", Avatar: "А"},
			{ID: "cnt_2", Name: "Мария", Phone: "+7 916 555-82-19", Avatar: "М"},
			{ID: "cnt_3", Name: "Дмитрий (Дизайн)", Phone: "+7 903 771-09-31", Avatar: "Д"},
		},
		CallHistory: []PhoneCallRecord{
			{ID: "call_1", Contact: "Мария", Phone: "+7 916 555-82-19", Direction: "incoming", Status: "ended", Duration: "04:12", Time: "Сегодня 16:40", SIM: 1},
			{ID: "call_2", Contact: "Александр (Работа)", Phone: "+7 999 120-44-10", Direction: "outgoing", Status: "ended", Duration: "01:55", Time: "Сегодня 13:15", SIM: 1},
		},
		Messages: []PhoneSMSMessage{
			{ID: "sms_1", Sender: "Luma Bank", Phone: "900", Text: "Код подтверждения входа: 849215. Никому не сообщайте этот код.", Direction: "incoming", SIM: 1, Time: "Сегодня 18:10", OTPCode: "849215"},
			{ID: "sms_2", Sender: "Мария", Phone: "+7 916 555-82-19", Text: "Скинешь макеты через Luma Share?", Direction: "incoming", SIM: 1, Time: "Сегодня 17:52"},
		},
	}
	if b, err := os.ReadFile(connect20Path()); err == nil {
		_ = json.Unmarshal(b, st)
	}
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

// RegisterConnect20Routes mounts Luma Connect 2.0 Calls, SMS, Pairing & Mirror controls.
func RegisterConnect20Routes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/connect2/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		c20Mu.Lock()
		st := *loadConnect20Locked()
		c20Mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "connect": st})
	})

	mux.HandleFunc("/api/kernel/connect2/pair", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			DeviceName     string `json:"device_name"`
			DeviceIP       string `json:"device_ip"`
			ConnectionMode string `json:"connection_mode"`
			BatteryPercent int    `json:"battery_percent"`
			NetworkLabel   string `json:"network_label"`
			Disconnect     bool   `json:"disconnect"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		c20Mu.Lock()
		st := loadConnect20Locked()
		if req.Disconnect {
			st.Paired = false
			st.ConnectionMode = "offline"
		} else {
			st.Paired = true
			if req.DeviceName != "" {
				st.DeviceName = req.DeviceName
			}
			if req.DeviceIP != "" {
				st.DeviceIP = req.DeviceIP
			}
			if req.ConnectionMode != "" {
				st.ConnectionMode = req.ConnectionMode
			} else {
				st.ConnectionMode = "wifi_mdns"
			}
			if req.BatteryPercent > 0 {
				st.BatteryPercent = req.BatteryPercent
			}
			if req.NetworkLabel != "" {
				st.NetworkLabel = req.NetworkLabel
			}
		}
		saveConnect20Locked()
		cp := *st
		c20Mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "connect": cp})
	})

	mux.HandleFunc("/api/kernel/connect2/call", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action  string `json:"action"` // dial | simulate_incoming | accept | reject | hangup
			Phone   string `json:"phone"`
			Contact string `json:"contact"`
			SIM     int    `json:"sim"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if req.SIM <= 0 {
			req.SIM = 1
		}
		c20Mu.Lock()
		st := loadConnect20Locked()
		switch req.Action {
		case "dial":
			name := req.Contact
			if name == "" {
				name = req.Phone
				for _, c := range st.Contacts {
					if c.Phone == req.Phone {
						name = c.Name
						break
					}
				}
			}
			rec := &PhoneCallRecord{
				ID:        fmt.Sprintf("call_%d", time.Now().UnixNano()),
				Contact:   name,
				Phone:     req.Phone,
				Direction: "outgoing",
				Status:    "active",
				Duration:  "00:00",
				Time:      "Сейчас",
				SIM:       req.SIM,
			}
			st.ActiveCall = rec
		case "simulate_incoming":
			name := req.Contact
			if name == "" {
				name = "Входящий вызов"
			}
			phone := req.Phone
			if phone == "" {
				phone = "+7 916 555-82-19"
			}
			st.ActiveCall = &PhoneCallRecord{
				ID:        fmt.Sprintf("call_%d", time.Now().UnixNano()),
				Contact:   name,
				Phone:     phone,
				Direction: "incoming",
				Status:    "ringing",
				Duration:  "00:00",
				Time:      "Сейчас",
				SIM:       req.SIM,
			}
		case "accept":
			if st.ActiveCall != nil {
				st.ActiveCall.Status = "active"
			}
		case "reject", "hangup":
			if st.ActiveCall != nil {
				done := *st.ActiveCall
				if req.Action == "reject" {
					done.Status = "rejected"
				} else {
					done.Status = "ended"
				}
				done.Time = "Сегодня " + time.Now().Format("15:04")
				st.CallHistory = append([]PhoneCallRecord{done}, st.CallHistory...)
				if len(st.CallHistory) > 40 {
					st.CallHistory = st.CallHistory[:40]
				}
				st.ActiveCall = nil
			}
		}
		saveConnect20Locked()
		cp := *st
		c20Mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "connect": cp})
	})

	mux.HandleFunc("/api/kernel/connect2/sms", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action string `json:"action"` // send | receive
			Phone  string `json:"phone"`
			Sender string `json:"sender"`
			Text   string `json:"text"`
			SIM    int    `json:"sim"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if req.SIM <= 0 {
			req.SIM = 1
		}
		dir := "outgoing"
		sender := req.Sender
		if req.Action == "receive" {
			dir = "incoming"
		}
		if sender == "" {
			sender = req.Phone
		}
		msg := PhoneSMSMessage{
			ID:        fmt.Sprintf("sms_%d", time.Now().UnixNano()),
			Sender:    sender,
			Phone:     req.Phone,
			Text:      strings.TrimSpace(req.Text),
			Direction: dir,
			SIM:       req.SIM,
			Time:      "Сегодня " + time.Now().Format("15:04"),
			OTPCode:   extractOTPCode(req.Text),
		}
		c20Mu.Lock()
		st := loadConnect20Locked()
		st.Messages = append([]PhoneSMSMessage{msg}, st.Messages...)
		if len(st.Messages) > 60 {
			st.Messages = st.Messages[:60]
		}
		saveConnect20Locked()
		cp := *st
		c20Mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "message": msg, "connect": cp})
	})
}
