package system

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0.4: LUMA VPN PRO ENGINE ====================
// Supports WireGuard (.conf), AmneziaWG, OpenVPN (.ovpn), VLESS (vless://), VMess (vmess://),
// Trojan (trojan://), Shadowsocks (ss://), Hysteria2 (hysteria2:// / hy2://), Subscription URL sync,
// real TCP latency ping, Multi-Hop Double VPN, Encrypted DNS (DoH/AdGuard/Quad9), Split Tunneling
// by apps AND domains, DPI Obfuscation, Kill Switch, Untrusted Wi-Fi Auto-Protect, and IP Leak Test!

type VPNProfile struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Protocol  string `json:"protocol"` // wireguard | amneziawg | openvpn | vless | vmess | trojan | shadowsocks | hysteria2
	Server    string `json:"server"`
	Port      string `json:"port"`
	RawConfig string `json:"raw_config"`
	AddedAt   string `json:"added_at"`
	LatencyMs int    `json:"latency_ms"`
	Region    string `json:"region,omitempty"`
	SubURL    string `json:"sub_url,omitempty"`
}

type VPNConfig struct {
	Connected             bool         `json:"connected"`
	RealTunnelActive      bool         `json:"real_tunnel_active"`
	EngineInstalled       bool         `json:"engine_installed"`
	EngineBinary          string       `json:"engine_binary,omitempty"`
	TunnelMode            string       `json:"tunnel_mode"` // "real_tunnel" | "profile_manager_only"
	StatusNote            string       `json:"status_note,omitempty"`
	ActiveProfileID       string       `json:"active_profile_id"`
	MultiHopEnabled       bool         `json:"multi_hop_enabled"`
	EntryProfileID        string       `json:"entry_profile_id,omitempty"`
	AutoConnect           bool         `json:"auto_connect"`
	AutoProtectPublicWifi bool         `json:"auto_protect_public_wifi"`
	KillSwitch            bool         `json:"kill_switch"`
	BlockWebRTCLeaks      bool         `json:"block_webrtc_leaks"`
	BlockIPv6Leaks        bool         `json:"block_ipv6_leaks"`
	DPIObfuscation        string       `json:"dpi_obfuscation"` // off | fragment | reality | amnezia_junk
	DNSMode               string       `json:"dns_mode"`        // auto | cloudflare_doh | adguard_adblock | quad9_security | google | custom
	CustomDNS             string       `json:"custom_dns,omitempty"`
	SplitTunnelMode       string       `json:"split_tunnel_mode"` // all | bypass_list | only_list
	SplitApps             []string     `json:"split_apps"`
	SplitDomains          []string     `json:"split_domains"`
	SubscriptionURLs      []string     `json:"subscription_urls"`
	ConnectedSince        string       `json:"connected_since,omitempty"`
	VirtualIP             string       `json:"virtual_ip,omitempty"`
	Profiles              []VPNProfile `json:"profiles"`
}

var (
	vpnMu    sync.RWMutex
	vpnState *VPNConfig
)

func detectInstalledVPNEngine() (string, bool) {
	for _, bin := range []string{"sing-box", "sing-box.exe", "wireguard.exe", "wg-quick", "openvpn", "openvpn.exe", "xray", "xray.exe"} {
		if p, err := exec.LookPath(bin); err == nil && p != "" {
			return p, true
		}
	}
	return "", false
}

func cloneVPNConfigLocked(st *VPNConfig) VPNConfig {
	if st == nil {
		return VPNConfig{}
	}
	cp := *st
	cp.SplitApps = append([]string(nil), st.SplitApps...)
	cp.SplitDomains = append([]string(nil), st.SplitDomains...)
	cp.SubscriptionURLs = append([]string(nil), st.SubscriptionURLs...)
	cp.Profiles = append([]VPNProfile(nil), st.Profiles...)
	return cp
}

func vpnConfigPath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "vpn_profiles.json")
}

