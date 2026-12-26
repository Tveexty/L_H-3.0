package system

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const defaultLumaIDServer = "https://account.luma-os.download"

var (
	lumaSsoMu         sync.Mutex
	lumaSsoAllowedOps = map[string]bool{
		"login":       true,
		"register":    true,
		"verify":      true,
		"recover":     true,
		"reset":       true,
		"pair":        true,
		"poll":        true,
		"approve":     true,
		"me":          true,
		"profile":     true,
		"devices":     true,
		"revoke":      true,
		"logout":      true,
		"otp":         true,
		"disable_otp": true,
		"setup":       true,
		"enable":      true,
		"inbox":       true,
		"sync":        true,
		"cloud":       true, "install": true, "queue": true, "cancel": true,
		"send":    true,
		"dismiss": true,
	}
	lumaSsoHTTP = &http.Client{Timeout: 12 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
)

type lumaSsoRecord struct {
	Token     string                 `json:"token,omitempty"`
	Server    string                 `json:"server,omitempty"`
	SignedOut bool                   `json:"signedOut,omitempty"`
	UpdatedAt int64                  `json:"updatedAt,omitempty"`
	Profile   map[string]interface{} `json:"profile,omitempty"`
}

func normalizeLumaIDServer(raw string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return defaultLumaIDServer
	}
	u, err := url.Parse(s)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return ""
	}
	u.Path = ""
	u.RawQuery = ""
	u.Fragment = ""
	return strings.TrimRight(u.String(), "/")
}

func readLumaSsoRecord() lumaSsoRecord {
	data, err := readLumaSsoRaw()
	if err != nil || len(data) == 0 {
		return lumaSsoRecord{Server: defaultLumaIDServer}
	}
	var rec lumaSsoRecord
	if err := json.Unmarshal(data, &rec); err != nil {
		return lumaSsoRecord{Server: defaultLumaIDServer}
	}
	if rec.Server == "" {
		rec.Server = defaultLumaIDServer
	}
	return rec
}

func writeLumaSsoRecord(rec lumaSsoRecord) error {
	if rec.UpdatedAt == 0 {
		rec.UpdatedAt = time.Now().UnixMilli()
	}
	if rec.Server == "" {
		rec.Server = defaultLumaIDServer
	}
	raw, err := json.Marshal(rec)
	if err != nil {
		return err
	}
	return writeLumaSsoRaw(raw)
}

func publicSsoSession(rec lumaSsoRecord) map[string]interface{} {
	signedIn := !rec.SignedOut && strings.TrimSpace(rec.Token) != ""
	out := map[string]interface{}{
		"ok":        true,
		"signedIn":  signedIn,
		"server":    rec.Server,
		"updatedAt": rec.UpdatedAt,
	}
	if signedIn && rec.Profile != nil {
		out["profile"] = rec.Profile
	} else {
		out["profile"] = nil
	}
	return out
}

func mergeProfileFromMap(dst map[string]interface{}, src map[string]interface{}) map[string]interface{} {
	if dst == nil {
		dst = map[string]interface{}{}
	}
	for _, k := range []string{"id", "device", "devices", "name", "email", "avatar", "avatar_image", "otp"} {
		if v, ok := src[k]; ok {
			dst[k] = v
		}
	}
	return dst
}

