package core

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/system"
)

type mobileMessage struct {
	ID, Sender, Text, App string
	Time                  int64
	CanReply              bool
}

type mobileReceipt struct {
	ID, State string
}

func (r mobileReport) allowsReply(id string) bool {
	if id == "" {
		return false
	}
	for _, item := range r.Messages {
		if item.ID == id && item.CanReply {
			return true
		}
	}
	return false
}

// 2.0.5 sends only reply-capable SMS. New clients explicitly advertise each capability.
func (r *mobileReport) normalizeMessages() {
	switch r.NotificationMode {
	case "", "read", "reply":
	default:
		r.Messages = nil
		return
	}
	for i := range r.Messages {
		msg := &r.Messages[i]
		if r.NotificationMode == "" && msg.App == "" {
			msg.App = "SMS"
			msg.CanReply = true
		} else if r.NotificationMode != "reply" {
			msg.CanReply = false
		}
	}
}

type mobileReport struct {
	Device           string
	Battery          int
	Call, CallID     string
	NotificationMode string
	Messages         []mobileMessage
	Ack, Result      string
}
type mobileCommand struct{ ID, Kind, Target, Text string }
type mobileFile struct {
	ID, Name string
	Size     int64
	path     string
}
type mobileLink struct {
	sync.Mutex

	fingerprint, ip, code, token string
	attempts                     int
	until, lastSeen, deadline    time.Time
	phone                        mobileReport
	command                      *mobileCommand
	receipt                      mobileReceipt
	sent                         bool
	files                        []mobileFile
}

func mobileJSON(w http.ResponseWriter, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(data)
}

func (m *mobileLink) reset() {
	m.token = ""
	m.code = ""
	m.attempts = 0
	m.phone = mobileReport{}
	m.receipt = mobileReceipt{}
	m.sent = false
	m.lastSeen = time.Time{}
	m.command = nil
	for _, f := range m.files {
		_ = os.Remove(f.path)
	}
	m.files = nil
	system.ClearPhoneMirror()
}
func mobileSecret() string {
	var b [32]byte
	if _, err := rand.Read(b[:]); err != nil {
		return ""
	}
	return hex.EncodeToString(b[:])
}
func (m *mobileLink) valid(s string) bool {
	return m.token != "" && time.Now().Before(m.until) && subtle.ConstantTimeCompare([]byte(m.token), []byte(s)) == 1
}
func (m *mobileLink) online() bool { return m.valid(m.token) && time.Since(m.lastSeen) < 8*time.Second }

func (m *mobileLink) desktop(w http.ResponseWriter, r *http.Request) {
	m.Lock()
	defer m.Unlock()
	if time.Now().After(m.until) && (m.code != "" || m.token != "") {
		m.reset()
	}
	if r.Method == "POST" {
		var cmd mobileCommand
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&cmd) != nil {
			w.WriteHeader(400)
			return
		}
		switch cmd.Kind {
		case "start":
			if m.fingerprint == "" {
				http.Error(w, "Порт 49223 недоступен", 503)
				return
			}
			n, err := rand.Int(rand.Reader, big.NewInt(90000000))
			if err != nil {
				w.WriteHeader(500)
				return
			}
			m.reset()
			m.code = fmt.Sprint(n.Int64() + 10000000)
			m.until = time.Now().Add(3 * time.Minute)
		case "stop":
			m.reset()
		case "usb":
			if runtime.GOOS != "windows" {
				w.WriteHeader(501)
				return
			}
			proc := exec.Command("scrcpy.exe", "--select-usb")
			if err := proc.Start(); err != nil {
				http.Error(w, "Установите scrcpy от Genymobile и добавьте его в PATH", 503)
				return
			}
			go proc.Wait()
		default:
			if !m.online() {
				http.Error(w, "Телефон не в сети", 409)
				return
			}
			if m.command != nil && time.Now().Before(m.deadline) {
				http.Error(w, "Дождитесь ответа телефона", 409)
				return
			}
			valid := false
			switch cmd.Kind {
			case "answer", "reject", "end":
				valid = cmd.Target != "" && cmd.Target == m.phone.CallID && ((cmd.Kind == "end" && m.phone.Call == "active") || (cmd.Kind != "end" && m.phone.Call == "ringing"))
			case "reply":
				valid = m.phone.allowsReply(cmd.Target) && strings.TrimSpace(cmd.Text) != "" && len(cmd.Text) <= 2000
			}
			if !valid {
				http.Error(w, "Вызов или сообщение уже недоступны", 409)
				return
			}
			cmd.ID = mobileSecret()
			if cmd.ID == "" {
				w.WriteHeader(500)
				return
			}
			m.command = &cmd
			m.receipt = mobileReceipt{ID: cmd.ID, State: "pending"}
			m.sent = false
			m.deadline = time.Now().Add(8 * time.Second)
			m.phone.Result = "Ожидание подтверждения Android…"
		}
	} else if r.Method != "GET" {
		w.WriteHeader(405)
		return
	}
	if m.command != nil && time.Now().After(m.deadline) {
		m.finish("expired")
	}
	report := m.phone
	if !m.online() {
		report = mobileReport{}
	}
	mobileJSON(w, map[string]any{"ip": m.ip, "fingerprint": m.fingerprint, "code": m.code, "online": m.online(), "paired": m.token != "", "phone": report, "files": m.files, "receipt": m.receipt})
}