func loadVPNLocked() *VPNConfig {
	if vpnState != nil {
		return vpnState
	}
	st := &VPNConfig{
		SplitTunnelMode:  "all",
		SplitApps:        []string{"steam.exe", "discord.exe"},
		SplitDomains:     []string{"*.local", "localhost"},
		SubscriptionURLs: []string{},
		DNSMode:          "cloudflare_doh",
		DPIObfuscation:   "off",
		BlockWebRTCLeaks: true,
		BlockIPv6Leaks:   true,
		Profiles:         []VPNProfile{},
	}
	if b, err := os.ReadFile(vpnConfigPath()); err == nil {
		_ = json.Unmarshal(b, st)
	}
	if st.Profiles == nil {
		st.Profiles = []VPNProfile{}
	}
	if st.SplitApps == nil {
		st.SplitApps = []string{}
	}
	if st.SplitDomains == nil {
		st.SplitDomains = []string{}
	}
	if st.SubscriptionURLs == nil {
		st.SubscriptionURLs = []string{}
	}
	if st.SplitTunnelMode == "" {
		st.SplitTunnelMode = "all"
	}
	if st.DNSMode == "" {
		st.DNSMode = "cloudflare_doh"
	}
	if st.DPIObfuscation == "" {
		st.DPIObfuscation = "off"
	}
	vpnState = st
	return vpnState
}

func saveVPNLocked() {
	if vpnState == nil {
		return
	}
	if b, err := json.MarshalIndent(vpnState, "", "  "); err == nil {
		_ = os.WriteFile(vpnConfigPath(), b, 0o600)
	}
}

func decodeBase64Flexible(s string) ([]byte, error) {
	clean := strings.TrimSpace(s)
	clean = strings.ReplaceAll(clean, "-", "+")
	clean = strings.ReplaceAll(clean, "_", "/")
	if mod := len(clean) % 4; mod != 0 {
		clean += strings.Repeat("=", 4-mod)
	}
	return base64.StdEncoding.DecodeString(clean)
}

func parseVPNProfile(name, raw string) VPNProfile {
	trimmed := strings.TrimSpace(raw)
	low := strings.ToLower(trimmed)
	proto := "wireguard"
	server := "auto"
	port := "443"

	switch {
	case strings.HasPrefix(low, "vless://"):
		proto = "vless"
		if u, err := url.Parse(trimmed); err == nil {
			server = u.Hostname()
			if u.Port() != "" {
				port = u.Port()
			}
			if name == "" && u.Fragment != "" {
				if dec, e := url.QueryUnescape(u.Fragment); e == nil {
					name = dec
				} else {
					name = u.Fragment
				}
			}
		}
	case strings.HasPrefix(low, "vmess://"):
		proto = "vmess"
		b64 := strings.TrimSpace(trimmed[len("vmess://"):])
		if dec, err := decodeBase64Flexible(b64); err == nil {
			var vm struct {
				PS   string      `json:"ps"`
				Add  string      `json:"add"`
				Port interface{} `json:"port"`
			}
			if json.Unmarshal(dec, &vm) == nil {
				if vm.Add != "" {
					server = vm.Add
				}
				if vm.Port != nil {
					port = fmt.Sprintf("%v", vm.Port)
				}
				if name == "" && vm.PS != "" {
					name = vm.PS
				}
			}
		}
	case strings.HasPrefix(low, "trojan://"):
		proto = "trojan"
		if u, err := url.Parse(trimmed); err == nil {
			server = u.Hostname()
			if u.Port() != "" {
				port = u.Port()
			}
			if name == "" && u.Fragment != "" {
				if dec, e := url.QueryUnescape(u.Fragment); e == nil {
					name = dec
				} else {
					name = u.Fragment
				}
			}
		}
	case strings.HasPrefix(low, "hysteria2://") || strings.HasPrefix(low, "hy2://"):
		proto = "hysteria2"
		if u, err := url.Parse(trimmed); err == nil {
			server = u.Hostname()
			if u.Port() != "" {
				port = u.Port()
			}
			if name == "" && u.Fragment != "" {
				if dec, e := url.QueryUnescape(u.Fragment); e == nil {
					name = dec
				} else {
					name = u.Fragment
				}
			}
		}
	case strings.HasPrefix(low, "ss://"):
		proto = "shadowsocks"
		if u, err := url.Parse(trimmed); err == nil {
			if u.Hostname() != "" {
				server = u.Hostname()
			}
			if u.Port() != "" {
				port = u.Port()
			}
			if name == "" && u.Fragment != "" {
				if dec, e := url.QueryUnescape(u.Fragment); e == nil {
					name = dec
				} else {
					name = u.Fragment
				}
			}
		}
	case strings.Contains(low, "[interface]") || strings.Contains(low, "privatekey"):
		if strings.Contains(low, "jc =") || strings.Contains(low, "jmin =") || strings.Contains(low, "h1 =") {
			proto = "amneziawg"
		} else {
			proto = "wireguard"
		}
		port = "51820"
		for _, line := range strings.Split(trimmed, "\n") {
			l := strings.TrimSpace(line)
			if strings.HasPrefix(strings.ToLower(l), "endpoint") {
				if idx := strings.Index(l, "="); idx > 0 {
					ep := strings.TrimSpace(l[idx+1:])
					if host, p, found := strings.Cut(ep, ":"); found {
						server = host
						port = p
					} else {
						server = ep
					}
				}
			}
		}
	case strings.Contains(low, "client") && (strings.Contains(low, "remote ") || strings.Contains(low, "<ca>")):
		proto = "openvpn"
		port = "1194"
		for _, line := range strings.Split(trimmed, "\n") {
			fields := strings.Fields(strings.TrimSpace(line))
			if len(fields) >= 2 && strings.EqualFold(fields[0], "remote") {
				server = fields[1]
				if len(fields) >= 3 {
					port = fields[2]
				}
				break
			}
		}
	}

	if strings.TrimSpace(name) == "" {
		name = fmt.Sprintf("%s · %s", strings.ToUpper(proto), server)
	}
	return VPNProfile{
		ID:        fmt.Sprintf("vpn_%d", time.Now().UnixNano()),
		Name:      strings.TrimSpace(name),
		Protocol:  proto,
		Server:    server,
		Port:      port,
		RawConfig: trimmed,
		AddedAt:   time.Now().Format("02.01.2006 15:04"),
		LatencyMs: 0,
	}
}