// RegisterLumaIDRoutes exposes DPAPI-backed Luma ID SSO session & HTTPS account proxy routes
// so the Luma OS desktop shell shares the exact same account & photo avatar with Luma Store and Luma Browser.
func RegisterLumaIDRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/kernel/luma-id/session", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		lumaSsoMu.Lock()
		rec := readLumaSsoRecord()
		lumaSsoMu.Unlock()
		_ = json.NewEncoder(w).Encode(publicSsoSession(rec))
	})

	mux.HandleFunc("POST /api/kernel/luma-id/session", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var body struct {
			Token     string                 `json:"token"`
			Server    string                 `json:"server"`
			SignedOut bool                   `json:"signedOut"`
			Profile   map[string]interface{} `json:"profile"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 512<<10)).Decode(&body); err != nil {
			http.Error(w, `{"ok":false,"error":"invalid JSON"}`, http.StatusBadRequest)
			return
		}
		srv := normalizeLumaIDServer(body.Server)
		if srv == "" {
			http.Error(w, `{"ok":false,"error":"invalid HTTPS server"}`, http.StatusBadRequest)
			return
		}
		lumaSsoMu.Lock()
		rec := readLumaSsoRecord()
		if body.SignedOut || strings.TrimSpace(body.Token) == "" {
			rec = lumaSsoRecord{Server: srv, SignedOut: true, UpdatedAt: time.Now().UnixMilli()}
		} else {
			rec.Token = strings.TrimSpace(body.Token)
			rec.Server = srv
			rec.SignedOut = false
			rec.UpdatedAt = time.Now().UnixMilli()
			if body.Profile != nil {
				rec.Profile = mergeProfileFromMap(rec.Profile, body.Profile)
			}
		}
		err := writeLumaSsoRecord(rec)
		lumaSsoMu.Unlock()
		if err != nil {
			http.Error(w, `{"ok":false,"error":"failed to persist SSO session"}`, http.StatusInternalServerError)
			return
		}
		_ = json.NewEncoder(w).Encode(publicSsoSession(rec))
	})

	mux.HandleFunc("POST /api/kernel/luma-id/logout", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		lumaSsoMu.Lock()
		rec := readLumaSsoRecord()
		token := rec.Token
		srv := normalizeLumaIDServer(rec.Server)
		cleared := lumaSsoRecord{Server: rec.Server, SignedOut: true, UpdatedAt: time.Now().UnixMilli()}
		if err := writeLumaSsoRecord(cleared); err != nil {
			lumaSsoMu.Unlock()
			http.Error(w, "Не удалось завершить локальный сеанс", 500)
			return
		}
		lumaSsoMu.Unlock()

		if token != "" && srv != "" {
			revoked := false
			if devID, ok := rec.Profile["device"].(string); ok && strings.TrimSpace(devID) != "" {
				bodyBytes, _ := json.Marshal(map[string]string{"id": strings.TrimSpace(devID)})
				req, err := http.NewRequest(http.MethodPost, srv+"/v1/revoke", bytes.NewReader(bodyBytes))
				if err == nil {
					req.Header.Set("Content-Type", "application/json")
					req.Header.Set("Authorization", "Bearer "+token)
					resp, err := lumaSsoHTTP.Do(req)
					if err == nil {
						revoked = resp.StatusCode >= 200 && resp.StatusCode < 300
						_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
						resp.Body.Close()
					}
				}
			}
			if !revoked {
				req, err := http.NewRequest(http.MethodPost, srv+"/v1/logout", bytes.NewReader([]byte("{}")))
				if err == nil {
					req.Header.Set("Content-Type", "application/json")
					req.Header.Set("Authorization", "Bearer "+token)
					resp, err := lumaSsoHTTP.Do(req)
					if err == nil {
						_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
						resp.Body.Close()
					}
				}
			}
		}
		_ = json.NewEncoder(w).Encode(publicSsoSession(cleared))
	})

	mux.HandleFunc("POST /api/kernel/luma-id/api", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var reqBody struct {
			Op      string                 `json:"op"`
			Server  string                 `json:"server"`
			Payload map[string]interface{} `json:"payload"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 512<<10)).Decode(&reqBody); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Неверный запрос"})
			return
		}
		op := strings.TrimSpace(reqBody.Op)
		if !lumaSsoAllowedOps[op] {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Недопустимая операция"})
			return
		}

		lumaSsoMu.Lock()
		rec := readLumaSsoRecord()
		lumaSsoMu.Unlock()

		srv := normalizeLumaIDServer(reqBody.Server)
		if srv == "" {
			srv = normalizeLumaIDServer(rec.Server)
		}
		if srv == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Укажите HTTPS-адрес сервера Luma ID"})
			return
		}

		payload := reqBody.Payload
		if payload == nil {
			payload = map[string]interface{}{}
		}
		if dev, _ := payload["device"].(string); strings.TrimSpace(dev) == "" {
			payload["device"] = "windows · os"
		}
		rawPayload, err := json.Marshal(payload)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Ошибка сериализации"})
			return
		}

		outReq, err := http.NewRequestWithContext(r.Context(), http.MethodPost, srv+"/v1/"+op, bytes.NewReader(rawPayload))
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		outReq.Header.Set("Content-Type", "application/json")
		if rec.Token != "" && !rec.SignedOut && srv == normalizeLumaIDServer(rec.Server) {
			outReq.Header.Set("Authorization", "Bearer "+rec.Token)
		}
		resp, err := lumaSsoHTTP.Do(outReq)
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Сервер Luma ID недоступен"})
			return
		}
		defer resp.Body.Close()
		rawResp, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Ошибка ответа сервера"})
			return
		}

		if op == "me" && resp.StatusCode == http.StatusUnauthorized && srv == normalizeLumaIDServer(rec.Server) {
			lumaSsoMu.Lock()
			if cur := readLumaSsoRecord(); cur.Token == rec.Token && cur.Token != "" {
				if err := writeLumaSsoRecord(lumaSsoRecord{Server: srv, SignedOut: true, UpdatedAt: time.Now().UnixMilli()}); err != nil {
					lumaSsoMu.Unlock()
					http.Error(w, "Не удалось сохранить выход", 500)
					return
				}
			}
			lumaSsoMu.Unlock()
		}
		var parsed map[string]interface{}
		if resp.StatusCode >= 200 && resp.StatusCode < 300 && json.Unmarshal(rawResp, &parsed) == nil {
			lumaSsoMu.Lock()
			cur := readLumaSsoRecord()
			if cur.Token != rec.Token || cur.SignedOut != rec.SignedOut {
				lumaSsoMu.Unlock()
				http.Error(w, "Сеанс изменился", 409)
				return
			}
			changed := false
			switch op {
			case "login", "verify", "reset", "poll":
				if tok, ok := parsed["token"].(string); ok && tok != "" {
					cur.Token = tok
					cur.Profile = nil
					cur.Server = srv
					cur.SignedOut = false
					if u, ok := parsed["user"].(map[string]interface{}); ok {
						cur.Profile = mergeProfileFromMap(cur.Profile, u)
					} else if _, hasID := parsed["id"]; hasID {
						cur.Profile = mergeProfileFromMap(cur.Profile, parsed)
					}
					changed = true
				}
			case "me":
				if !cur.SignedOut && cur.Token != "" {
					cur.Profile = mergeProfileFromMap(cur.Profile, parsed)
					changed = true
				}
			case "profile":
				if !cur.SignedOut && cur.Token != "" {
					cur.Profile = mergeProfileFromMap(cur.Profile, payload)
					cur.Profile = mergeProfileFromMap(cur.Profile, parsed)
					changed = true
				}
			case "logout":
				cur = lumaSsoRecord{Server: srv, SignedOut: true}
				changed = true
			}
			if changed {
				cur.UpdatedAt = time.Now().UnixMilli()
				if err := writeLumaSsoRecord(cur); err != nil {
					lumaSsoMu.Unlock()
					http.Error(w, "Не удалось сохранить сеанс Luma ID", 500)
					return
				}
			}
			lumaSsoMu.Unlock()
		}

		w.WriteHeader(resp.StatusCode)
		_, _ = w.Write(rawResp)
	})
}

func lumaSsoDir() (string, error) {
	if base := os.Getenv("LOCALAPPDATA"); base != "" {
		return filepath.Join(base, "Luma"), nil
	}
	cfg, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(cfg, "Luma"), nil
}