// Called with the link locked. Only the matching Android acknowledgement completes a request.
func (m *mobileLink) finish(state string) {
	m.receipt.State = state
	switch state {
	case "accepted":
		m.phone.Result = "Android принял команду"
		if m.command.Kind == "reply" {
			m.phone.Result = "Ответ передан приложению на Android"
		}
	case "expired":
		m.phone.Result = "Подтверждение не получено. Проверьте телефон перед повтором"
	default:
		m.phone.Result = "Android отклонил действие. Проверьте разрешения и уведомления"
	}
	m.command = nil
	m.sent = false
}

func (m *mobileLink) exchange(w http.ResponseWriter, r *http.Request) {
	var report mobileReport
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 65536)).Decode(&report) != nil || len(report.Messages) > 12 {
		w.WriteHeader(400)
		return
	}
	m.Lock()
	defer m.Unlock()
	if !m.valid(r.Header.Get("X-Mobile-Session")) {
		w.WriteHeader(401)
		return
	}
	m.lastSeen = time.Now()
	report.normalizeMessages()
	if cmd := m.command; cmd != nil {
		switch {
		case !time.Now().Before(m.deadline):
			m.finish("expired")
		case m.sent && report.Ack == cmd.ID:
			if r.Header.Get("X-Action-Result") == "ok" {
				m.finish("accepted")
			} else {
				m.finish("rejected")
			}
		case !m.sent && cmd.Kind == "reply" && !report.allowsReply(cmd.Target):
			m.finish("rejected")
		}
	}
	report.Result = m.phone.Result
	if report.Call != "ringing" && report.Call != "active" {
		report.CallID = ""
	}
	m.phone = report
	var pending *mobileCommand
	if m.command != nil && !m.sent && time.Now().Before(m.deadline) {
		pending = m.command
		m.sent = true
	}
	mobileJSON(w, map[string]any{"command": pending, "files": m.files})
}
func (m *mobileLink) upload(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		w.WriteHeader(405)
		return
	}
	m.Lock()
	key := m.token
	ready := m.online()
	m.Unlock()
	if !ready {
		http.Error(w, "Сначала подключите телефон", 409)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 32<<20)
	reader, err := r.MultipartReader()
	if err != nil {
		w.WriteHeader(400)
		return
	}
	part, err := reader.NextPart()
	if err != nil || part.FileName() == "" {
		w.WriteHeader(400)
		return
	}
	f, err := os.CreateTemp("", "luma-send-*")
	if err != nil {
		w.WriteHeader(500)
		return
	}
	size, err := io.Copy(f, part)
	closeErr := f.Close()
	m.Lock()
	defer m.Unlock()
	if err != nil || closeErr != nil || !m.valid(key) || len(m.files) >= 12 {
		_ = os.Remove(f.Name())
		http.Error(w, "Ошибка записи или очередь заполнена", 409)
		return
	}
	entry := mobileFile{mobileSecret(), filepath.Base(part.FileName()), size, f.Name()}
	m.files = append(m.files, entry)
	mobileJSON(w, entry)
}
func (m *mobileLink) download(w http.ResponseWriter, r *http.Request) {
	m.Lock()
	if m.valid(r.Header.Get("X-Mobile-Session")) {
		for i, f := range m.files {
			if f.ID == r.URL.Query().Get("id") {
				if r.Method == "DELETE" {
					_ = os.Remove(f.path)
					m.files = append(m.files[:i], m.files[i+1:]...)
					m.Unlock()
					w.WriteHeader(204)
					return
				}
				file, err := os.Open(f.path)
				m.Unlock()
				if err != nil {
					w.WriteHeader(404)
					return
				}
				defer file.Close()
				http.ServeContent(w, r, f.Name, time.Time{}, file)
				return
			}
		}
	}
	m.Unlock()
	w.WriteHeader(404)
}