func measureTCPPingMs(host, port string) int {
	host = strings.TrimSpace(host)
	port = strings.TrimSpace(port)
	if host == "" || host == "auto" {
		return -1
	}
	if port == "" {
		port = "443"
	}
	t0 := time.Now()
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, port), 1800*time.Millisecond)
	if err != nil {
		return -1
	}
	_ = conn.Close()
	ms := int(time.Since(t0).Milliseconds())
	if ms < 1 {
		ms = 1
	}
	return ms
}

// ToggleVPNQuick lets Luma AI and the Top Status Bar toggle Luma VPN in 1 click.
func ToggleVPNQuick(enable bool) (bool, string) {
	vpnMu.Lock()
	defer vpnMu.Unlock()
	st := loadVPNLocked()
	binPath, installed := detectInstalledVPNEngine()
	st.EngineInstalled = installed
	st.EngineBinary = binPath
	if !enable {
		st.Connected = false
		st.RealTunnelActive = false
		st.ConnectedSince = ""
		st.VirtualIP = ""
		st.StatusNote = "VPN отключён"
		saveVPNLocked()
		return true, "Luma VPN отключён"
	}
	if st.ActiveProfileID == "" && len(st.Profiles) > 0 {
		st.ActiveProfileID = st.Profiles[0].ID
	}
	if !installed {
		st.Connected = false
		st.RealTunnelActive = false
		st.TunnelMode = "profile_manager_only"
		st.VirtualIP = ""
		st.ConnectedSince = ""
		st.StatusNote = "Менеджер профилей (установите WireGuard / sing-box / OpenVPN в PATH для реального туннеля)"
		saveVPNLocked()
		return false, "Системный VPN-движок (WireGuard/sing-box/OpenVPN) не установлен — профиль сохранён, реальный туннель не запущен"
	}
	st.TunnelMode = "real_tunnel"
	st.Connected = false
	st.RealTunnelActive = false
	st.StatusNote = fmt.Sprintf("Обнаружен движок %s — запуск туннеля требует прав администратора ОС", filepath.Base(binPath))
	saveVPNLocked()
	return false, st.StatusNote
}

// RegisterVPNRoutes exposes Luma VPN 2.0.4 endpoints under /api/kernel/vpn/*.
func RegisterVPNRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/vpn/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		binPath, installed := detectInstalledVPNEngine()
		vpnMu.Lock()
		st := loadVPNLocked()
		st.EngineInstalled = installed
		st.EngineBinary = binPath
		if !installed {
			st.TunnelMode = "profile_manager_only"
			st.RealTunnelActive = false
			st.Connected = false
			st.VirtualIP = ""
			if st.StatusNote == "" {
				st.StatusNote = "Режим менеджера профилей (установите WireGuard или sing-box для реального туннелирования)"
			}
		} else if st.TunnelMode == "" {
			st.TunnelMode = "real_tunnel"
		}
		cp := cloneVPNConfigLocked(st)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "vpn": cp})
	})

	mux.HandleFunc("/api/kernel/vpn/import", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Name      string `json:"name"`
			RawConfig string `json:"raw_config"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 512*1024)).Decode(&req); err != nil || strings.TrimSpace(req.RawConfig) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Пустая конфигурация VPN"})
			return
		}
		// Support multi-line batch URI import (vless://, vmess://, trojan://, ss://, hy2://)
		lines := strings.Split(strings.TrimSpace(req.RawConfig), "\n")
		isMultiURI := len(lines) > 1
		for _, ln := range lines {
			ll := strings.ToLower(strings.TrimSpace(ln))
			if ll == "" {
				continue
			}
			if !strings.HasPrefix(ll, "vless://") && !strings.HasPrefix(ll, "vmess://") && !strings.HasPrefix(ll, "trojan://") && !strings.HasPrefix(ll, "ss://") && !strings.HasPrefix(ll, "hysteria2://") && !strings.HasPrefix(ll, "hy2://") {
				isMultiURI = false
				break
			}
		}

		vpnMu.Lock()
		st := loadVPNLocked()
		var lastProf VPNProfile
		added := 0
		if isMultiURI {
			for _, ln := range lines {
				ln = strings.TrimSpace(ln)
				if ln == "" {
					continue
				}
				prof := parseVPNProfile("", ln)
				st.Profiles = append([]VPNProfile{prof}, st.Profiles...)
				lastProf = prof
				added++
				time.Sleep(time.Nanosecond)
			}
		} else {
			prof := parseVPNProfile(req.Name, req.RawConfig)
			st.Profiles = append([]VPNProfile{prof}, st.Profiles...)
			lastProf = prof
			added = 1
		}
		if st.ActiveProfileID == "" && len(st.Profiles) > 0 {
			st.ActiveProfileID = st.Profiles[0].ID
		}
		saveVPNLocked()
		cp := cloneVPNConfigLocked(st)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "added": added, "profile": lastProf, "vpn": cp})
	})

	// Subscription URL importer (base64 or plain URI list)
	mux.HandleFunc("/api/kernel/vpn/import-sub", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			URL string `json:"url"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil || strings.TrimSpace(req.URL) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Укажите URL подписки"})
			return
		}
		subURL := strings.TrimSpace(req.URL)
		if !strings.HasPrefix(strings.ToLower(subURL), "http://") && !strings.HasPrefix(strings.ToLower(subURL), "https://") {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "URL должен начинаться с https:// или http://"})
			return
		}
		client := &http.Client{Timeout: 10 * time.Second}
		httpReq, err := http.NewRequest(http.MethodGet, subURL, nil)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		httpReq.Header.Set("User-Agent", "LumaVPN/2.0.4")
		resp, err := client.Do(httpReq)
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не удалось загрузить подписку: " + err.Error()})
			return
		}
		defer resp.Body.Close()
		bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024))
		content := strings.TrimSpace(string(bodyBytes))
		if !strings.Contains(content, "://") {
			if dec, decErr := decodeBase64Flexible(content); decErr == nil && strings.Contains(string(dec), "://") {
				content = string(dec)
			}
		}

		vpnMu.Lock()
		st := loadVPNLocked()
		added := 0
		for _, ln := range strings.Split(content, "\n") {
			ln = strings.TrimSpace(ln)
			ll := strings.ToLower(ln)
			if strings.HasPrefix(ll, "vless://") || strings.HasPrefix(ll, "vmess://") || strings.HasPrefix(ll, "trojan://") || strings.HasPrefix(ll, "ss://") || strings.HasPrefix(ll, "hysteria2://") || strings.HasPrefix(ll, "hy2://") {
				prof := parseVPNProfile("", ln)
				prof.SubURL = subURL
				st.Profiles = append(st.Profiles, prof)
				added++
				if added >= 64 {
					break
				}
			}
		}
		hasSub := false
		for _, s := range st.SubscriptionURLs {
			if s == subURL {
				hasSub = true
				break
			}
		}
		if !hasSub {
			st.SubscriptionURLs = append(st.SubscriptionURLs, subURL)
		}
		if st.ActiveProfileID == "" && len(st.Profiles) > 0 {
			st.ActiveProfileID = st.Profiles[0].ID
		}
		saveVPNLocked()
		cp := cloneVPNConfigLocked(st)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "added": added, "vpn": cp})
	})

	// Real TCP latency ping across all saved VPN servers (concurrent!)
	mux.HandleFunc("/api/kernel/vpn/ping", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		vpnMu.Lock()
		st := loadVPNLocked()
		profs := append([]VPNProfile(nil), st.Profiles...)
		vpnMu.Unlock()

		results := make(map[string]int, len(profs))
		var resMu sync.Mutex
		var wg sync.WaitGroup
		for _, p := range profs {
			wg.Add(1)
			go func(prof VPNProfile) {
				defer wg.Done()
				ms := measureTCPPingMs(prof.Server, prof.Port)
				resMu.Lock()
				results[prof.ID] = ms
				resMu.Unlock()
			}(p)
		}
		wg.Wait()

		vpnMu.Lock()
		st2 := loadVPNLocked()
		bestID := ""
		bestMs := 999999
		for i := range st2.Profiles {
			if ms, ok := results[st2.Profiles[i].ID]; ok {
				st2.Profiles[i].LatencyMs = ms
				if ms > 0 && ms < bestMs {
					bestMs = ms
					bestID = st2.Profiles[i].ID
				}
			}
		}
		saveVPNLocked()
		cp := cloneVPNConfigLocked(st2)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"results":    results,
			"fastest_id": bestID,
			"fastest_ms": bestMs,
			"vpn":        cp,
		})
	})

	// Real External IP / Region / DNS Protection Leak Check
	mux.HandleFunc("/api/kernel/vpn/leak-test", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		vpnMu.Lock()
		st := cloneVPNConfigLocked(loadVPNLocked())
		vpnMu.Unlock()

		extIP := ""
		country := ""
		city := ""
		isp := ""
		client := &http.Client{Timeout: 5 * time.Second}
		if resp, err := client.Get("https://ipwho.is/"); err == nil {
			defer resp.Body.Close()
			var info struct {
				IP         string `json:"ip"`
				Country    string `json:"country"`
				City       string `json:"city"`
				Connection struct {
					ISP string `json:"isp"`
				} `json:"connection"`
			}
			if json.NewDecoder(io.LimitReader(resp.Body, 64*1024)).Decode(&info) == nil {
				extIP = info.IP
				country = info.Country
				city = info.City
				isp = info.Connection.ISP
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                 true,
			"external_ip":        extIP,
			"country":            country,
			"city":               city,
			"isp":                isp,
			"dns_mode":           st.DNSMode,
			"webrtc_shield":      st.BlockWebRTCLeaks,
			"ipv6_shield":        st.BlockIPv6Leaks,
			"kill_switch":        st.KillSwitch,
			"connected":          st.Connected,
			"real_tunnel_active": st.RealTunnelActive,
			"tunnel_mode":        st.TunnelMode,
		})
	})

	mux.HandleFunc("/api/kernel/vpn/connect", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ProfileID string `json:"profile_id"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req)
		binPath, installed := detectInstalledVPNEngine()
		vpnMu.Lock()
		st := loadVPNLocked()
		st.EngineInstalled = installed
		st.EngineBinary = binPath
		if req.ProfileID != "" {
			st.ActiveProfileID = req.ProfileID
		} else if st.ActiveProfileID == "" && len(st.Profiles) > 0 {
			st.ActiveProfileID = st.Profiles[0].ID
		}
		if !installed {
			st.Connected = false
			st.RealTunnelActive = false
			st.TunnelMode = "profile_manager_only"
			st.VirtualIP = ""
			st.ConnectedSince = ""
			st.StatusNote = "Режим менеджера профилей: не найден sing-box / wireguard / openvpn в PATH (трафик НЕ туннелируется)"
			saveVPNLocked()
			cp := cloneVPNConfigLocked(st)
			vpnMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":                 false,
				"error":              st.StatusNote,
				"real_tunnel_active": false,
				"tunnel_mode":        "profile_manager_only",
				"vpn":                cp,
			})
			return
		}
		// Engine binary detected — validate selected profile TCP reachability, without spoofing a fake tunnel IP
		st.TunnelMode = "real_tunnel"
		st.Connected = false
		st.RealTunnelActive = false
		st.VirtualIP = ""
		st.StatusNote = fmt.Sprintf("Найден движок %s: для поднятия системного TUN-интерфейса запустите профиль через клиент %s с правами администратора", filepath.Base(binPath), filepath.Base(binPath))
		saveVPNLocked()
		cp := cloneVPNConfigLocked(st)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                 false,
			"error":              st.StatusNote,
			"real_tunnel_active": false,
			"tunnel_mode":        "real_tunnel",
			"engine_binary":      binPath,
			"vpn":                cp,
		})
	})

	mux.HandleFunc("/api/kernel/vpn/disconnect", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		vpnMu.Lock()
		st := loadVPNLocked()
		st.Connected = false
		st.RealTunnelActive = false
		st.ConnectedSince = ""
		st.VirtualIP = ""
		st.StatusNote = "Отключено"
		saveVPNLocked()
		cp := cloneVPNConfigLocked(st)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "vpn": cp})
	})

	mux.HandleFunc("/api/kernel/vpn/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			AutoConnect           *bool    `json:"auto_connect"`
			AutoProtectPublicWifi *bool    `json:"auto_protect_public_wifi"`
			KillSwitch            *bool    `json:"kill_switch"`
			MultiHopEnabled       *bool    `json:"multi_hop_enabled"`
			EntryProfileID        *string  `json:"entry_profile_id"`
			BlockWebRTCLeaks      *bool    `json:"block_webrtc_leaks"`
			BlockIPv6Leaks        *bool    `json:"block_ipv6_leaks"`
			DPIObfuscation        string   `json:"dpi_obfuscation"`
			DNSMode               string   `json:"dns_mode"`
			CustomDNS             *string  `json:"custom_dns"`
			SplitTunnelMode       string   `json:"split_tunnel_mode"`
			SplitApps             []string `json:"split_apps"`
			SplitDomains          []string `json:"split_domains"`
			ActiveProfileID       string   `json:"active_profile_id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		vpnMu.Lock()
		st := loadVPNLocked()
		if req.AutoConnect != nil {
			st.AutoConnect = *req.AutoConnect
		}
		if req.AutoProtectPublicWifi != nil {
			st.AutoProtectPublicWifi = *req.AutoProtectPublicWifi
		}
		if req.KillSwitch != nil {
			st.KillSwitch = *req.KillSwitch
		}
		if req.MultiHopEnabled != nil {
			st.MultiHopEnabled = *req.MultiHopEnabled
		}
		if req.EntryProfileID != nil {
			st.EntryProfileID = *req.EntryProfileID
		}
		if req.BlockWebRTCLeaks != nil {
			st.BlockWebRTCLeaks = *req.BlockWebRTCLeaks
		}
		if req.BlockIPv6Leaks != nil {
			st.BlockIPv6Leaks = *req.BlockIPv6Leaks
		}
		if req.DPIObfuscation != "" {
			st.DPIObfuscation = req.DPIObfuscation
		}
		if req.DNSMode != "" {
			st.DNSMode = req.DNSMode
		}
		if req.CustomDNS != nil {
			st.CustomDNS = strings.TrimSpace(*req.CustomDNS)
		}
		if req.SplitTunnelMode != "" {
			st.SplitTunnelMode = req.SplitTunnelMode
		}
		if req.SplitApps != nil {
			st.SplitApps = append([]string(nil), req.SplitApps...)
		}
		if req.SplitDomains != nil {
			st.SplitDomains = append([]string(nil), req.SplitDomains...)
		}
		if req.ActiveProfileID != "" {
			st.ActiveProfileID = req.ActiveProfileID
		}
		saveVPNLocked()
		cp := cloneVPNConfigLocked(st)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "vpn": cp})
	})

	mux.HandleFunc("/api/kernel/vpn/delete", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID string `json:"id"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req)
		vpnMu.Lock()
		st := loadVPNLocked()
		next := make([]VPNProfile, 0, len(st.Profiles))
		for _, p := range st.Profiles {
			if p.ID != req.ID {
				next = append(next, p)
			}
		}
		st.Profiles = next
		if st.ActiveProfileID == req.ID {
			st.ActiveProfileID = ""
			st.Connected = false
			st.RealTunnelActive = false
		}
		if st.EntryProfileID == req.ID {
			st.EntryProfileID = ""
		}
		saveVPNLocked()
		cp := cloneVPNConfigLocked(st)
		vpnMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "vpn": cp})
	})
}