func registerMobile(main, lan *http.ServeMux) {
	m := &mobileLink{ip: detectLocalLANIP()}
	main.HandleFunc("/api/kernel/mobile", m.desktop)
	main.HandleFunc("/api/kernel/mobile/apk.svg", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/svg+xml")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = io.WriteString(w, generateQRCodeSVG("http://"+m.ip+":49218/api/download/beta.apk"))
	})
	lan.HandleFunc("/api/download/beta.apk", serveBetaCompanion)
	main.HandleFunc("/api/kernel/oxygen-connect/upload", m.upload)
	_, err := m.startServer(lan, ":49223")
	if err != nil {
		return
	}
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			m.Lock()
			if time.Now().After(m.until) && (m.token != "" || m.code != "") {
				m.reset()
			}
			m.Unlock()
		}
	}()

}

func (m *mobileLink) startServer(lan *http.ServeMux, addr string) (net.Listener, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	tmpl := &x509.Certificate{SerialNumber: big.NewInt(now.UnixNano()), NotBefore: now.Add(-time.Hour), NotAfter: now.AddDate(1, 0, 0), IPAddresses: []net.IP{net.ParseIP(m.ip), net.ParseIP("127.0.0.1")}, KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		return nil, err
	}
	ln, err := net.Listen("tcp4", addr)
	if err != nil {
		return nil, err
	}
	fingerprint := sha256.Sum256(der)
	m.fingerprint = fmt.Sprintf("%X", fingerprint[:8])
	lan.HandleFunc("/api/mobile/cert", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(der)
	})
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/pair" && r.Method == "POST" {
			m.Lock()
			defer m.Unlock()
			if m.code == "" || time.Now().After(m.until) || m.attempts >= 5 || subtle.ConstantTimeCompare([]byte(m.code), []byte(r.Header.Get("X-Pair"))) != 1 {
				m.attempts++
				if m.attempts >= 5 {
					m.code = ""
				}
				w.WriteHeader(403)
				return
			}
			m.code = ""
			m.token = mobileSecret()
			if m.token == "" {
				w.WriteHeader(500)
				return
			}
			m.until = time.Now().Add(4 * time.Hour)
			mobileJSON(w, map[string]string{"token": m.token})
			return
		}
		m.Lock()
		valid := m.valid(r.Header.Get("X-Mobile-Session"))
		m.Unlock()
		if !valid {
			w.WriteHeader(401)
			return
		}
		switch r.URL.Path {
		case "/exchange":
			m.exchange(w, r)
		case "/file":
			m.download(w, r)
		case "/disconnect":
			m.Lock()
			if m.valid(r.Header.Get("X-Mobile-Session")) {
				m.reset()
			}
			m.Unlock()
			w.WriteHeader(204)
		case "/api/upload", "/api/pc/screen.jpg", "/api/control", "/api/clipboard", "/api/connect2/phone-frame", "/api/connect2/unlock-challenge/status", "/api/connect2/unlock-challenge/respond":
			// The existing handlers also serve legacy clients. Only forward the selected routes.
			if r.URL.Path == "/api/control" {
				var c struct {
					Action               string
					DX, DY, Value, Delta int
					Text                 string
				}
				if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&c) != nil {
					w.WriteHeader(400)
					return
				}
				switch c.Action {
				case "tap", "lclick", "rclick", "move", "scroll", "type", "media_prev", "media_play", "media_next", "volume", "lock":
				default:
					w.WriteHeader(400)
					return
				}
				if c.Action == "volume" && c.Delta != 0 {
					if c.Delta > 0 {
						c.Action = "volume_step_up"
					} else {
						c.Action = "volume_step_down"
					}
				}
				b, _ := json.Marshal(c)
				r.Body = io.NopCloser(strings.NewReader(string(b)))
			}
			oxyConnMu.RLock()
			r.Header.Set("X-Oxygen-PIN", oxyConnPIN)
			oxyConnMu.RUnlock()
			r.Header.Set("X-Luma-Token", os.Getenv("LUMA_SESSION_TOKEN"))
			lan.ServeHTTP(w, r)
		default:
			w.WriteHeader(404)
		}
	})
	srv := &http.Server{Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 2 * time.Minute, IdleTimeout: 30 * time.Second, TLSConfig: &tls.Config{MinVersion: tls.VersionTLS12, Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}}}
	go srv.ServeTLS(ln, "", "")
	return ln, nil
}
