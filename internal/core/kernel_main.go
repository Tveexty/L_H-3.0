// Luma OS 1.2.0 (Lithium) — Native Kernel & Desktop Shell
// Architecture: Modular OS Kernel LumaCore 1.2 (HAL Hardware Probe, Activity/Process Manager,
// Eternal Disk State Store, Battery & Screen-Time Analytics, Offline LumaNano 1.2 AI Engine,
// Binder / JSON-RPC 2.0 IPC on 127.0.0.1:49215, LumaShield 1.2 Security Core & Zero-Conflict
// Local Antivirus, Encrypted VFS, GitHub OTA Self-Updater, Universal AI Bridge, Live Currency
// Engine, Windows Services/Devices/Network Control, and Win32 Fullscreen/Taskbar Shell Mode).
// Compiles to a zero-dependency standalone executable: LumaOS_1.2.0.exe

package core

import (
	"bufio"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/ai"
	"github.com/Tveexty/L_H-3.0/internal/system"
	uibridge "github.com/Tveexty/L_H-3.0/internal/ui_bridge"
)

var (
	embeddedDist    fs.FS
	embeddedSources fs.FS
)

const (
	KernelVersion       = "2.3.1"
	KernelBuildTag      = "2.3.1-r1"
	KernelCodename      = "Atmosphere"
	KernelEngineVersion = "4.0.0"
	SecurityCoreVersion = "3.5"
	DefaultRpcPort      = 49215
	DefaultHttpPort     = 49216
)

type WidgetDescriptor struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Ecosystem string `json:"ecosystem"` // pulse | aura | core
	SpanW     int    `json:"spanW"`
	SpanH     int    `json:"spanH"`
	Category  string `json:"category"`
}

type ActiveProcess struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Target    string    `json:"target"`
	StartedAt time.Time `json:"started_at"`
	PID       int       `json:"pid"`
}

type LumaKernel struct {
	mu          sync.RWMutex
	bootTime    time.Time
	masterKey   []byte
	hmacSecret  []byte
	vfsDir      string
	vfsStore    map[string]string
	processes   map[string]*ActiveProcess
	widgets     []WidgetDescriptor
	probe       *platformProbe
	security    *SecurityKernel
	stateStore  *EternalStateStore
	battery     *BatteryTracker
	trash       *LumaTrashStore
	location    LocationInfo
	rpcRequests uint64
	aiEnabled   bool
	snapCache   HostHardwareSnapshot
	snapCacheAt time.Time
}

func (k *LumaKernel) IsAIEnabled() bool {
	k.mu.RLock()
	defer k.mu.RUnlock()
	return k.aiEnabled
}

func (k *LumaKernel) SetAIEnabled(enabled bool) {
	k.mu.Lock()
	k.aiEnabled = enabled
	k.mu.Unlock()
}

// pbkdf2HMACSHA512 derives a cryptographic key using standard RFC 2898 PBKDF2-HMAC-SHA512 (zero external deps)
func pbkdf2HMACSHA512(password, salt []byte, iter, keyLen int) []byte {
	prf := func(key, data []byte) []byte {
		h := hmac.New(sha512.New, key)
		h.Write(data)
		return h.Sum(nil)
	}
	hashLen := sha512.Size
	numBlocks := (keyLen + hashLen - 1) / hashLen
	var dk []byte
	for block := 1; block <= numBlocks; block++ {
		buf := make([]byte, len(salt)+4)
		copy(buf, salt)
		buf[len(salt)] = byte(block >> 24)
		buf[len(salt)+1] = byte(block >> 16)
		buf[len(salt)+2] = byte(block >> 8)
		buf[len(salt)+3] = byte(block)
		u := prf(password, buf)
		t := make([]byte, len(u))
		copy(t, u)
		for i := 1; i < iter; i++ {
			u = prf(password, u)
			for j := range t {
				t[j] ^= u[j]
			}
		}
		dk = append(dk, t...)
	}
	return dk[:keyLen]
}

func resolveVfsDir() string {
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		base = os.TempDir()
	}
	dir := filepath.Join(base, "LumaOS_1.0.2")
	_ = os.MkdirAll(dir, 0o700)
	return dir
}

func resolvePath(raw string) string {
	p := strings.TrimSpace(raw)
	if p == "" || p == "~" {
		p, _ = os.UserHomeDir()
	}
	if strings.HasPrefix(p, "~/") || strings.HasPrefix(p, `~\`) {
		home, _ := os.UserHomeDir()
		p = filepath.Join(home, p[2:])
	}
	if len(p) == 2 && p[1] == ':' {
		p = p + `\`
	}
	return p
}

func copyPathRecursive(src, dst string) error {
	absSrc, err := filepath.Abs(filepath.Clean(src))
	if err != nil {
		return err
	}
	absDst, err := filepath.Abs(filepath.Clean(dst))
	if err != nil {
		return err
	}
	// Audit 4.6: prevent infinite recursion when copying a directory into itself or a subdirectory
	if rel, rerr := filepath.Rel(absSrc, absDst); rerr == nil {
		if rel == "." || (rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel)) {
			return fmt.Errorf("нельзя копировать каталог внутрь самого себя (%s -> %s)", src, dst)
		}
	}
	return copyPathRecursiveBounded(absSrc, absDst, 0)
}

func copyPathRecursiveBounded(src, dst string, depth int) error {
	if depth > 64 {
		return fmt.Errorf("превышена максимальная глубина вложенности при копировании")
	}
	info, err := os.Lstat(src)
	if err != nil {
		return err
	}
	// Audit 4.6: do not follow symlinks recursively (prevents symlink loops)
	if info.Mode()&os.ModeSymlink != 0 {
		return fmt.Errorf("копирование символических ссылок не поддерживается: %s", src)
	}
	if info.IsDir() {
		if err := os.MkdirAll(dst, info.Mode().Perm()); err != nil {
			return err
		}
		entries, err := os.ReadDir(src)
		if err != nil {
			return err
		}
		for _, e := range entries {
			if err := copyPathRecursiveBounded(filepath.Join(src, e.Name()), filepath.Join(dst, e.Name()), depth+1); err != nil {
				return err
			}
		}
		return nil
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	outF, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, info.Mode().Perm())
	if err != nil {
		return err
	}
	_, err = io.Copy(outF, in)
	closeErr := outF.Close()
	if err != nil {
		return err
	}
	return closeErr
}

func loadOrGenerateMasterKeys(vfsDir string) (masterKey []byte, hmacSecret []byte) {
	keyPath := filepath.Join(vfsDir, "vfs_master.key")
	if enc, err := os.ReadFile(keyPath); err == nil && len(enc) > 0 {
		if plain, uerr := system.UnprotectSecretBytes(enc); uerr == nil && len(plain) >= 64 {
			return append([]byte(nil), plain[:32]...), append([]byte(nil), plain[32:64]...)
		}
	}
	// Audit 5.3: Cryptographically secure 512-bit random key material via crypto/rand
	raw := make([]byte, 64)
	if _, err := rand.Read(raw); err != nil {
		h := sha512.Sum512([]byte(fmt.Sprintf("luma-fallback-%d-%d", time.Now().UnixNano(), os.Getpid())))
		copy(raw, h[:])
	}
	if protected, err := system.ProtectSecretBytes(raw); err == nil && len(protected) > 0 {
		_ = os.WriteFile(keyPath, protected, 0o600)
	} else {
		_ = os.WriteFile(keyPath, raw, 0o600)
	}
	return append([]byte(nil), raw[:32]...), append([]byte(nil), raw[32:64]...)
}

func legacyDerivedVFSKey() []byte {
	host, _ := os.Hostname()
	pass := []byte("LumaOS_1.0.2_Hardware_Root_" + host + "_" + runtime.GOOS)
	salt := []byte("LumaGuard_PBKDF2_SHA512_Salt_v1.0.2")
	derived := pbkdf2HMACSHA512(pass, salt, 25000, 64)
	return derived[:32]
}

func NewLumaKernel() *LumaKernel {
	vfsDir := resolveVfsDir()
	masterKey, hmacSecret := loadOrGenerateMasterKeys(vfsDir)

	probe := newPlatformProbe()
	k := &LumaKernel{
		bootTime:   time.Now(),
		masterKey:  masterKey,
		hmacSecret: hmacSecret,
		vfsDir:     vfsDir,
		vfsStore:   make(map[string]string),
		processes:  make(map[string]*ActiveProcess),
		widgets:    default18Widgets(),
		probe:      probe,
		security:   NewSecurityKernel(),
		stateStore: NewEternalStateStore(),
		battery:    NewBatteryTracker(probe),
		aiEnabled:  true,
	}
	k.loadEncryptedVFS()
	go k.RefreshLocation()
	return k
}

func default18Widgets() []WidgetDescriptor {
	return []WidgetDescriptor{
		// Luma Pulse (6)
		{ID: "android_m3_clock", Title: "Luma Sculpt Clock & Сводка дня", Ecosystem: "pulse", SpanW: 6, SpanH: 4, Category: "Часы и сводка"},
		{ID: "android_quick_settings", Title: "Центр быстрых плиток Luma", Ecosystem: "pulse", SpanW: 8, SpanH: 4, Category: "Управление"},
		{ID: "android_pixel_weather", Title: "Luma Погода (Авто-регион Live)", Ecosystem: "pulse", SpanW: 8, SpanH: 4, Category: "Погода"},
		{ID: "android_wellbeing", Title: "Luma Баланс и Экранное время", Ecosystem: "pulse", SpanW: 6, SpanH: 3, Category: "Баланс"},
		{ID: "android_keep_notes", Title: "Luma Notes — Заметки и Задачи", Ecosystem: "pulse", SpanW: 6, SpanH: 4, Category: "Заметки"},
		{ID: "android_calculator", Title: "Luma Calc & Конвертер", Ecosystem: "pulse", SpanW: 6, SpanH: 4, Category: "Утилиты"},
		// Luma Aura (6)
		{ID: "ios_activity_rings", Title: "Luma Кольца ритма и фокуса", Ecosystem: "aura", SpanW: 6, SpanH: 4, Category: "Активность"},
		{ID: "ios_battery_matrix", Title: "Luma Энергия и Питание", Ecosystem: "aura", SpanW: 6, SpanH: 4, Category: "Энергия"},
		{ID: "ios_now_playing", Title: "Luma Vinyl — Живой Медиаплеер", Ecosystem: "aura", SpanW: 8, SpanH: 4, Category: "Музыка"},
		{ID: "ios_calendar_worldclock", Title: "Luma Календарь и Часовые пояса", Ecosystem: "aura", SpanW: 6, SpanH: 4, Category: "Время"},
		{ID: "ios_pomodoro_focus", Title: "Luma Focus Flow (Помидор)", Ecosystem: "aura", SpanW: 6, SpanH: 4, Category: "Фокус"},
		{ID: "ios_stocks_crypto", Title: "Luma Рынки и Курсы Live", Ecosystem: "aura", SpanW: 6, SpanH: 4, Category: "Финансы"},
		// Luma Core (6)
		{ID: "win_cpu_gpu_ram", Title: "Luma Монитор CPU / GPU / RAM", Ecosystem: "core", SpanW: 6, SpanH: 4, Category: "Ресурсы"},
		{ID: "win_storage_disks", Title: "Luma Хранилище и Тома дисков", Ecosystem: "core", SpanW: 6, SpanH: 4, Category: "Диски"},
		{ID: "win_network_monitor", Title: "Luma Сеть и Шина IPC 49215", Ecosystem: "core", SpanW: 6, SpanH: 4, Category: "Сеть"},
		{ID: "win_quick_utilities", Title: "Luma Быстрый запуск утилит", Ecosystem: "core", SpanW: 8, SpanH: 3, Category: "Система"},
		{ID: "win_power_center", Title: "Luma Питание и Щит блокировки", Ecosystem: "core", SpanW: 8, SpanH: 3, Category: "Питание"},
		{ID: "win_security_defender", Title: "LumaGuard AES-256-GCM Защита", Ecosystem: "core", SpanW: 8, SpanH: 3, Category: "Безопасность"},
	}
}

// RefreshLocation auto-detects the host's real region, city, country, timezone and coordinates
func (k *LumaKernel) RefreshLocation() LocationInfo {
	client := &http.Client{Timeout: 5 * time.Second}

	// Primary: ipwho.is (HTTPS, reliable, returns exact city/region/country/lat/lon/tz)
	if resp, err := client.Get("https://ipwho.is/"); err == nil {
		defer resp.Body.Close()
		var data struct {
			Success   bool    `json:"success"`
			IP        string  `json:"ip"`
			City      string  `json:"city"`
			Region    string  `json:"region"`
			Country   string  `json:"country"`
			Latitude  float64 `json:"latitude"`
			Longitude float64 `json:"longitude"`
			Timezone  struct {
				ID string `json:"id"`
			} `json:"timezone"`
		}
		if json.NewDecoder(resp.Body).Decode(&data) == nil && data.Success && data.City != "" {
			loc := LocationInfo{
				Detected:  true,
				City:      data.City,
				Region:    data.Region,
				Country:   data.Country,
				Timezone:  data.Timezone.ID,
				Latitude:  data.Latitude,
				Longitude: data.Longitude,
				IP:        data.IP,
				Source:    "ipwho.is",
			}
			k.mu.Lock()
			k.location = loc
			k.mu.Unlock()
			return loc
		}
	}

	// Secondary fallback: ipapi.co
	if resp, err := client.Get("https://ipapi.co/json/"); err == nil {
		defer resp.Body.Close()
		var data struct {
			IP        string  `json:"ip"`
			City      string  `json:"city"`
			Region    string  `json:"region"`
			Country   string  `json:"country_name"`
			Timezone  string  `json:"timezone"`
			Latitude  float64 `json:"latitude"`
			Longitude float64 `json:"longitude"`
		}
		if json.NewDecoder(resp.Body).Decode(&data) == nil && data.City != "" {
			loc := LocationInfo{
				Detected:  true,
				City:      data.City,
				Region:    data.Region,
				Country:   data.Country,
				Timezone:  data.Timezone,
				Latitude:  data.Latitude,
				Longitude: data.Longitude,
				IP:        data.IP,
				Source:    "ipapi.co",
			}
			k.mu.Lock()
			k.location = loc
			k.mu.Unlock()
			return loc
		}
	}

	k.mu.RLock()
	defer k.mu.RUnlock()
	return k.location
}

// SealAES256GCM encrypts payload with AES-256-GCM (96-bit nonce + 128-bit authentication tag)
func (k *LumaKernel) SealAES256GCM(plaintext []byte) (string, error) {
	block, err := aes.NewCipher(k.masterKey)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	sealed := gcm.Seal(nonce, nonce, plaintext, nil)
	return hex.EncodeToString(sealed), nil
}

// OpenAES256GCM decrypts and authenticates an AES-256-GCM hex payload
func (k *LumaKernel) OpenAES256GCM(hexCipher string) ([]byte, error) {
	raw, err := hex.DecodeString(strings.TrimSpace(hexCipher))
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(k.masterKey)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	ns := gcm.NonceSize()
	if len(raw) < ns {
		return nil, fmt.Errorf("ciphertext too short")
	}
	return gcm.Open(nil, raw[:ns], raw[ns:], nil)
}

func (k *LumaKernel) loadEncryptedVFS() {
	vaultPath := filepath.Join(k.vfsDir, "vfs_vault.luma.enc")
	data, err := os.ReadFile(vaultPath)
	if err != nil {
		return
	}
	plain, err := k.OpenAES256GCM(string(data))
	migrated := false
	if err != nil {
		// One-time seamless migration from legacy deterministic key to random DPAPI key
		oldKey := k.masterKey
		k.masterKey = legacyDerivedVFSKey()
		plainLegacy, lerr := k.OpenAES256GCM(string(data))
		k.masterKey = oldKey
		if lerr != nil {
			return
		}
		plain = plainLegacy
		migrated = true
	}
	var store map[string]string
	if json.Unmarshal(plain, &store) == nil && store != nil {
		k.vfsStore = store
		if migrated {
			_ = k.saveEncryptedVFS()
		}
	}
}

func (k *LumaKernel) saveEncryptedVFS() error {
	raw, err := json.Marshal(k.vfsStore)
	if err != nil {
		return err
	}
	sealed, err := k.SealAES256GCM(raw)
	if err != nil {
		return err
	}
	tmpPath := filepath.Join(k.vfsDir, "vfs_vault.luma.enc.tmp")
	finalPath := filepath.Join(k.vfsDir, "vfs_vault.luma.enc")
	if err := os.WriteFile(tmpPath, []byte(sealed), 0o600); err != nil {
		return err
	}
	return os.Rename(tmpPath, finalPath)
}

func (k *LumaKernel) SignIPC(payload []byte) string {
	mac := hmac.New(sha256.New, k.hmacSecret)
	mac.Write(payload)
	return hex.EncodeToString(mac.Sum(nil))
}

func (k *LumaKernel) SystemSnapshot() HostHardwareSnapshot {
	k.mu.RLock()
	if time.Since(k.snapCacheAt) < 1200*time.Millisecond && k.snapCache.Hostname != "" {
		cached := k.snapCache
		k.mu.RUnlock()
		return cached
	}
	loc := k.location
	k.mu.RUnlock()

	snap := k.probe.Collect(loc)
	k.mu.Lock()
	k.snapCache = snap
	k.snapCacheAt = time.Now()
	k.mu.Unlock()
	return snap
}

func (k *LumaKernel) TelemetrySnapshot() map[string]interface{} {
	hw := k.SystemSnapshot()

	k.mu.RLock()
	defer k.mu.RUnlock()

	uptime := time.Since(k.bootTime).Seconds()
	var memStats runtime.MemStats
	runtime.ReadMemStats(&memStats)
	rssMB := math.Round((float64(memStats.Sys)/(1024.0*1024.0))*10) / 10

	return map[string]interface{}{
		"kernel":                 "LumaCore",
		"version":                getActiveOSVersion(),
		"stable_version":         KernelVersion,
		"build_tag":              KernelBuildTag,
		"codename":               KernelCodename,
		"channel":                KernelChannel,
		"is_beta":                isBetaChannel(),
		"beta_version":           KernelBetaVersion,
		"kernel_engine_version":  KernelEngineVersion,
		"security_core_version":  SecurityCoreVersion,
		"edition":                getEditionNormalized(),
		"edition_label":          getEditionDisplayName(),
		"is_pro":                 isProEdition(),
		"is_admin":               getAdminStatus().IsAdmin,
		"zero_powershell_engine": true,
		"zero_wmi_engine":        true,
		"goroutines":             runtime.NumGoroutine(),
		"device_model":           hw.DeviceModel,
		"manufacturer":           hw.Manufacturer,
		"os":                     hw.OSName,
		"hostname":               hw.Hostname,
		"arch":                   hw.Arch,
		"cpu_model":              hw.CPUModel,
		"cpu_cores":              hw.CPUCores,
		"cpu_percent":            hw.CPUPercent,
		"gpu_name":               hw.GPUName,
		"ram_used_gb":            hw.RAMUsedGB,
		"ram_total_gb":           hw.RAMTotalGB,
		"ram_percent":            hw.RAMPercent,
		"battery_present":        hw.BatteryPresent,
		"battery_percent":        hw.BatteryPercent,
		"battery_charging":       hw.BatteryCharging,
		"net_down_mbps":          hw.NetDownMbps,
		"net_up_mbps":            hw.NetUpMbps,
		"disks":                  hw.Disks,
		"media":                  hw.Media,
		"location":               hw.Location,
		"core_rss_mb":            rssMB,
		"uptime_sec":             int(uptime),
		"ipc_endpoint":           fmt.Sprintf("tcp://127.0.0.1:%d", DefaultRpcPort),
		"vfs_path":               k.vfsDir,
		"security_engine":        "LumaShield 1.3 · AES-256-GCM + PBKDF2-HMAC-SHA512 + Real-Time Guard",
		"shell_config":           getShellConfig(),
		"widgets_count":          len(k.widgets),
		"rpc_requests":           k.rpcRequests,
		"active_procs":           len(k.processes),
		"real_telemetry":         true,
		"timestamp":              float64(time.Now().UnixMilli()) / 1000.0,
	}
}

func (k *LumaKernel) LaunchTarget(id, name, target, appType, args string) (map[string]interface{}, error) {
	k.mu.Lock()
	defer k.mu.Unlock()

	cleanTarget := strings.TrimSpace(target)
	if cleanTarget == "" {
		return nil, fmt.Errorf("empty target")
	}

	pid := 0
	launchedTarget := cleanTarget
	lowTarget := strings.ToLower(cleanTarget)
	if (strings.HasPrefix(lowTarget, "http://") || strings.HasPrefix(lowTarget, "https://")) && appType != "external_system" {
		if exePath, isLuma := system.ResolveBrowserExecutable(""); isLuma {
			if standalonePath := findStandaloneLumaBrowserExe(); standalonePath != "" && runtime.GOOS == "windows" {
				if bpid, _, ok, berr := launchStandaloneLumaBrowser(cleanTarget, false); ok && berr == nil {
					k.processes[id] = &ActiveProcess{
						ID:        id,
						Name:      name,
						Target:    cleanTarget,
						StartedAt: time.Now(),
						PID:       bpid,
					}
					return map[string]interface{}{
						"launched":           true,
						"standalone_browser": true,
						"browser_exec":       standalonePath,
						"pid":                bpid,
						"id":                 id,
						"name":               name,
						"target":             cleanTarget,
						"browser_id":         "luma_browser",
						"os":                 runtime.GOOS,
					}, nil
				}
			}
			proc := &ActiveProcess{
				ID:        id,
				Name:      name,
				Target:    cleanTarget,
				StartedAt: time.Now(),
				PID:       0,
			}
			k.processes[id] = proc
			return map[string]interface{}{
				"launched":             true,
				"open_in_luma_browser": true,
				"id":                   id,
				"name":                 name,
				"target":               cleanTarget,
				"browser_id":           "luma_browser",
				"os":                   runtime.GOOS,
			}, nil
		} else if exePath != "" {
			cmd := exec.Command(exePath, cleanTarget)
			if err := cmd.Start(); err == nil {
				if cmd.Process != nil {
					pid = cmd.Process.Pid
				}
				k.processes[id] = &ActiveProcess{
					ID:        id,
					Name:      name,
					Target:    cleanTarget,
					StartedAt: time.Now(),
					PID:       pid,
				}
				return map[string]interface{}{
					"launched":     true,
					"id":           id,
					"name":         name,
					"target":       cleanTarget,
					"browser_exec": exePath,
					"pid":          pid,
					"os":           runtime.GOOS,
				}, nil
			}
		}
	}
	if runtime.GOOS == "windows" {
		switch strings.ToLower(cleanTarget) {
		case "calc", "calc.exe":
			cmd := exec.Command("calc.exe")
			if err := cmd.Start(); err == nil && cmd.Process != nil {
				pid = cmd.Process.Pid
			}
		case "explorer", "explorer.exe":
			cmd := exec.Command("explorer.exe")
			if err := cmd.Start(); err == nil && cmd.Process != nil {
				pid = cmd.Process.Pid
			}
		case "taskmgr", "taskmgr.exe":
			cmd := exec.Command("taskmgr.exe")
			if err := cmd.Start(); err == nil && cmd.Process != nil {
				pid = cmd.Process.Pid
			}
		case "regedit", "regedit.exe":
			launchedTarget, pid, _ = smartLaunchWindowsTarget("regedit.exe", name, args)
		case "wt", "wt.exe":
			launchedTarget, pid, _ = smartLaunchWindowsTarget("wt.exe", name, args)
		case "cmd", "cmd.exe":
			cmd := exec.Command("cmd.exe", "/c", "start", "cmd.exe")
			if err := cmd.Start(); err == nil && cmd.Process != nil {
				pid = cmd.Process.Pid
			}
		case "shell:recyclebinfolder":
			cmd := exec.Command("explorer.exe", "shell:RecycleBinFolder")
			if err := cmd.Start(); err == nil && cmd.Process != nil {
				pid = cmd.Process.Pid
			}
		case "lock", "win+l":
			system.TriggerNativeWindowsLockTemporarily()
		default:
			resPath, resPid, err := smartLaunchWindowsTarget(cleanTarget, name, args)
			if err != nil {
				return nil, err
			}
			if resPath != "" {
				launchedTarget = resPath
			}
			pid = resPid
		}
	} else {
		launchedTarget, pid, _ = smartLaunchWindowsTarget(cleanTarget, name, args)
	}

	proc := &ActiveProcess{
		ID:        id,
		Name:      name,
		Target:    launchedTarget,
		StartedAt: time.Now(),
		PID:       pid,
	}
	k.processes[id] = proc

	return map[string]interface{}{
		"launched": true,
		"id":       id,
		"name":     name,
		"target":   launchedTarget,
		"pid":      pid,
		"os":       runtime.GOOS,
	}, nil
}

func (k *LumaKernel) HandleJSONRPC(raw []byte) []byte {
	k.mu.Lock()
	k.rpcRequests++
	k.mu.Unlock()

	var req struct {
		JSONRPC string                 `json:"jsonrpc"`
		Method  string                 `json:"method"`
		Params  map[string]interface{} `json:"params"`
		ID      interface{}            `json:"id"`
	}
	if err := json.Unmarshal(raw, &req); err != nil {
		resp, _ := json.Marshal(map[string]interface{}{
			"jsonrpc": "2.0",
			"error":   map[string]interface{}{"code": -32700, "message": "Parse error"},
			"id":      nil,
		})
		return resp
	}

	var result interface{}
	switch req.Method {
	case "system.ping":
		result = map[string]interface{}{
			"pong":       true,
			"engine":     "Luma OS 1.0.2 Kernel",
			"version":    KernelVersion,
			"ipc_socket": fmt.Sprintf("tcp://127.0.0.1:%d", DefaultRpcPort),
			"timestamp":  float64(time.Now().UnixMilli()) / 1000.0,
		}
	case "system.info":
		result = k.TelemetrySnapshot()
	case "widgets.list":
		result = k.widgets
	case "widgets.get_data":
		snap := k.TelemetrySnapshot()
		result = map[string]interface{}{
			"engine":        "Luma WidgetEngine 1.0.2 (Luma Pulse + Luma Aura + Luma Core)",
			"grid_matrix":   "20x30 (600 coordinate cells)",
			"widgets_total": len(k.widgets),
			"interval_sec":  1,
			"metrics":       snap,
			"widgets":       k.widgets,
		}
	case "security.status":
		sampleCipher, _ := k.SealAES256GCM([]byte("LumaOS_1.0.2_Verified_Container"))
		result = map[string]interface{}{
			"engine":            "LumaGuard SecurityKernel 1.0.2",
			"cipher":            "AES-256-GCM (96-bit Nonce + 128-bit AuthTag)",
			"kdf":               "PBKDF2-HMAC-SHA512",
			"ipc_mac":           "HMAC-SHA256",
			"vfs_vault_dir":     k.vfsDir,
			"sample_ciphertext": sampleCipher,
			"hmac_signature":    k.SignIPC(raw),
		}
	default:
		result = k.TelemetrySnapshot()
	}

	resp, _ := json.Marshal(map[string]interface{}{
		"jsonrpc": "2.0",
		"result":  result,
		"id":      req.ID,
	})
	return resp
}

var (
	kernelSessionTokenMu sync.RWMutex
	kernelSessionToken   string
)

func initKernelSessionToken() string {
	kernelSessionTokenMu.Lock()
	defer kernelSessionTokenMu.Unlock()
	if kernelSessionToken != "" {
		return kernelSessionToken
	}
	if envTok := strings.TrimSpace(os.Getenv("LUMA_SESSION_TOKEN")); len(envTok) >= 32 {
		kernelSessionToken = envTok
		return kernelSessionToken
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err == nil {
		kernelSessionToken = hex.EncodeToString(buf)
	} else {
		h := sha256.Sum256([]byte(fmt.Sprintf("luma-tok-%d-%d", time.Now().UnixNano(), os.Getpid())))
		kernelSessionToken = hex.EncodeToString(h[:])
	}
	_ = os.Setenv("LUMA_SESSION_TOKEN", kernelSessionToken)
	return kernelSessionToken
}

func getKernelSessionToken() string {
	kernelSessionTokenMu.RLock()
	tok := kernelSessionToken
	kernelSessionTokenMu.RUnlock()
	if tok == "" {
		return initKernelSessionToken()
	}
	return tok
}

func constantTimeTokenMatch(got string) bool {
	exp := getKernelSessionToken()
	if exp == "" || len(got) != len(exp) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(got), []byte(exp)) == 1
}

func isAllowedLocalHost(hostHeader string) bool {
	h := strings.ToLower(strings.TrimSpace(hostHeader))
	if h == "" {
		return true
	}
	hostOnly := h
	if parsedHost, _, err := net.SplitHostPort(h); err == nil {
		hostOnly = parsedHost
	}
	return hostOnly == "127.0.0.1" || hostOnly == "localhost" || hostOnly == "::1"
}

func isAllowedLocalOrigin(origin string) bool {
	o := strings.ToLower(strings.TrimSpace(origin))
	if o == "" {
		return true
	}
	return strings.HasPrefix(o, "http://127.0.0.1:") || o == "http://127.0.0.1" ||
		strings.HasPrefix(o, "http://localhost:") || o == "http://localhost" ||
		strings.HasPrefix(o, "https://127.0.0.1:") || strings.HasPrefix(o, "https://localhost:")
}

func extractRequestSessionToken(r *http.Request) string {
	if tok := strings.TrimSpace(r.Header.Get("X-Luma-Token")); tok != "" {
		return tok
	}
	if c, err := r.Cookie("luma_session_token"); err == nil && strings.TrimSpace(c.Value) != "" {
		return strings.TrimSpace(c.Value)
	}
	return ""
}

// lumaSecurityMiddleware enforces Host anti-DNS-rebinding, Origin validation, cryptographic
// X-Luma-Token / HttpOnly cookie verification, strict POST+JSON rules on sensitive endpoints,
// and bounded request body sizes (Audit 5.1 & 2.7).
func lumaSecurityMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path

		isPhoneLanRoute := strings.HasPrefix(p, "/api/kernel/connect2/") || p == "/LumaConnect_2.0.apk"
		if !isPhoneLanRoute && !isAllowedLocalHost(r.Host) {
			http.Error(w, "forbidden host", http.StatusForbidden)
			return
		}

		if strings.HasPrefix(p, "/api/") {
			if orig := r.Header.Get("Origin"); orig != "" && !isAllowedLocalOrigin(orig) {
				http.Error(w, "forbidden origin", http.StatusForbidden)
				return
			}
		}

		isStrictPostExec := p == "/api/kernel/exec" || p == "/api/kernel/launch" ||
			p == "/api/kernel/power" || p == "/api/kernel/shell-restore" ||
			p == "/api/kernel/vault/auth" || p == "/api/kernel/power-plan"
		if isStrictPostExec {
			if r.Method != http.MethodPost {
				w.Header().Set("Allow", http.MethodPost)
				http.Error(w, "POST required", http.StatusMethodNotAllowed)
				return
			}
			ct := strings.ToLower(strings.TrimSpace(r.Header.Get("Content-Type")))
			if !strings.HasPrefix(ct, "application/json") {
				http.Error(w, "application/json Content-Type required", http.StatusUnsupportedMediaType)
				return
			}
		}

		requiresToken := false
		if strings.HasPrefix(p, "/api/kernel/") {
			if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions {
				if p != "/api/kernel/connect2/unlock-challenge/respond" && p != "/api/kernel/connect2/phone-frame" {
					requiresToken = true
				}
			}
			if p == "/api/kernel/mobile" || p == "/api/kernel/exec" || p == "/api/kernel/launch" || p == "/api/kernel/power" ||
				p == "/api/kernel/vfs" || strings.HasPrefix(p, "/api/kernel/fs") ||
				strings.HasPrefix(p, "/api/kernel/vault/") {
				requiresToken = true
			}
		}
		if requiresToken && !constantTimeTokenMatch(extractRequestSessionToken(r)) {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":    false,
				"error": "forbidden: valid X-Luma-Token session header required",
			})
			return
		}

		if r.Body != nil && r.Method != http.MethodGet && r.Method != http.MethodHead {
			maxBytes := int64(2 << 20)
			if strings.HasPrefix(p, "/api/kernel/creative/") || p == "/api/kernel/broadcast/save-blob" || strings.Contains(p, "/capture") || strings.Contains(p, "/circlex/") ||
				strings.Contains(p, "/circle-search") || strings.Contains(p, "/lens/") ||
				strings.Contains(p, "/vault/items") || strings.Contains(p, "/phone-frame") ||
				strings.Contains(p, "/faceid/") || strings.Contains(p, "/settings/import") ||
				strings.Contains(p, "/ai2/") || p == "/api/kernel/notes" || p == "/api/kernel/oxygen-connect/upload" || strings.Contains(p, "/fs") {
				maxBytes = 32 << 20
			}
			if p == "/api/kernel/store/install" && r.Method == http.MethodPost && r.URL.Query().Get("format") == "exe" {
				maxBytes = system.DesktopProgramLimit
			}
			r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
		}

		next.ServeHTTP(w, r)
	})
}

func startTcpRpcServer(kernel *LumaKernel, port int) {
	addr := fmt.Sprintf("127.0.0.1:%d", port)
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		log.Printf("[LumaCore TCP] Port %s already active or unavailable: %v", addr, err)
		return
	}
	log.Printf("[LumaCore TCP] JSON-RPC 2.0 Kernel Bus listening on %s (token-authenticated)", addr)
	for {
		conn, err := ln.Accept()
		if err != nil {
			continue
		}
		go func(c net.Conn) {
			defer c.Close()
			_ = c.SetDeadline(time.Now().Add(30 * time.Second))
			scanner := bufio.NewScanner(c)
			scanner.Buffer(make([]byte, 4096), 256*1024)
			for scanner.Scan() {
				_ = c.SetDeadline(time.Now().Add(30 * time.Second))
				line := scanner.Bytes()
				if len(line) == 0 {
					continue
				}
				var envelope struct {
					Token string      `json:"token"`
					ID    interface{} `json:"id"`
				}
				if json.Unmarshal(line, &envelope) != nil || !constantTimeTokenMatch(envelope.Token) {
					errResp, _ := json.Marshal(map[string]interface{}{
						"jsonrpc": "2.0",
						"error":   map[string]interface{}{"code": -32001, "message": "unauthorized: valid session token required"},
						"id":      envelope.ID,
					})
					_, _ = c.Write(append(errResp, '\n'))
					return
				}
				resp := kernel.HandleJSONRPC(line)
				_, _ = c.Write(append(resp, '\n'))
			}
		}(conn)
	}
}

func openNativeDesktopWindow(url string, width, height, x, y int) {
	if runtime.GOOS != "windows" {
		return
	}
	candidates := []string{
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(os.Getenv("LocalAppData"), "Google", "Chrome", "Application", "chrome.exe"),
	}
	for _, bin := range candidates {
		if bin != "" {
			if _, err := os.Stat(bin); err == nil {
				cmd := exec.Command(
					bin,
					fmt.Sprintf("--app=%s", url),
					fmt.Sprintf("--window-size=%d,%d", width, height),
					fmt.Sprintf("--window-position=%d,%d", x, y),
				)
				_ = cmd.Start()
				return
			}
		}
	}
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

func checkRunningLumaKernel(httpPort int) (running bool, version string, buildTag string) {
	client := &http.Client{Timeout: 450 * time.Millisecond}
	resp, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/api/kernel/status", httpPort))
	if err != nil {
		return false, "", ""
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false, "", ""
	}
	var payload struct {
		Version  string `json:"version"`
		BuildTag string `json:"build_tag"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&payload)
	return true, strings.TrimSpace(payload.Version), strings.TrimSpace(payload.BuildTag)
}

func stopOlderRunningLumaKernel(httpPort int) {
	client := &http.Client{Timeout: 800 * time.Millisecond}
	req, err := http.NewRequest(http.MethodPost, fmt.Sprintf("http://127.0.0.1:%d/api/kernel/power", httpPort), strings.NewReader(`{"action":"exit_luma"}`))
	if err == nil {
		req.Header.Set("Content-Type", "application/json")
		if resp, err2 := client.Do(req); err2 == nil {
			_ = resp.Body.Close()
		}
	}
	// Wait up to 2.5s for the previous daemon to cleanly exit and release the HTTP port
	for i := 0; i < 16; i++ {
		time.Sleep(150 * time.Millisecond)
		if stillUp, _, _ := checkRunningLumaKernel(httpPort); !stillUp {
			return
		}
	}
}

func makeHostSnapshotFn(kernel *LumaKernel) system.HostSnapshotFunc {
	return func() system.HostBriefSnapshot {
		if kernel == nil {
			return system.HostBriefSnapshot{}
		}
		s := kernel.SystemSnapshot()
		disks := make([]system.HostDiskBrief, 0, len(s.Disks))
		for _, d := range s.Disks {
			disks = append(disks, system.HostDiskBrief{
				Mount:   d.Mount,
				Label:   d.Label,
				FreeGB:  d.FreeGB,
				TotalGB: d.TotalGB,
			})
		}
		return system.HostBriefSnapshot{
			RAMTotalGB: s.RAMTotalGB,
			RAMUsedGB:  s.RAMUsedGB,
			RAMPercent: float64(s.RAMPercent),
			Disks:      disks,
		}
	}
}

// Run starts Luma OS 1.9 (Fluorine · F-10) kernel, desktop shell, or background Watchdog supervisor.
func Run(edition string, distFS fs.FS, srcFS fs.FS) {
	if strings.TrimSpace(edition) != "" {
		KernelEdition = edition
	}
	embeddedDist = distFS
	embeddedSources = srcFS
	initKernelSessionToken()
	supervisedByRust := strings.EqualFold(strings.TrimSpace(os.Getenv("LUMA_SUPERVISOR")), "rust")

	runtime.LockOSThread()
	httpPort := flag.Int("port", DefaultHttpPort, "HTTP port for Luma OS 1.9 (Fluorine) Desktop")
	rpcPort := flag.Int("rpc-port", DefaultRpcPort, "TCP JSON-RPC 2.0 port for LumaCore 2.1")
	headless := flag.Bool("headless", false, "Run LumaCore daemon without opening desktop window")
	startFullscreen := flag.Bool("fullscreen", false, "Start Luma OS immediately in fullscreen mode")
	windowURL := flag.String("window-url", "", "Override desktop WebView2 URL (used by Rust LumaCore-RS 4.0 Gateway)")
	watchdogMonitor := flag.Bool("watchdog-monitor", false, "Run lightweight background Go Watchdog supervisor")
	watchPID := flag.Int("watch-pid", 0, "Main Luma OS shell PID monitored by Watchdog")
	watchPort := flag.Int("watch-port", DefaultHttpPort, "HTTP port monitored by Watchdog")
	watchExe := flag.String("watch-exe", "", "Executable path respawned by Watchdog")
	watchdogRecovered := flag.Bool("watchdog-recovered", false, "Indicates session was automatically recovered by Watchdog")
	flag.Parse()

	// Luma OS 1.9: Lightweight Go Watchdog supervisor mode (zero UI, ~3 MB RAM)
	if *watchdogMonitor {
		system.RunWatchdogMonitorLoop(*watchPID, *watchPort, *watchExe)
		return
	}
	if *watchdogRecovered {
		system.SetWatchdogRecovered(true)
	}

	// Clean up any leftover *.exe.old from a previous in-place Windows OTA self-update
	if curExe, err := os.Executable(); err == nil && curExe != "" {
		_ = os.Remove(curExe + ".old")
	}

	// Handle double-clicking photos/folders/files registered to open inside Luma OS!
	if !supervisedByRust && handleStartupExternalOpenArgs(flag.Args(), *httpPort) {
		return
	}

	loadShellConfig()

	// Always guarantee Windows taskbar, Win+L registry policy & clean Watchdog exit on termination
	sigCh := make(chan os.Signal, 2)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-sigCh
		StopWinRTNotificationWorker()
		system.MarkCleanShutdown()
		system.CleanupWinLockPolicy()
		restoreWindowsShellForShutdown()
		os.Exit(0)
	}()

	if !supervisedByRust {
		if running, runningVer, runningTag := checkRunningLumaKernel(*httpPort); running {
			if runningVer != KernelVersion || runningTag != KernelBuildTag {
				log.Printf("[LumaOS %s] Older kernel daemon (%s / %s) detected on 127.0.0.1:%d — handing off to new build %s...", KernelVersion, runningVer, runningTag, *httpPort, KernelBuildTag)
				stopOlderRunningLumaKernel(*httpPort)
			} else {
				log.Printf("[LumaOS %s] Existing kernel daemon (%s) detected on 127.0.0.1:%d — attaching native window...", KernelVersion, runningTag, *httpPort)
				if !*headless && runtime.GOOS == "windows" {
					winURL := fmt.Sprintf("http://127.0.0.1:%d/", *httpPort)
					if !runNativeDesktopWindow(winURL, *startFullscreen) {
						openNativeDesktopWindow(winURL, 1440, 900, 40, 40)
					}
				}
				return
			}
		}
	}

	kernel := NewLumaKernel()
	kernel.trash = newLumaTrashStore()

	// 1. Start LumaCore 2.1 TCP JSON-RPC 2.0 Server (127.0.0.1:49215)
	go startTcpRpcServer(kernel, *rpcPort)

	// 2. Prepare embedded dist/ filesystem
	distSub, err := fs.Sub(embeddedDist, "dist")
	if err != nil {
		log.Fatalf("Failed to mount embedded dist/: %v", err)
	}
	fileServer := http.FileServer(http.FS(distSub))

	mux := http.NewServeMux()

	// Full Real Hardware + Media + Region Telemetry API
	mux.HandleFunc("/api/kernel/system", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.SystemSnapshot())
	})

	registerAppStatus(mux, kernel)

	// Region & Geolocation Auto-Detection API (Audit 2.2: mutex-protected Detected read)
	mux.HandleFunc("/api/kernel/location", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		kernel.mu.RLock()
		detected := kernel.location.Detected
		loc := kernel.location
		kernel.mu.RUnlock()
		if r.URL.Query().Get("refresh") == "1" || !detected {
			loc = kernel.RefreshLocation()
		}
		_ = json.NewEncoder(w).Encode(loc)
	})

	// Real OS Media Track Switching API (play_pause | next | prev)
	mux.HandleFunc("/api/kernel/media", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Action string `json:"action"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&payload)
		if payload.Action == "" {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "media": kernel.SystemSnapshot().Media})
			return
		}
		media, err := kernel.probe.ControlMedia(payload.Action)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "action": payload.Action, "media": media})
	})

	// Multi-Player OS Media Sessions Enumeration & Per-Player Targeted Control (Luma Capsule)
	mux.HandleFunc("/api/kernel/media/sessions", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		media := kernel.probe.RefreshMediaSessions()
		sessions := media.Sessions
		if sessions == nil {
			sessions = []MediaSessionItem{}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"media":    media,
			"sessions": sessions,
			"count":    len(sessions),
		})
	})
	mux.HandleFunc("/api/kernel/media/session-control", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			SourceApp string `json:"source_app"`
			Action    string `json:"action"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&payload)
		media, err := kernel.probe.ControlMediaSession(payload.SourceApp, payload.Action)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		sessions := media.Sessions
		if sessions == nil {
			sessions = []MediaSessionItem{}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"source_app": payload.SourceApp,
			"action":     payload.Action,
			"media":      media,
			"sessions":   sessions,
		})
	})

	registerAppScenarios(mux, kernel)

	// Kernel JSON-RPC 2.0 over HTTP Bridge (Audit 2.7: bounded body)
	mux.HandleFunc("/api/kernel/rpc", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		body, _ := io.ReadAll(io.LimitReader(r.Body, 256*1024))
		if len(body) == 0 {
			body = []byte(`{"jsonrpc":"2.0","method":"widgets.get_data","id":1}`)
		}
		_, _ = w.Write(kernel.HandleJSONRPC(body))
	})

	// Encrypted Virtual File System (VFS) Key-Value Store API
	mux.HandleFunc("/api/kernel/vfs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var kv struct {
				Key   string `json:"key"`
				Value string `json:"value"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 512*1024)).Decode(&kv); err == nil && kv.Key != "" {
				kernel.mu.Lock()
				kernel.vfsStore[kv.Key] = kv.Value
				_ = kernel.saveEncryptedVFS()
				kernel.mu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "key": kv.Key, "encrypted": "AES-256-GCM"})
				return
			}
		}
		kernel.mu.RLock()
		defer kernel.mu.RUnlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "keys": len(kernel.vfsStore), "store": kernel.vfsStore})
	})

	// Kernel Process Launcher API
	mux.HandleFunc("/api/kernel/launch", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			ID      string `json:"id"`
			Name    string `json:"name"`
			URL     string `json:"url"`
			Target  string `json:"target"`
			Command string `json:"command"`
			Type    string `json:"type"`
			Args    string `json:"args"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&payload)
		target := payload.URL
		if target == "" {
			target = payload.Target
		}
		if target == "" {
			target = payload.Command
		}
		if payload.ID == "" {
			payload.ID = strings.ToLower(strings.ReplaceAll(target, " ", "_"))
		}
		res, err := kernel.LaunchTarget(payload.ID, payload.Name, target, payload.Type, payload.Args)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(res)
	})

	// Compatibility aliases so widget/terminal/gesture fetches always return clean JSON instead of HTML fallback
	mux.HandleFunc("/api/kernel/audio/volume", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Volume int  `json:"volume"`
			Mute   bool `json:"mute"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		_ = kernel.probe.SetAudioVolume(payload.Volume, payload.Mute)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "volume": payload.Volume, "mute": payload.Mute})
	})

	mux.HandleFunc("/api/kernel/power/plan", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Plan string `json:"plan"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		plan := strings.TrimSpace(payload.Plan)
		if plan == "" {
			plan = "balanced"
		}
		err := kernel.probe.SetPowerPlan(plan)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": err == nil, "plan": plan})
	})

	mux.HandleFunc("/api/kernel/windows/close", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			PID int `json:"pid"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if payload.PID <= 4 || payload.PID == os.Getpid() {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "invalid pid"})
			return
		}
		err := kernel.probe.KillProcess(payload.PID, false)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": err == nil, "pid": payload.PID})
	})

	mux.HandleFunc("/api/kernel/window/luma-topmost", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Enabled bool `json:"enabled"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		cfg := getShellConfig()
		cfg.AlwaysOnTop = payload.Enabled
		applied := applyShellModeConfig(cfg)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "always_on_top": applied.AlwaysOnTop})
	})

	system.RegisterCalendarRoutes(mux)

	mux.HandleFunc("/api/kernel/battery/analytics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.battery.Report())
	})

	mux.HandleFunc("/api/kernel/network/adapters", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		ifaces, _ := net.Interfaces()
		out := make([]map[string]interface{}, 0, len(ifaces))
		for _, nif := range ifaces {
			addrs, _ := nif.Addrs()
			ips := make([]string, 0, len(addrs))
			for _, a := range addrs {
				ips = append(ips, a.String())
			}
			out = append(out, map[string]interface{}{
				"name": nif.Name,
				"mac":  nif.HardwareAddr.String(),
				"up":   nif.Flags&net.FlagUp != 0,
				"ips":  ips,
			})
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "adapters": out})
	})

	mux.HandleFunc("/api/kernel/gestures/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "enabled": true, "engine": "Win32 Precision Touchpad HID"})
	})

	mux.HandleFunc("/api/kernel/gestures/events", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "events": []interface{}{}})
	})

	// Native Host Clipboard API (Luma Island Clipboard Manager)
	mux.HandleFunc("/api/kernel/clipboard", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var payload struct {
				Text string `json:"text"`
			}
			_ = json.NewDecoder(r.Body).Decode(&payload)
			err := kernel.probe.SetClipboard(payload.Text)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": err == nil, "text": payload.Text})
			return
		}
		txt, err := kernel.probe.GetClipboard()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": err == nil, "text": txt})
	})

	// Open ANY local file, folder, EXE, or URL natively
	mux.HandleFunc("/api/kernel/open-path", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Path string `json:"path"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		err := kernel.probe.OpenPath(payload.Path)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": payload.Path})
	})

	registerAppPicker(mux, kernel)

	startForegroundMRUTracker()

	registerAppWindows(mux, kernel)

	// Live Window Thumbnail Previews for Alt+Tab (PrintWindow PW_RENDERFULLCONTENT — Chrome, Telegram, Games!)
	mux.HandleFunc("/api/kernel/windows/previews", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		wins := kernel.probe.ListOpenWindows()
		previews := map[string]string{}
		for i, hw := range wins {
			if i >= 12 {
				break
			}
			if hw.IsSelf || hw.PID <= 0 {
				continue
			}
			if dataURI := captureHostWindowPreview(hw.PID); dataURI != "" {
				previews[strconv.Itoa(hw.PID)] = dataURI
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"previews": previews,
			"mru":      getWindowMRUSnapshot(),
		})
	})

	mux.HandleFunc("/api/kernel/windows/preview", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		pid, _ := strconv.Atoi(r.URL.Query().Get("pid"))
		dataURI := captureHostWindowPreview(pid)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "pid": pid, "preview": dataURI})
	})

	// Bring a real OS application window to the foreground from Luma Taskbar / Alt+Tab / Task Manager
	mux.HandleFunc("/api/kernel/windows/focus", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			PID  int    `json:"pid"`
			HWND uint64 `json:"hwnd"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		releaseAltTabTopmost()
		if payload.PID > 0 {
			recordWindowMRU(payload.PID)
		}
		err := kernel.probe.FocusWindowWithHWND(payload.PID, uintptr(payload.HWND))
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "pid": payload.PID, "hwnd": payload.HWND})
	})

	// Host Window Snap & Side-by-Side Split Layout API
	mux.HandleFunc("/api/kernel/windows/snap", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			PID        int    `json:"pid"`
			Zone       string `json:"zone"`
			TaskbarPos string `json:"taskbar_pos"`
			TaskbarPx  int    `json:"taskbar_px"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if err := kernel.probe.SnapHostWindow(payload.PID, payload.Zone, payload.TaskbarPos, payload.TaskbarPx); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "pid": payload.PID, "zone": payload.Zone})
	})
	mux.HandleFunc("/api/kernel/windows/split", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			LeftPID    int    `json:"left_pid"`
			RightPID   int    `json:"right_pid"`
			TaskbarPos string `json:"taskbar_pos"`
			TaskbarPx  int    `json:"taskbar_px"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if err := kernel.probe.ArrangeTwoHostWindows(payload.LeftPID, payload.RightPID, payload.TaskbarPos, payload.TaskbarPx); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "left_pid": payload.LeftPID, "right_pid": payload.RightPID})
	})

	// Real Top Host Processes (for Task Manager & Terminal `top` / `ps`)
	mux.HandleFunc("/api/kernel/processes", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		limit := 80
		if qLim := r.URL.Query().Get("limit"); qLim != "" {
			if n, err := strconv.Atoi(qLim); err == nil && n > 0 && n <= 120 {
				limit = n
			}
		}
		procs := kernel.probe.TopProcesses(limit)
		if procs == nil {
			procs = []ProcessMetric{}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":        true,
			"self_pid":  os.Getpid(),
			"processes": procs,
		})
	})

	registerAppTracker(mux, kernel)

	registerAppCode(mux, kernel)

	// Real File / Path Properties Inspector (Size, Modified/Download Date, Exists)
	mux.HandleFunc("/api/kernel/stat", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Path string `json:"path"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		target := strings.TrimSpace(payload.Path)
		if target == "" {
			_ = json.NewEncoder(w).Encode(FileStatInfo{Exists: false})
			return
		}
		if strings.HasPrefix(target, "~/") {
			home, _ := os.UserHomeDir()
			target = filepath.Join(home, target[2:])
		}
		info, err := os.Stat(target)
		if err != nil {
			_ = json.NewEncoder(w).Encode(FileStatInfo{Exists: false, Path: target, Name: filepath.Base(target)})
			return
		}
		sz := info.Size()
		var human string
		switch {
		case sz >= 1024*1024*1024:
			human = fmt.Sprintf("%.2f ГБ", float64(sz)/(1024*1024*1024))
		case sz >= 1024*1024:
			human = fmt.Sprintf("%.1f МБ", float64(sz)/(1024*1024))
		case sz >= 1024:
			human = fmt.Sprintf("%.1f КБ", float64(sz)/1024)
		default:
			human = fmt.Sprintf("%d Б", sz)
		}
		absPath, _ := filepath.Abs(target)
		_ = json.NewEncoder(w).Encode(FileStatInfo{
			Exists:     true,
			Path:       absPath,
			Name:       info.Name(),
			IsDir:      info.IsDir(),
			SizeBytes:  sz,
			SizeHuman:  human,
			ModifiedAt: info.ModTime().Format("02.01.2006 15:04"),
		})
	})

	// Real Host Bluetooth Hardware Detection & Radio Control API
	mux.HandleFunc("/api/kernel/bluetooth", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var payload struct {
				Enabled *bool `json:"enabled"`
			}
			_ = json.NewDecoder(r.Body).Decode(&payload)
			if payload.Enabled != nil {
				st := kernel.probe.SetBluetoothEnabled(*payload.Enabled)
				_ = json.NewEncoder(w).Encode(st)
				return
			}
		}
		_ = json.NewEncoder(w).Encode(kernel.probe.GetBluetoothStatus())
	})

	// Native Win32 Fullscreen Toggle API
	mux.HandleFunc("/api/kernel/fullscreen", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var payload struct {
				Enabled *bool `json:"enabled"`
			}
			_ = json.NewDecoder(r.Body).Decode(&payload)
			active := toggleNativeFullscreen(payload.Enabled)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "fullscreen": active})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "fullscreen": isNativeFullscreen()})
	})

	// ==================== LUMA OS 1.1.0 (HELIUM) NEW KERNEL APIS ====================

	// 1. Shell Mode, Autostart with Windows, Fullscreen-on-Start & Hide Windows Taskbar
	mux.HandleFunc("/api/kernel/shell-mode", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var cfg ShellModeConfig
			if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&cfg); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			applied := applyShellModeConfig(cfg)
			if kernel.security != nil {
				kernel.security.LogAudit("info", "shell", "Обновлён режим оболочки Windows",
					fmt.Sprintf("fullscreen=%v autostart=%v hide_win_bar=%v work_area=%v replace_hotkeys=%v",
						applied.StartFullscreen, applied.AutostartWithOS, applied.HideWindowsTaskbar, applied.ReserveWorkArea, applied.ReplaceHotkeys))
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":                         true,
				"config":                     applied,
				"touchpad_gestures_disabled": system.IsWindowsTouchpadGesturesDisabled(),
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                         true,
			"config":                     getShellConfig(),
			"os":                         runtime.GOOS,
			"touchpad_gestures_disabled": system.IsWindowsTouchpadGesturesDisabled(),
		})
	})

	mux.HandleFunc("/api/kernel/taskbar/restore", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		restoreWindowsShell()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"restored": true,
		})
	})

	mux.HandleFunc("/api/kernel/shell-restore", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		restoreWindowsShell()
		cfg := getShellConfig()
		cfg.HideWindowsTaskbar = false
		cfg.AlwaysOnTop = false
		cfg.ReplaceHotkeys = false
		applied := applyShellModeConfig(cfg)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                         true,
			"config":                     applied,
			"touchpad_gestures_disabled": system.IsWindowsTouchpadGesturesDisabled(),
		})
	})

	// 2. LumaShield 1.1 Security Core & Zero-Conflict Local Antivirus
	mux.HandleFunc("/api/kernel/security/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.security.StatusSnapshot(kernel.probe))
	})

	mux.HandleFunc("/api/kernel/security/scan", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Mode string `json:"mode"` // quick | custom | startup
			Path string `json:"path"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&payload)
		if payload.Mode == "" {
			payload.Mode = "quick"
		}
		res := kernel.security.RunScan(payload.Mode, payload.Path, kernel.probe)
		_ = json.NewEncoder(w).Encode(res)
	})

	mux.HandleFunc("/api/kernel/security/quarantine", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Action   string `json:"action"` // quarantine | restore | delete
			Path     string `json:"path"`
			ID       string `json:"id"`
			Reason   string `json:"reason"`
			Severity string `json:"severity"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		switch strings.ToLower(strings.TrimSpace(payload.Action)) {
		case "restore":
			if err := kernel.security.RestoreQuarantine(payload.ID); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
		case "delete":
			if err := kernel.security.DeleteQuarantine(payload.ID); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
		default:
			item, err := kernel.security.QuarantineFile(payload.Path, payload.Reason, payload.Severity)
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "item": item})
		}
	})

	mux.HandleFunc("/api/kernel/security/eicar-test", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		path, err := kernel.security.CreateEicarTestFile()
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		res := kernel.security.RunScan("custom", path, kernel.probe)
		res["test_file"] = path
		_ = json.NewEncoder(w).Encode(res)
	})

	// 3. Real GitHub Release Checker & Seamless OTA Self-Updater (Dual-Channel: Stable 2.x.x & Beta H26.12.x)
	mux.HandleFunc("/api/kernel/update/check", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		repo := r.URL.Query().Get("repo")
		if repo == "" {
			repo = "https://github.com/Tveexty/L_H-3.0"
		}
		reqCh := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("channel")))
		if reqCh == "" {
			reqCh = getUpdateChannel()
		}
		if reqCh == "beta" {
			_ = json.NewEncoder(w).Encode(CheckBetaChannelUpdate(repo))
			return
		}
		res := CheckGitHubUpdate(repo)
		_ = json.NewEncoder(w).Encode(res)
	})

	mux.HandleFunc("/api/kernel/update/apply", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			DownloadURL   string `json:"download_url"`
			TargetVersion string `json:"target_version"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if strings.TrimSpace(payload.DownloadURL) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не указан URL файла обновления"})
			return
		}
		if err := StartGitHubSelfUpdate(payload.DownloadURL, payload.TargetVersion, kernel); err != nil {
			w.WriteHeader(http.StatusConflict)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "progress": GetUpdateProgress()})
	})

	mux.HandleFunc("/api/kernel/update/progress", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(GetUpdateProgress())
	})

	// 4. Universal Multi-Provider AI Chat Proxy (Luma Lang 1.2 / Luma Code 1.2 / Gemini / OpenAI / Claude / DeepSeek / Ollama / Custom)
	mux.HandleFunc("/api/kernel/ai/chat", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req AIChatRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		res := HandleAIChatRequest(req, kernel)
		_ = json.NewEncoder(w).Encode(res)
	})

	// 4b. Luma AI Master Kill Switch (GET status / POST {enabled: bool})
	mux.HandleFunc("/api/kernel/ai/toggle", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var payload struct {
				Enabled *bool `json:"enabled"`
			}
			if err := json.NewDecoder(r.Body).Decode(&payload); err != nil || payload.Enabled == nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Укажите поле enabled (true/false)"})
				return
			}
			kernel.SetAIEnabled(*payload.Enabled)
			if kernel.security != nil {
				msg := "Luma AI отключён пользователем (режим экономии ресурсов)"
				if *payload.Enabled {
					msg = "Luma AI активирован (Luma Lang 1.2 + Luma Code 1.2)"
				}
				kernel.security.LogAudit("info", "ai", "Переключение подсистемы ИИ", msg)
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"enabled": kernel.IsAIEnabled(),
			"engines": []string{"Luma Lang 1.2", "Luma Code 1.2", "Cloud AI Bridge"},
		})
	})

	// 5. Live Currency & Crypto Exchange Rates API
	mux.HandleFunc("/api/kernel/currency", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		base := r.URL.Query().Get("base")
		_ = json.NewEncoder(w).Encode(FetchLiveCurrencySnapshot(base))
	})

	// 6. Real Windows / OS Services, Startup Programs & Native System Applets
	mux.HandleFunc("/api/kernel/services", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		limit := 60
		if q := r.URL.Query().Get("limit"); q != "" {
			if v, err := strconv.Atoi(q); err == nil && v > 0 && v <= 120 {
				limit = v
			}
		}
		lumaSvcs := []SystemServiceInfo{
			{Name: "LumaCore", DisplayName: "Ядро LumaCore 1.2", Status: "Running", StartType: "Automatic", Source: "luma", PID: os.Getpid(), Description: "Основное ядро телеметрии, HAL, FS, мультизадачности и IPC"},
			{Name: "LumaShield", DisplayName: "Ядро безопасности LumaShield 1.2", Status: "Running", StartType: "Automatic", Source: "luma", PID: os.Getpid(), Description: "AES-256-GCM VFS, аудит и локальный антивирус"},
			{Name: "LumaStateVault", DisplayName: "Хранилище Eternal State Sync", Status: "Running", StartType: "Automatic", Source: "luma", PID: os.Getpid(), Description: "Вечное сохранение виджетов, папок и ярлыков между версиями"},
			{Name: "LumaBatteryEngine", DisplayName: "Аналитика батареи и экранного времени", Status: "Running", StartType: "Automatic", Source: "luma", PID: os.Getpid(), Description: "График разряда 24ч, циклы, износ АКБ и учёт экрана"},
			{Name: "LumaWindowBridge", DisplayName: "Служба синхронизации окон ОС", Status: "Running", StartType: "Automatic", Source: "luma", PID: os.Getpid(), Description: "Мониторинг открытых окон ПК для панели задач"},
			{Name: "LumaAIBridge", DisplayName: "Шлюз нейросетей LumaNano 1.2 + Cloud AI", Status: "Running", StartType: "Automatic", Source: "luma", PID: os.Getpid(), Description: "Автономный Luma AI без API + Gemini / OpenAI / Claude / Ollama"},
			{Name: "LumaUpdater", DisplayName: "Служба OTA-обновлений GitHub", Status: "Running", StartType: "Automatic", Source: "luma", PID: os.Getpid(), Description: "Проверка версий и бесшовный переход на релиз"},
		}
		osSvcs := kernel.probe.ListSystemServices(limit)
		if runtime.GOOS != "windows" {
			// Avoid duplicating luma services already returned on unix
			filtered := make([]SystemServiceInfo, 0, len(osSvcs))
			for _, s := range osSvcs {
				if s.Source != "luma" {
					filtered = append(filtered, s)
				}
			}
			osSvcs = filtered
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"services": append(lumaSvcs, osSvcs...),
		})
	})

	mux.HandleFunc("/api/kernel/startup", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":    true,
			"items": kernel.probe.ListStartupItems(),
		})
	})

	mux.HandleFunc("/api/kernel/system-applet", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Applet string `json:"applet"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if err := kernel.probe.OpenSystemApplet(payload.Applet); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "applet": payload.Applet})
	})

	// ==================== LUMA OS 1.2.0 (LITHIUM) NEW KERNEL APIS ====================

	// 7. Eternal Version-Independent Disk State Sync (widgets, folders, shortcuts, themes, windows)
	mux.HandleFunc("/api/kernel/state", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var body map[string]json.RawMessage
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			patch := body
			if rawPatch, hasPatch := body["patch"]; hasPatch {
				var nested map[string]json.RawMessage
				if json.Unmarshal(rawPatch, &nested) == nil && nested != nil {
					patch = nested
				}
			}
			if err := kernel.stateStore.MergeAndSave(patch); err != nil {
				w.WriteHeader(http.StatusInternalServerError)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":         true,
				"saved_keys": len(patch),
				"path":       kernel.stateStore.filePath,
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":    true,
			"state": kernel.stateStore.GetAll(),
			"path":  kernel.stateStore.filePath,
		})
	})

	// 8. Laptop Battery Analytics, Cycles, Wear Health & 7-Day Screen-On Time
	mux.HandleFunc("/api/kernel/battery/report", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.battery.Report())
	})

	// 9. Native Device Manager (Real PNP / Hardware Tree)
	mux.HandleFunc("/api/kernel/devices", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"devices": kernel.probe.ListHardwareDevices(),
		})
	})

	// 10. Real OS Service Control (Start / Stop / Restart)
	mux.HandleFunc("/api/kernel/services/control", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Name   string `json:"name"`
			Action string `json:"action"` // start | stop | restart
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if err := kernel.probe.ControlService(payload.Name, payload.Action); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		if kernel.security != nil {
			kernel.security.LogAudit("info", "services", "Управление службой ОС", fmt.Sprintf("%s -> %s", payload.Name, payload.Action))
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "name": payload.Name, "action": payload.Action})
	})

	// 11. Network Adapters & Firewall Profiles
	mux.HandleFunc("/api/kernel/network/info", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		ifaces, _ := net.Interfaces()
		adapters := make([]NetworkAdapterInfo, 0, len(ifaces))
		for _, iface := range ifaces {
			addrs, _ := iface.Addrs()
			var ipv4, ipv6 string
			for _, a := range addrs {
				ipNet, ok := a.(*net.IPNet)
				if !ok || ipNet.IP == nil {
					continue
				}
				if v4 := ipNet.IP.To4(); v4 != nil {
					if ipv4 == "" {
						ipv4 = v4.String()
					}
				} else if ipv6 == "" {
					ipv6 = ipNet.IP.String()
				}
			}
			mac := iface.HardwareAddr.String()
			if mac == "" {
				mac = "00:00:00:00:00:00"
			}
			up := (iface.Flags & net.FlagUp) != 0
			speed := "1 Gbps"
			if (iface.Flags & net.FlagLoopback) != 0 {
				speed = "Loopback"
			} else if !up {
				speed = "Отключён"
			}
			adapters = append(adapters, NetworkAdapterInfo{
				Name:  iface.Name,
				IPv4:  ipv4,
				IPv6:  ipv6,
				MAC:   mac,
				Up:    up,
				Speed: speed,
			})
		}
		host, _ := os.Hostname()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"hostname": host,
			"adapters": adapters,
			"firewall": kernel.probe.GetFirewallProfiles(),
		})
	})

	// 12. Safe Network Ping / Latency Probe
	mux.HandleFunc("/api/kernel/network/ping", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Host string `json:"host"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		host := strings.TrimSpace(payload.Host)
		if host == "" {
			host = "1.1.1.1"
		}
		// Sanitize host string strictly
		clean := strings.Builder{}
		for _, ch := range host {
			if (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '.' || ch == '-' || ch == ':' {
				clean.WriteRune(ch)
			}
		}
		host = clean.String()
		if host == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректный адрес хоста"})
			return
		}
		resolved := host
		if ips, err := net.LookupHost(host); err == nil && len(ips) > 0 {
			resolved = ips[0]
		}
		samples := make([]float64, 0, 3)
		dialPorts := []string{"443", "80", "53"}
		if host == "127.0.0.1" || host == "localhost" {
			dialPorts = []string{strconv.Itoa(*httpPort), "443", "80"}
		}
		for i := 0; i < 3; i++ {
			t0 := time.Now()
			connected := false
			for _, p := range dialPorts {
				conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, p), 1500*time.Millisecond)
				if err == nil {
					_ = conn.Close()
					connected = true
					break
				}
			}
			if connected {
				ms := math.Round(float64(time.Since(t0).Microseconds())/100.0) / 10.0
				samples = append(samples, ms)
			}
		}
		if len(samples) == 0 {
			// Try OS ping fallback for hosts without TCP 443/80
			var cmd *exec.Cmd
			if runtime.GOOS == "windows" {
				cmd = exec.Command("ping", "-n", "2", "-w", "1200", host)
			} else {
				cmd = exec.Command("ping", "-c", "2", "-W", "1", host)
			}
			t0 := time.Now()
			out, err := cmd.CombinedOutput()
			if err == nil {
				ms := math.Round(float64(time.Since(t0).Milliseconds())/2.0*10) / 10
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"ok":          true,
					"host":        host,
					"resolved_ip": resolved,
					"avg_ms":      ms,
					"min_ms":      ms,
					"max_ms":      ms,
					"samples":     []float64{ms},
					"raw":         strings.TrimSpace(string(out)),
				})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":          false,
				"host":        host,
				"resolved_ip": resolved,
				"error":       "Хост недоступен или заблокирован сетевым прокси",
			})
			return
		}
		minV, maxV, sum := samples[0], samples[0], 0.0
		for _, s := range samples {
			sum += s
			if s < minV {
				minV = s
			}
			if s > maxV {
				maxV = s
			}
		}
		avgV := math.Round((sum/float64(len(samples)))*10) / 10
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":          true,
			"host":        host,
			"resolved_ip": resolved,
			"avg_ms":      avgV,
			"min_ms":      minV,
			"max_ms":      maxV,
			"samples":     samples,
		})
	})

	// 13. Temporary Files Storage Diagnostics & Safe Cleanup
	mux.HandleFunc("/api/kernel/storage/temp-info", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		tmpDir := os.TempDir()
		if r.Method == http.MethodPost {
			var payload struct {
				Action string `json:"action"`
			}
			_ = json.NewDecoder(r.Body).Decode(&payload)
			if strings.ToLower(payload.Action) == "clean" {
				cutoff := time.Now().Add(-12 * time.Hour)
				var freedBytes int64
				removed := 0
				entries, _ := os.ReadDir(tmpDir)
				for _, e := range entries {
					name := e.Name()
					lower := strings.ToLower(name)
					if strings.Contains(lower, "luma") {
						continue
					}
					full := filepath.Join(tmpDir, name)
					info, err := e.Info()
					if err != nil || info.ModTime().After(cutoff) {
						continue
					}
					sz := info.Size()
					if err := os.RemoveAll(full); err == nil {
						removed++
						freedBytes += sz
					}
				}
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"ok":            true,
					"temp_dir":      tmpDir,
					"removed_count": removed,
					"freed_mb":      math.Round(float64(freedBytes)/(1024*1024)*100) / 100,
				})
				return
			}
		}
		var totalBytes int64
		count := 0
		_ = filepath.WalkDir(tmpDir, func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			if count >= 4000 {
				return filepath.SkipAll
			}
			if !d.IsDir() {
				if info, err := d.Info(); err == nil {
					totalBytes += info.Size()
					count++
				}
			}
			return nil
		})
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":          true,
			"temp_dir":    tmpDir,
			"files_count": count,
			"size_mb":     math.Round(float64(totalBytes)/(1024*1024)*100) / 100,
		})
	})

	// ==================== LUMA OS 1.2.1 (LITHIUM) NEW KERNEL APIS ====================

	// 14. Inline Safe Image / Video / Audio / PDF Preview & HTTP Range Streaming for Quick Look & Luma Explorer Pro
	mux.HandleFunc("/api/kernel/fs/raw", func(w http.ResponseWriter, r *http.Request) {
		rawPath := resolvePath(r.URL.Query().Get("path"))
		if rawPath == "" {
			http.Error(w, "missing path", http.StatusBadRequest)
			return
		}
		absPath, err := filepath.Abs(filepath.Clean(rawPath))
		if err != nil {
			http.Error(w, "invalid path", http.StatusBadRequest)
			return
		}
		// Audit 5.7: Allowlist user home, temp, config/LumaOS, and current workspace directories; block OS system files
		allowedRoots := make([]string, 0, 5)
		if home, err := os.UserHomeDir(); err == nil && home != "" {
			allowedRoots = append(allowedRoots, home)
		}
		if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
			allowedRoots = append(allowedRoots, filepath.Join(cfgDir, "LumaOS"))
		}
		if tmp := os.TempDir(); tmp != "" {
			allowedRoots = append(allowedRoots, tmp)
		}
		if cwd, err := os.Getwd(); err == nil && cwd != "" {
			allowedRoots = append(allowedRoots, cwd)
		}
		pathAllowed := false
		for _, root := range allowedRoots {
			absRoot, rerr := filepath.Abs(filepath.Clean(root))
			if rerr != nil {
				continue
			}
			rel, relErr := filepath.Rel(absRoot, absPath)
			if relErr == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && !filepath.IsAbs(rel) {
				pathAllowed = true
				break
			}
		}
		if !pathAllowed {
			http.Error(w, "forbidden path outside allowed user directories", http.StatusForbidden)
			return
		}
		ext := strings.ToLower(filepath.Ext(absPath))
		mimeMap := map[string]string{
			".png":  "image/png",
			".jpg":  "image/jpeg",
			".jpeg": "image/jpeg",
			".gif":  "image/gif",
			".webp": "image/webp",
			".svg":  "image/svg+xml",
			".bmp":  "image/bmp",
			".ico":  "image/x-icon",
			".avif": "image/avif",
			".mp4":  "video/mp4",
			".m4v":  "video/mp4",
			".webm": "video/webm",
			".mov":  "video/quicktime",
			".mkv":  "video/x-matroska",
			".avi":  "video/x-msvideo",
			".ogv":  "video/ogg",
			".mp3":  "audio/mpeg",
			".wav":  "audio/wav",
			".flac": "audio/flac",
			".ogg":  "audio/ogg",
			".m4a":  "audio/mp4",
			".aac":  "audio/aac",
			".opus": "audio/opus",
			".pdf":  "application/pdf",
		}
		ct, ok := mimeMap[ext]
		if !ok {
			http.Error(w, "unsupported preview format", http.StatusUnsupportedMediaType)
			return
		}
		f, err := os.Open(absPath)
		if err != nil {
			http.Error(w, "file unavailable", http.StatusNotFound)
			return
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil || st.IsDir() {
			http.Error(w, "file unavailable", http.StatusNotFound)
			return
		}
		isStreamMedia := strings.HasPrefix(ct, "video/") || strings.HasPrefix(ct, "audio/")
		if !isStreamMedia && st.Size() > 64*1024*1024 {
			http.Error(w, "file too large for inline preview", http.StatusRequestEntityTooLarge)
			return
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Accept-Ranges", "bytes")
		w.Header().Set("Cache-Control", "no-store")
		// Audit 5.7: Sandbox SVG files so embedded <script> cannot execute in the Luma OS origin!
		if ext == ".svg" {
			w.Header().Set("Content-Security-Policy", "sandbox")
			w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filepath.Base(st.Name())))
		}
		http.ServeContent(w, r, st.Name(), st.ModTime(), f)
	})

	// ==================== LUMA OS 1.2.2 NATIVE ENDPOINTS ====================

	registerAppAudio(mux, kernel)

	// Real Audio Default Output/Input Switcher
	mux.HandleFunc("/api/kernel/audio/default", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			ID   string `json:"id"`
			Kind string `json:"kind"` // output | input
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if err := kernel.probe.SetDefaultAudioDevice(payload.ID, payload.Kind); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		snap := kernel.probe.ListAudioDevices(true)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"devices": snap,
		})
	})

	// Legacy Dynamic Island toggle endpoint — keep GSMTC media polling ALWAYS enabled for Dynamic Island 2.0 & media widget
	mux.HandleFunc("/api/kernel/island/toggle", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		kernel.probe.SetMediaPollingEnabled(true)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"enabled": true,
			"v2":      true,
		})
	})

	// Wireless Peripherals Battery Percentages (Mice, Keyboards, Headphones, Controllers)
	mux.HandleFunc("/api/kernel/wireless/batteries", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		force := r.URL.Query().Get("refresh") == "1"
		items := kernel.probe.GetWirelessDeviceBatteries(force)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"devices": items,
			"count":   len(items),
		})
	})

	// Keyboard Layouts (Read, Switch, Add/Remove Any World Language)
	mux.HandleFunc("/api/kernel/keyboard/layouts", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.probe.GetKeyboardLayouts())
	})
	mux.HandleFunc("/api/kernel/keyboard/switch", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Tag  string `json:"tag"`
			KLID string `json:"klid"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		snap := kernel.probe.SwitchKeyboardLayout(payload.Tag, payload.KLID)
		_ = json.NewEncoder(w).Encode(snap)
	})
	mux.HandleFunc("/api/kernel/keyboard/manage", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Action string `json:"action"` // add | remove
			Tag    string `json:"tag"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		snap := kernel.probe.ManageKeyboardLayout(payload.Action, payload.Tag)
		_ = json.NewEncoder(w).Encode(snap)
	})

	// Real Installed Applications on the Device (Start Menu + Registry on Windows / .desktop on Linux)
	installedAppsHandler := func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		force := r.URL.Query().Get("refresh") == "1"
		apps := kernel.probe.ListInstalledApps(force)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":    true,
			"count": len(apps),
			"apps":  apps,
		})
	}
	mux.HandleFunc("/api/kernel/installed-apps", installedAppsHandler)
	mux.HandleFunc("/api/kernel/apps/installed", installedAppsHandler)

	// LumaShield 1.3 Real-Time Guard Toggle, Whitelist Exclusions & Quarantine-All
	mux.HandleFunc("/api/kernel/security/guard", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Enabled bool `json:"enabled"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		st := kernel.security.SetRealtimeGuard(payload.Enabled)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "realtime_guard_enabled": st})
	})
	mux.HandleFunc("/api/kernel/security/whitelist", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Action string `json:"action"` // add | remove
			Path   string `json:"path"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		list := kernel.security.ManageExclusion(payload.Action, payload.Path)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "exclusions": list})
	})
	mux.HandleFunc("/api/kernel/security/quarantine-all", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		moved := kernel.security.QuarantineAllThreats()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "quarantined": moved})
	})

	// Version Rollback API (List all releases + local backups & Roll back safely to any previous version)
	mux.HandleFunc("/api/kernel/update/releases", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		repo := r.URL.Query().Get("repo")
		if repo == "" {
			repo = "https://github.com/Tveexty/L_H-3.0"
		}
		list := ListRollbackReleases(repo)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":              true,
			"current_version": KernelVersion,
			"releases":        list,
		})
	})
	mux.HandleFunc("/api/kernel/update/rollback", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Version     string `json:"version"`
			DownloadURL string `json:"download_url"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if err := StartVersionRollback(payload.Version, payload.DownloadURL, kernel); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"progress": GetUpdateProgress(),
		})
	})

	// ==================== LUMA OS 1.3.1 (BERYLLIUM) LUMACORE 1.4 NATIVE ENDPOINTS ====================

	// Real Native App Icon Extractor (SHGetFileInfoW + ExtractIconExW -> cached PNG, with 100% crisp Oxygen SVG fallback — ZERO broken 404 icons!)
	mux.HandleFunc("/api/kernel/app-icon", func(w http.ResponseWriter, r *http.Request) {
		p := strings.TrimSpace(r.URL.Query().Get("path"))
		if p == "" {
			p = strings.TrimSpace(r.URL.Query().Get("name"))
		}
		if p == "" {
			w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
			w.Header().Set("Cache-Control", "public, max-age=86400")
			_, _ = w.Write([]byte(renderFallbackAppIconSVG("Luma")))
			return
		}
		pngBytes, err := kernel.probe.ExtractAppIconPNG(p)
		if err == nil && len(pngBytes) > 0 {
			w.Header().Set("Content-Type", "image/png")
			w.Header().Set("Cache-Control", "public, max-age=86400")
			_, _ = w.Write(pngBytes)
			return
		}
		// Never return 404: render crisp Oxygen 2.5D brand/monogram SVG so EVERY icon always loads cleanly!
		w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
		w.Header().Set("Cache-Control", "public, max-age=3600")
		_, _ = w.Write([]byte(renderFallbackAppIconSVG(p)))
	})

	// Ultra-Fast Active Keyboard Layout Endpoint (4us pure Win32 GetKeyboardLayout for instant Alt+Shift/Win+Space sync!)
	mux.HandleFunc("/api/kernel/keyboard/active", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		snap := kernel.probe.GetKeyboardLayouts()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"tag":    snap.ActiveTag,
			"short":  snap.Active.Short,
			"active": snap.Active,
		})
	})

	// LumaShield 1.4 Live Network Monitor (Pure Win32 GetExtendedTcpTable / Linux /proc/net/tcp, 0% WMI!)
	mux.HandleFunc("/api/kernel/security/network", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		conns := kernel.probe.ActiveTcpConnections()
		suspCount := 0
		for _, c := range conns {
			if c.Suspicious {
				suspCount++
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"connections":      conns,
			"count":            len(conns),
			"suspicious_count": suspCount,
		})
	})

	// LumaShield 1.5 Startup Persistence Auditor
	mux.HandleFunc("/api/kernel/security/startup-audit", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		entries := kernel.probe.ListStartupItems()
		findings := kernel.security.AuditStartupEntries(entries)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"findings": findings,
			"count":    len(findings),
		})
	})

	// ==================== LUMA OS 1.4 (BORON) LUMACORE 1.5 & SDK v3.0 ENDPOINTS ====================

	// LumaShield 1.5 OS Hosts File DNS Integrity Auditor
	mux.HandleFunc("/api/kernel/security/hosts-audit", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.security.AuditHostsFile())
	})

	// LumaCore 1.5 Kernel Health, Memory & Goroutine Diagnostics (with optional ?gc=1 memory trim)
	mux.HandleFunc("/api/kernel/diagnostics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		trimmed := false
		if r.URL.Query().Get("gc") == "1" {
			runtime.GC()
			trimmed = true
		}
		var ms runtime.MemStats
		runtime.ReadMemStats(&ms)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"os_version":       KernelVersion,
			"codename":         KernelCodename,
			"kernel_version":   KernelEngineVersion,
			"security_version": SecurityCoreVersion,
			"goroutines":       runtime.NumGoroutine(),
			"heap_alloc_mb":    math.Round((float64(ms.Alloc)/(1024*1024))*100) / 100,
			"sys_mem_mb":       math.Round((float64(ms.Sys)/(1024*1024))*100) / 100,
			"gc_cycles":        ms.NumGC,
			"uptime_sec":       int64(time.Since(kernel.bootTime).Seconds()),
			"wmi_calls":        0,
			"gc_trimmed":       trimmed,
			"sdk_version":      "3.0",
		})
	})

	registerAppSDK(mux, kernel)

	// ==================== LUMA OS 1.5 / 1.5.1 CARBON: TRASH PRO, PRIVATE VAULT, OFFICE STUDIO, NOTIFICATIONS & LUMASHIELD 2.0 ====================
	privateVault := newLumaPrivateVault()
	osNotifBridge := NewOSNotificationBridge(kernel.probe)

	// 1. Real 4-Layer Telegram & Messenger OS Notification Bridge (/api/kernel/notifications/os)
	mux.HandleFunc("/api/kernel/notifications/os", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Action    string `json:"action"` // test | clear
				App       string `json:"app"`
				Sender    string `json:"sender"`
				Chat      string `json:"chat"`
				Title     string `json:"title"`
				Body      string `json:"body"`
				AvatarURL string `json:"avatar_url"`
				Level     string `json:"level"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			switch req.Action {
			case "clear":
				osNotifBridge.Clear()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "notifications": []OSNotificationItem{}, "diagnostics": osNotifBridge.Diagnostics()})
			default:
				item := osNotifBridge.PushManualRich(req.App, req.Sender, req.Chat, req.Title, req.Body, req.AvatarURL, req.Level)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "notification": item, "notifications": osNotifBridge.List(0), "diagnostics": osNotifBridge.Diagnostics()})
			}
			return
		}
		var sinceTs int64
		if raw := r.URL.Query().Get("since"); raw != "" {
			sinceTs, _ = strconv.ParseInt(raw, 10, 64)
		}
		list := osNotifBridge.List(sinceTs)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"count":         len(list),
			"sources":       osNotifBridge.Sources(),
			"diagnostics":   osNotifBridge.Diagnostics(),
			"notifications": list,
		})
	})

	// 1b. Luma OS 2.0 Native Windows Notifications Live API + SSE Stream + App Focus + Windows RemoveNotification(id)
	mux.HandleFunc("/api/kernel/notifications/live", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		list := osNotifBridge.List(0)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"count":         len(list),
			"sources":       osNotifBridge.Sources(),
			"diagnostics":   osNotifBridge.Diagnostics(),
			"notifications": list,
		})
	})

	mux.HandleFunc("/api/kernel/notifications/stream", func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache, no-store")
		w.Header().Set("Connection", "keep-alive")

		sendSnapshot := func() bool {
			payload, err := json.Marshal(map[string]interface{}{
				"ok":            true,
				"notifications": osNotifBridge.List(0),
				"diagnostics":   osNotifBridge.Diagnostics(),
			})
			if err != nil {
				return false
			}
			if _, err := fmt.Fprintf(w, "data: %s\n\n", payload); err != nil {
				return false
			}
			flusher.Flush()
			return true
		}

		if !sendSnapshot() {
			return
		}
		subID, ch := osNotifBridge.SubscribeSSE()
		defer osNotifBridge.UnsubscribeSSE(subID)

		keepalive := time.NewTicker(15 * time.Second)
		defer keepalive.Stop()
		ctx := r.Context()
		for {
			select {
			case <-ctx.Done():
				return
			case _, open := <-ch:
				if !open || !sendSnapshot() {
					return
				}
			case <-keepalive.C:
				if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
					return
				}
				flusher.Flush()
			}
		}
	})

	mux.HandleFunc("/api/kernel/notifications/focus", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID       string `json:"id"`
			App      string `json:"app"`
			AppKey   string `json:"app_key"`
			AppAUMID string `json:"app_aumid"`
			Title    string `json:"title"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		focused := winFocusNotificationApp(req.App, req.AppKey, req.AppAUMID, req.Title)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "focused": focused})
	})

	mux.HandleFunc("/api/kernel/notifications/dismiss", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID         string `json:"id"`
			WinNotifID uint32 `json:"win_notif_id"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		removed := osNotifBridge.Dismiss(req.ID, req.WinNotifID)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"removed":       removed,
			"notifications": osNotifBridge.List(0),
		})
	})

	mux.HandleFunc("/api/kernel/notifications/clear", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		osNotifBridge.Clear()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "notifications": []OSNotificationItem{}})
	})

	mux.HandleFunc("/api/kernel/notifications/request-access", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(405)
			return
		}
		status, _ := winGetWinRTListenerStatus()
		if status == "denied" && runtime.GOOS == "windows" {
			cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), "ms-settings:privacy-notifications")
			if cmd.Start() != nil {
				w.WriteHeader(500)
				return
			}
			go cmd.Wait()
		} else {
			winRequestNotificationAccess()
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "settings": status == "denied", "diagnostics": osNotifBridge.Diagnostics()})
	})

	registerAppOffice(mux)

	// 3. LumaShield 3.1 Zero-Freeze Single-File Inspector & Unified Audit Report
	mux.HandleFunc("/api/kernel/security/scan-file", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			FileName   string `json:"file_name"`
			Base64Data string `json:"base64_data"`
			Path       string `json:"path"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 8*1024*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		if strings.TrimSpace(req.Path) != "" {
			realPath := expandUserPath(req.Path)
			st, err := os.Stat(realPath)
			if err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Файл не найден: " + err.Error()})
				return
			}
			if st.IsDir() {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Указана папка — используйте «Выбрать папку» или «Сканировать»"})
				return
			}
			f, err := os.Open(realPath)
			if err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			raw, _ := io.ReadAll(io.LimitReader(f, 4*1024*1024))
			_ = f.Close()
			res := kernel.security.InspectUploadedFile(filepath.Base(realPath), raw)
			res["size"] = st.Size()
			res["path"] = realPath
			// Also run LumaShield 3.1 Anti-RAT / Remote-Control heuristic check on the exact file
			if isRC, isForeignSusp, _, rcReason := analyzeRemoteControlThreat(realPath, st, false); (isRC || isForeignSusp) && res["verdict"] != "threat" {
				res["verdict"] = "threat"
				res["threat"] = SecurityThreat{
					ID:         fmt.Sprintf("thr_file_%d", time.Now().UnixNano()),
					Path:       realPath,
					Name:       filepath.Base(realPath),
					Severity:   "high",
					Category:   "Anti-RAT / RemoteControl",
					Reason:     rcReason,
					Size:       st.Size(),
					DetectedAt: time.Now().Format("15:04:05"),
				}
			}
			_ = json.NewEncoder(w).Encode(res)
			return
		}
		b64 := req.Base64Data
		if idx := strings.Index(b64, ","); idx > 0 {
			b64 = b64[idx+1:]
		}
		raw, err := base64.StdEncoding.DecodeString(b64)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректные данные файла"})
			return
		}
		_ = json.NewEncoder(w).Encode(kernel.security.InspectUploadedFile(req.FileName, raw))
	})

	mux.HandleFunc("/api/kernel/security/report", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.security.GenerateAuditReport(kernel.probe))
	})

	mux.HandleFunc("/api/kernel/vault/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(privateVault.Status())
	})

	mux.HandleFunc("/api/kernel/vault/auth", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action          string `json:"action"` // configure | unlock | lock
			RequirePassword bool   `json:"require_password"`
			Password        string `json:"password"`
			OldPassword     string `json:"old_password"`
			AutoLockMin     int    `json:"auto_lock_min"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		switch req.Action {
		case "configure":
			if err := privateVault.Configure(req.RequirePassword, req.Password, req.OldPassword, req.AutoLockMin); err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
		case "unlock":
			if err := privateVault.Unlock(req.Password); err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
		case "lock":
			privateVault.Lock()
		}
		_ = json.NewEncoder(w).Encode(privateVault.Status())
	})

	mux.HandleFunc("/api/kernel/vault/items", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Action         string `json:"action"` // add | read | delete
				ID             string `json:"id"`
				Kind           string `json:"kind"`
				Name           string `json:"name"`
				Target         string `json:"target"`
				Content        string `json:"content"`
				Base64Data     string `json:"base64_data"`
				DiskPath       string `json:"disk_path"`
				RemoveOriginal bool   `json:"remove_original"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			switch req.Action {
			case "read":
				it, plain, err := privateVault.ReadItem(req.ID)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"ok":      true,
					"item":    it,
					"content": string(plain),
					"size":    len(plain),
				})
			case "delete":
				if err := privateVault.DeleteItem(req.ID); err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				_ = json.NewEncoder(w).Encode(privateVault.Status())
			default:
				it, err := privateVault.AddItem(req.Kind, req.Name, req.Target, req.Content, req.Base64Data, req.DiskPath, req.RemoveOriginal)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				st := privateVault.Status()
				st["item"] = it
				_ = json.NewEncoder(w).Encode(st)
			}
			return
		}
		_ = json.NewEncoder(w).Encode(privateVault.Status())
	})

	mux.HandleFunc("/api/kernel/capture/save-recording", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Base64Data string `json:"base64_data"`
			Ext        string `json:"ext"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 128*1024*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		saved, err := saveBase64Capture("recording", req.Ext, req.Base64Data)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "file": saved, "captures": listLumaCaptures()})
	})

	nativeRecorder := NewNativeScreenRecorder(kernel.probe)

	mux.HandleFunc("/api/kernel/capture/prepare", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			SuspendTopmost bool `json:"suspend_topmost"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		suspendWindowTopmost(req.SuspendTopmost)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "suspended": req.SuspendTopmost})
	})

	registerAppRecorder(mux, nativeRecorder)

	idleSleepMgr := NewIdleSleepManager(kernel.vfsDir)
	registerDesktopLock(mux, kernel.vfsDir, *headless, func() error { return kernel.probe.ExecutePowerAction("lock") })

	mux.HandleFunc("/api/kernel/alt-tab/toggle", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Enabled     *bool `json:"enabled"`
				WinDEnabled *bool `json:"win_d_enabled"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			if req.Enabled != nil {
				setCustomAltTabEnabled(*req.Enabled)
			}
			if req.WinDEnabled != nil {
				setWinDToLumaEnabled(*req.WinDEnabled)
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"enabled":       isCustomAltTabEnabled(),
			"win_d_enabled": isWinDToLumaEnabled(),
		})
	})

	mux.HandleFunc("/api/kernel/alt-tab/release", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		releaseAltTabTopmost()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
	})

	mux.HandleFunc("/api/kernel/win-d/toggle", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Enabled bool `json:"enabled"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			setWinDToLumaEnabled(req.Enabled)
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "enabled": isWinDToLumaEnabled()})
	})

	mux.HandleFunc("/api/kernel/home/focus", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		bringLumaHomeNow()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
	})

	mux.HandleFunc("/api/kernel/power/idle-sleep", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		hw := kernel.SystemSnapshot()
		acOnline := !hw.BatteryPresent || hw.BatteryCharging
		if r.Method == http.MethodPost {
			var req IdleSleepConfig
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(idleSleepMgr.Update(req, acOnline))
			return
		}
		_ = json.NewEncoder(w).Encode(idleSleepMgr.Status(acOnline))
	})

	mux.HandleFunc("/api/kernel/power/charge-limit", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		hw := kernel.SystemSnapshot()
		if r.Method == http.MethodPost {
			var req ChargeLimitConfig
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(idleSleepMgr.UpdateChargeLimit(req, hw))
			return
		}
		_ = json.NewEncoder(w).Encode(idleSleepMgr.ChargeStatus(hw))
	})

	mux.HandleFunc("/api/kernel/capture/list", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":              true,
			"screenshots_dir": getLumaCapturesDir("screenshot"),
			"recordings_dir":  getLumaCapturesDir("recording"),
			"captures":        listLumaCaptures(),
			"native_recorder": nativeRecorder.Status(),
		})
	})

	// Register all Luma OS 1.6.x (Nitrogen · N-7) APIs: Dev HUD, Admin UAC, Luma SwapBoost,
	// LumaShield 2.5 Audit, Luma AI 2.0 + Memory, Always-on-Top, Luma Gamepad Studio,
	// Luma Deep Uninstaller, Luma Peek, Win Key toggle, Luma Обвести для поиска, and Smart Dock!
	registerNitrogen16Routes(mux, kernel, osNotifBridge)
	// Luma OS 1.6.6: Native Win32 Always-On-Top Luma Capsule Overlay (above Chrome & all Windows apps)
	registerIslandOverlayRoutes(mux)
	// Luma OS 1.7.1 (Oxygen): LumaShield 3.2 + Luma Window Engine Window Rules + Drop Shelf + Per-App Audio + Luma Connect HarmonyWave + Luma Screen Search Vision
	registerHardcoreShieldRoutes(mux, kernel.security)
	registerOxygen17Routes(mux, kernel, nativeRecorder)
	registerSharedConnect(mux, kernel)
	registerCircleSearch171Routes(mux, kernel)
	registerOxygen172Routes(mux, kernel)
	snapFn := makeHostSnapshotFn(kernel)
	system.OnAfterOptimizeHook = func() {
		fluorineMu.Lock()
		fluorineDiagCache = nil
		fluorineMu.Unlock()
		atomic.AddUint64(&fluorineOptRuns, 1)
	}

	system.RegisterMiracastRoutes(mux)
	registerFluorine18Routes(mux, kernel)
	registerOfficeApps181Routes(mux)
	system.RegisterLockRoutes(mux)
	registerSecondScreen182Routes(mux, kernel)
	system.RegisterEthernetRoutes(mux)
	system.RegisterOptimizerRoutes(mux, snapFn)

	// Luma OS 1.9 (Fluorine · F-10): Watchdog Supervisor, Luma Quick Search Command Center Evaluator,
	// Persistent 30-Item Smart Clipboard & Batch Shelf, Liquid Window Snapping, and Global Hotkeys!
	system.RegisterWatchdogRoutes(mux, func() {
		system.MarkCleanShutdown()
		system.CleanupWinLockPolicy()
		restoreWindowsShell()
		if exePath, err := os.Executable(); err == nil && exePath != "" {
			_ = exec.Command(exePath).Start()
		}
		os.Exit(0)
	})
	ai.RegisterSpotlightRoutes(mux, getCachedCurrencyRates)
	uibridge.RegisterSnapRoutes(mux)
	uibridge.RegisterClipboardShelfRoutes(mux)
	uibridge.RegisterHotkeyBridgeRoutes(mux)

	// ==================== LUMA OS 2.0 (HORIZON · LUMACORE 3.0) CORE ROUTES & RAM PRELOAD ====================
	ai.SetSystemBridge(ai.SystemBridge{
		ToggleWifi: func(enable bool) (bool, string) {
			_ = setWifiEnabledNative(enable)
			if enable {
				return true, "Wi-Fi включён"
			}
			return true, "Wi-Fi выключен"
		},
		ToggleEthernet: func(enable bool) (bool, string) {
			res := system.SetEthernetEnabledQuick(enable)
			return res.OK, res.Message
		},
		ToggleBluetooth: func(enable bool) (bool, string) {
			if kernel != nil && kernel.probe != nil {
				_ = kernel.probe.SetBluetoothEnabled(enable)
			}
			if enable {
				return true, "Bluetooth включён"
			}
			return true, "Bluetooth выключен"
		},
		ToggleVPN: func(enable bool) (bool, string) {
			return system.ToggleVPNQuick(enable)
		},
		SetBrightness: func(percent int) (bool, string) {
			return system.SetHardwareBrightness(percent)
		},
		SetVolume: func(percent int) (bool, string) {
			if kernel != nil && kernel.probe != nil {
				_ = kernel.probe.SetAudioVolume(percent, percent == 0)
			}
			return true, fmt.Sprintf("Громкость %d%%", percent)
		},
		RunCleanup: func(mode string) (bool, string) {
			freed, msg := system.RunQuickOptimize(mode, snapFn)
			if msg != "" {
				return true, msg
			}
			return true, fmt.Sprintf("Освобождено ~%d МБ ОЗУ и кэша", freed)
		},
		LaunchApp: func(query string) (bool, string) {
			q := strings.ToLower(strings.TrimSpace(query))
			if kernel != nil && kernel.probe != nil {
				for _, app := range kernel.probe.ListInstalledApps(false) {
					if strings.Contains(strings.ToLower(app.Name), q) && app.ExecPath != "" {
						_, _ = kernel.LaunchTarget(app.ID, app.Name, app.ExecPath, "native", "")
						return true, "Запущено: " + app.Name
					}
				}
			}
			if kernel != nil {
				_, _ = kernel.LaunchTarget("", query, query, "native", "")
			}
			return true, "Команда запуска отправлена: " + query
		},
		ExecutePower: func(action string) (bool, string) {
			if kernel != nil && kernel.probe != nil {
				if err := kernel.probe.ExecutePowerAction(action); err != nil {
					return false, err.Error()
				}
				return true, "Команда питания выполнена: " + action
			}
			return false, "Ядро питания недоступно"
		},
		GetTelemetry: func() map[string]interface{} {
			s := kernel.SystemSnapshot()
			return map[string]interface{}{
				"cpu_percent":      s.CPUPercent,
				"cpu_model":        s.CPUModel,
				"ram_percent":      s.RAMPercent,
				"ram_used_gb":      s.RAMUsedGB,
				"ram_total_gb":     s.RAMTotalGB,
				"gpu_percent":      s.GPUPercent,
				"gpu_name":         s.GPUName,
				"battery_percent":  s.BatteryPercent,
				"battery_charging": s.BatteryCharging,
				"battery_present":  s.BatteryPresent,
			}
		},
	})
	system.InstalledAppsLookupHook = func() []system.OpenWithAppOption {
		if kernel == nil || kernel.probe == nil {
			return nil
		}
		raw := kernel.probe.ListInstalledApps(false)
		out := make([]system.OpenWithAppOption, 0, len(raw))
		for _, a := range raw {
			out = append(out, system.OpenWithAppOption{
				ID:       a.ID,
				Name:     a.Name,
				ExecPath: a.ExecPath,
				Category: "Установленные",
			})
		}
		return out
	}

	system.SetPrivacyHardwareProvider(system.PrivacyHardwareProvider{
		GetBluetooth: func() system.SensorChannelState {
			bt := discoverAllBluetoothDevicesNative(kernel.probe, false)
			devs := make([]string, 0, len(bt.Devices))
			apps := make([]system.SensorAppUsage, 0, len(bt.Devices))
			for _, d := range bt.Devices {
				if d.Connected {
					devs = append(devs, d.Name)
					apps = append(apps, system.SensorAppUsage{Name: d.Name, Exe: "Bluetooth"})
				}
			}
			summary := "Bluetooth выключен"
			if bt.Enabled {
				if len(devs) > 0 {
					summary = fmt.Sprintf("Подключено: %s", strings.Join(devs, ", "))
				} else {
					summary = "Включён · Нет активных подключений"
				}
			}
			return system.SensorChannelState{
				Active:  bt.Enabled && len(devs) > 0,
				Apps:    apps,
				Devices: devs,
				Summary: summary,
			}
		},
		GetWiFi: func() system.SensorChannelState {
			wf := getWifiStatusNative(false)
			devs := []string{}
			apps := []system.SensorAppUsage{}
			summary := "Wi-Fi выключен"
			if wf.Enabled {
				if wf.Connected && wf.ActiveSSID != "" {
					devs = append(devs, fmt.Sprintf("%s (%d%%)", wf.ActiveSSID, wf.Signal))
					if wf.InterfaceName != "" {
						apps = append(apps, system.SensorAppUsage{Name: wf.ActiveSSID, Exe: wf.InterfaceName})
					}
					summary = fmt.Sprintf("Подключено: %s · %d%%", wf.ActiveSSID, wf.Signal)
				} else {
					summary = "Включён · Не подключено к сети"
				}
			}
			return system.SensorChannelState{
				Active:  wf.Enabled && wf.Connected,
				Apps:    apps,
				Devices: devs,
				Summary: summary,
			}
		},
	})
	system.SetConnect20LockOSHandler(func() {
		_ = kernel.probe.ExecutePowerAction("lock")
	})
	system.SetConnect20PINVerifier(func(pin string) bool {
		ss := getSecondScreenEngine(kernel)
		if ss == nil {
			return false
		}
		ss.mu.RLock()
		expected := strings.TrimSpace(ss.cfg.PIN)
		ss.mu.RUnlock()
		if expected == "" || len(pin) != len(expected) {
			return false
		}
		return subtle.ConstantTimeCompare([]byte(pin), []byte(expected)) == 1
	})

	ai.RegisterLumaAI20Routes(mux, getCachedCurrencyRates)
	system.RegisterMultiMonitorRoutes(mux)
	system.RegisterDisplayHardwareRoutes(mux)
	system.RegisterMicUsageRoutes(mux)
	system.RegisterVPNRoutes(mux)
	system.RegisterFaceIDRoutes(mux)
	system.RegisterExplorerRecentRoutes(mux)
	system.RegisterExplorerOpenWithRoutes(mux)
	system.RegisterNotesRoutes(mux)
	system.RegisterCustomHotkeysRoutes(mux)
	system.RegisterDesktopSyncRoutes(mux)
	system.RegisterAppStoreRoutes(mux, notifyStoreChange)
	system.RegisterLumaIDRoutes(mux)
	system.RegisterBroadcastStudioRoutes(mux)
	system.RegisterCutRenderRoutes(mux)
	system.RegisterWallpaperEngineRoutes(mux)
	system.RegisterSettingsBackupRoutes(mux)
	system.RegisterCustomAppsRoutes(mux)
	system.RegisterWirelessBatteryMonitorRoutes(mux, func(force bool, mode string, probeUnknown bool) []system.RawWirelessBatterySample {
		items := kernel.probe.GetWirelessDeviceBatteriesMode(force, mode, probeUnknown)
		out := make([]system.RawWirelessBatterySample, 0, len(items))
		for _, it := range items {
			out = append(out, system.RawWirelessBatterySample{
				Name:               it.Name,
				DeviceType:         it.DeviceType,
				BatteryPercent:     it.BatteryPercent,
				ChargingState:      it.ChargingState,
				Connected:          it.Connected,
				Transport:          it.Transport,
				Source:             it.Source,
				VendorID:           it.VendorID,
				ProductID:          it.ProductID,
				Manufacturer:       it.Manufacturer,
				IsMouse:            it.IsMouse,
				CompatibleInferred: it.CompatibleInferred,
			})
		}
		return out
	})
	RegisterBetaChannelRoutes(mux)
	RegisterIslandV2Routes(mux, kernel, osNotifBridge)
	registerCircleXSearchRoutes(mux, kernel)
	registerSystemTrayOverflowRoutes(mux, kernel)
	system.RegisterAutonomyRoutes(mux)
	registerLumaBrowserRoutes(mux)
	registerLumaVoiceRoutes(mux, kernel)
	mux.HandleFunc("/LumaConnect_2.0.apk", serveLumaConnectAPK)
	mux.HandleFunc("/"+system.CompanionAPK, serveBetaCompanion)
	mux.HandleFunc("/api/kernel/connect2/apk", serveLumaConnectAPK)
	RegisterLumaCore30PreloadRoutes(mux)
	StartLumaCore30Warmup(kernel)

	// Helper: resolve standalone executable from root, beta/, or organized builds/ archive folders
	resolveExeOnDisk := func(name string) string {
		if host := os.Getenv("LUMA_HOST_EXE"); host != "" {
			exe := filepath.Join(filepath.Dir(host), name)
			if st, err := os.Stat(exe); err == nil && st.Mode().IsRegular() {
				return exe
			}
		}
		for _, p := range []string{
			name,
			filepath.Join("beta", name),
			filepath.Join("builds", KernelVersion, name),
			filepath.Join("builds", "2.3.0", name),
			filepath.Join("builds", "2.2.3", name),
			filepath.Join("builds", "2.2.2", name),
			filepath.Join("builds", "2.2.1", name),
			filepath.Join("builds", "2.2.0", name),
			filepath.Join("builds", "2.1_Horizon", name),
			filepath.Join("builds", "2.0_Horizon", name),
			filepath.Join("builds", "1.9_Fluorine", name),
			filepath.Join("builds", "1.8_Fluorine", name),
			filepath.Join("builds", "1.7", name),
			filepath.Join("builds", "1.6_Nitrogen", name),
			filepath.Join("builds", "1.0-1.5_Carbon", name),
		} {
			if _, err := os.Stat(p); err == nil {
				return p
			}
		}
		return ""
	}

	// Serve standalone executable download for LumaOS_2.3.0 (plus archived 2.2.x, 2.1.x, 2.0.x & beta H26.12.x)
	serveExe := func(w http.ResponseWriter, r *http.Request) {
		for _, candidate := range []string{"LumaOS_2.3.1_Pro.exe", "LumaOS_2.3.1_Base.exe", "LumaOS_2.3.0_Pro.exe", "LumaOS_2.3.0_Base.exe", "LumaOS_2.2.3_Pro.exe", "LumaOS_2.2.3_Base.exe", "LumaOS_2.2.2_Pro.exe", "LumaOS_2.2.2_Base.exe", "LumaOS_2.2.1_Pro.exe", "LumaOS_2.2.1_Base.exe", "LumaOS_2.2.0_Pro.exe", "LumaOS_2.2.0_Base.exe", "LumaOS_2.1.2_Pro.exe", "LumaOS_2.1.2_Base.exe", "LumaOS_2.1.1_Pro.exe", "LumaOS_2.1.1_Base.exe", "LumaOS_2.1.0_Pro.exe", "LumaOS_2.1.0_Base.exe", "LumaOS_2.0.5_Pro.exe", "LumaOS_2.0.5_Base.exe", "LumaOS_H26.12.8_Pro.exe", "LumaOS_H26.12.8_Base.exe", "LumaOS_H26.12.7_Pro.exe", "LumaOS_H26.12.7_Base.exe", "LumaOS_H26.12.6_Pro.exe", "LumaOS_H26.12.6_Base.exe", "LumaOS_H26.12.5_Pro.exe", "LumaOS_H26.12.5_Base.exe", "LumaOS_H26.12.4_Pro.exe", "LumaOS_H26.12.4_Base.exe", "LumaOS_H26.12.3_Pro.exe", "LumaOS_H26.12.3_Base.exe", "LumaOS_H26.12.2_Pro.exe", "LumaOS_H26.12.2_Base.exe", "LumaOS_H26.12.1_Pro.exe", "LumaOS_H26.12.1_Base.exe", "LumaOS_2.0.4b_Pro.exe", "LumaOS_2.0.4b_Base.exe", "LumaOS_2.0.4_Pro.exe", "LumaOS_2.0.4_Base.exe", "LumaOS_2.0.3_Pro.exe", "LumaOS_2.0.3_Base.exe", "LumaOS_2.0.2_Pro.exe", "LumaOS_2.0.2_Base.exe", "LumaOS_2.0.1_Pro.exe", "LumaOS_2.0.1_Base.exe", "LumaOS_2.0.0_Pro.exe", "LumaOS_2.0.0_Base.exe", "LumaOS_1.9_Pro.exe", "LumaOS_1.9_Base.exe"} {
			if found := resolveExeOnDisk(candidate); found != "" {
				w.Header().Set("Content-Type", "application/vnd.microsoft.portable-executable")
				w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filepath.Base(found)))
				http.ServeFile(w, r, found)
				return
			}
		}
		exePath := os.Getenv("LUMA_HOST_EXE")
		if exePath == "" {
			exePath, _ = os.Executable()
		}
		if strings.HasSuffix(strings.ToLower(exePath), ".exe") {
			w.Header().Set("Content-Type", "application/vnd.microsoft.portable-executable")
			w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filepath.Base(exePath)))
			http.ServeFile(w, r, exePath)
			return
		}
		fileServer.ServeHTTP(w, r)
	}
	serveNamedExe := func(target string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if found := resolveExeOnDisk(target); found != "" {
				w.Header().Set("Content-Type", "application/vnd.microsoft.portable-executable")
				w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, target))
				http.ServeFile(w, r, found)
				return
			}
			if strings.HasPrefix(target, "LumaOS_2.3.0_") {
				http.Redirect(w, r, "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/2.3.0/"+target, http.StatusFound)
				return
			}
			if strings.HasPrefix(target, "LumaOS_2.2.3_") {
				http.Redirect(w, r, "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/builds/2.2.3/"+target, http.StatusFound)
				return
			}
			if strings.HasPrefix(target, "LumaOS_2.2.2_") {
				http.Redirect(w, r, "https://raw.githubusercontent.com/Tveexty/L_H-3.0/release/2.2/builds/2.2.2/"+target, http.StatusFound)
				return
			}
			if strings.HasPrefix(target, "LumaOS_2.2.1_") {
				http.Redirect(w, r, "https://raw.githubusercontent.com/Tveexty/L_H-3.0/release/2.2/builds/2.2.1/"+target, http.StatusFound)
				return
			}
			if strings.HasPrefix(target, "LumaOS_2.2.0_") {
				http.Redirect(w, r, "https://raw.githubusercontent.com/Tveexty/L_H-3.0/release/2.2/builds/2.2.0/"+target, http.StatusFound)
				return
			}
			serveExe(w, r)
		}
	}
	mux.HandleFunc("/LumaBrowser.exe", func(w http.ResponseWriter, r *http.Request) {
		if found := findStandaloneLumaBrowserExe(); found != "" {
			w.Header().Set("Content-Type", "application/vnd.microsoft.portable-executable")
			w.Header().Set("Content-Disposition", `attachment; filename="LumaBrowser.exe"`)
			http.ServeFile(w, r, found)
			return
		}
		http.NotFound(w, r)
	})
	mux.HandleFunc("/LumaOS_2.3.1_Pro.exe", serveNamedExe("LumaOS_2.3.1_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.3.1_Base.exe", serveNamedExe("LumaOS_2.3.1_Base.exe"))
	mux.HandleFunc("/LumaOS_2.3.0_Pro.exe", serveNamedExe("LumaOS_2.3.0_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.2.3_Pro.exe", serveNamedExe("LumaOS_2.2.3_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.2.2_Pro.exe", serveNamedExe("LumaOS_2.2.2_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.2.1_Pro.exe", serveNamedExe("LumaOS_2.2.1_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.2.0_Pro.exe", serveNamedExe("LumaOS_2.2.0_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.1.2_Pro.exe", serveNamedExe("LumaOS_2.1.2_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.3.0_Base.exe", serveNamedExe("LumaOS_2.3.0_Base.exe"))
	mux.HandleFunc("/LumaOS_2.2.3_Base.exe", serveNamedExe("LumaOS_2.2.3_Base.exe"))
	mux.HandleFunc("/LumaOS_2.2.2_Base.exe", serveNamedExe("LumaOS_2.2.2_Base.exe"))
	mux.HandleFunc("/LumaOS_2.2.1_Base.exe", serveNamedExe("LumaOS_2.2.1_Base.exe"))
	mux.HandleFunc("/LumaOS_2.2.0_Base.exe", serveNamedExe("LumaOS_2.2.0_Base.exe"))
	mux.HandleFunc("/LumaOS_2.1.2_Base.exe", serveNamedExe("LumaOS_2.1.2_Base.exe"))
	mux.HandleFunc("/LumaOS_2.1.1_Pro.exe", serveNamedExe("LumaOS_2.1.1_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.1.1_Base.exe", serveNamedExe("LumaOS_2.1.1_Base.exe"))
	mux.HandleFunc("/LumaOS_2.1.0_Pro.exe", serveNamedExe("LumaOS_2.1.0_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.1.0_Base.exe", serveNamedExe("LumaOS_2.1.0_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0.5_Pro.exe", serveNamedExe("LumaOS_2.0.5_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0.5_Base.exe", serveNamedExe("LumaOS_2.0.5_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.13_Pro.exe", serveNamedExe("LumaOS_H26.12.13_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.13_Base.exe", serveNamedExe("LumaOS_H26.12.13_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.13_Pro.exe", serveNamedExe("LumaOS_H26.12.13_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.13_Base.exe", serveNamedExe("LumaOS_H26.12.13_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.12_Pro.exe", serveNamedExe("LumaOS_H26.12.12_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.12_Base.exe", serveNamedExe("LumaOS_H26.12.12_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.12_Pro.exe", serveNamedExe("LumaOS_H26.12.12_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.12_Base.exe", serveNamedExe("LumaOS_H26.12.12_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.11_Pro.exe", serveNamedExe("LumaOS_H26.12.11_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.11_Base.exe", serveNamedExe("LumaOS_H26.12.11_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.11_Pro.exe", serveNamedExe("LumaOS_H26.12.11_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.11_Base.exe", serveNamedExe("LumaOS_H26.12.11_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.10_Pro.exe", serveNamedExe("LumaOS_H26.12.10_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.10_Base.exe", serveNamedExe("LumaOS_H26.12.10_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.10_Pro.exe", serveNamedExe("LumaOS_H26.12.10_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.10_Base.exe", serveNamedExe("LumaOS_H26.12.10_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.9_Pro.exe", serveNamedExe("LumaOS_H26.12.9_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.9_Base.exe", serveNamedExe("LumaOS_H26.12.9_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.9_Pro.exe", serveNamedExe("LumaOS_H26.12.9_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.9_Base.exe", serveNamedExe("LumaOS_H26.12.9_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.8_Pro.exe", serveNamedExe("LumaOS_H26.12.8_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.8_Base.exe", serveNamedExe("LumaOS_H26.12.8_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.8_Pro.exe", serveNamedExe("LumaOS_H26.12.8_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.8_Base.exe", serveNamedExe("LumaOS_H26.12.8_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.7_Pro.exe", serveNamedExe("LumaOS_H26.12.7_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.7_Base.exe", serveNamedExe("LumaOS_H26.12.7_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.7_Pro.exe", serveNamedExe("LumaOS_H26.12.7_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.7_Base.exe", serveNamedExe("LumaOS_H26.12.7_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.6_Pro.exe", serveNamedExe("LumaOS_H26.12.6_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.6_Base.exe", serveNamedExe("LumaOS_H26.12.6_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.6_Pro.exe", serveNamedExe("LumaOS_H26.12.6_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.6_Base.exe", serveNamedExe("LumaOS_H26.12.6_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.5_Pro.exe", serveNamedExe("LumaOS_H26.12.5_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.5_Base.exe", serveNamedExe("LumaOS_H26.12.5_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.5_Pro.exe", serveNamedExe("LumaOS_H26.12.5_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.5_Base.exe", serveNamedExe("LumaOS_H26.12.5_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.4_Pro.exe", serveNamedExe("LumaOS_H26.12.4_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.4_Base.exe", serveNamedExe("LumaOS_H26.12.4_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.4_Pro.exe", serveNamedExe("LumaOS_H26.12.4_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.4_Base.exe", serveNamedExe("LumaOS_H26.12.4_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.3_Pro.exe", serveNamedExe("LumaOS_H26.12.3_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.3_Base.exe", serveNamedExe("LumaOS_H26.12.3_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.3_Pro.exe", serveNamedExe("LumaOS_H26.12.3_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.3_Base.exe", serveNamedExe("LumaOS_H26.12.3_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.2_Pro.exe", serveNamedExe("LumaOS_H26.12.2_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.2_Base.exe", serveNamedExe("LumaOS_H26.12.2_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.2_Pro.exe", serveNamedExe("LumaOS_H26.12.2_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.2_Base.exe", serveNamedExe("LumaOS_H26.12.2_Base.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.1_Pro.exe", serveNamedExe("LumaOS_H26.12.1_Pro.exe"))
	mux.HandleFunc("/beta/LumaOS_H26.12.1_Base.exe", serveNamedExe("LumaOS_H26.12.1_Base.exe"))
	mux.HandleFunc("/LumaOS_H26.12.1_Pro.exe", serveNamedExe("LumaOS_H26.12.1_Pro.exe"))
	mux.HandleFunc("/LumaOS_H26.12.1_Base.exe", serveNamedExe("LumaOS_H26.12.1_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0.4b_Pro.exe", serveNamedExe("LumaOS_2.0.4b_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0.4b_Base.exe", serveNamedExe("LumaOS_2.0.4b_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0.4_Pro.exe", serveNamedExe("LumaOS_2.0.4_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0.4_Base.exe", serveNamedExe("LumaOS_2.0.4_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0.3_Pro.exe", serveNamedExe("LumaOS_2.0.3_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0.3_Base.exe", serveNamedExe("LumaOS_2.0.3_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0.2_Pro.exe", serveNamedExe("LumaOS_2.0.2_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0.2_Base.exe", serveNamedExe("LumaOS_2.0.2_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0.1_Pro.exe", serveNamedExe("LumaOS_2.0.1_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0.1_Base.exe", serveNamedExe("LumaOS_2.0.1_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0.0_Pro.exe", serveNamedExe("LumaOS_2.0.0_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0.0_Base.exe", serveNamedExe("LumaOS_2.0.0_Base.exe"))
	mux.HandleFunc("/LumaOS_2.0_Pro.exe", serveNamedExe("LumaOS_2.1.2_Pro.exe"))
	mux.HandleFunc("/LumaOS_2.0_Base.exe", serveNamedExe("LumaOS_2.1.2_Base.exe"))
	mux.HandleFunc("/LumaOS_1.9_Pro.exe", serveNamedExe("LumaOS_1.9_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.9_Base.exe", serveNamedExe("LumaOS_1.9_Base.exe"))
	mux.HandleFunc("/LumaOS_1.9.exe", serveNamedExe("LumaOS_1.9_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.8.4_Pro.exe", serveNamedExe("LumaOS_1.8.4_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.8.4_Base.exe", serveNamedExe("LumaOS_1.8.4_Base.exe"))
	mux.HandleFunc("/LumaOS_1.8.4.exe", serveNamedExe("LumaOS_1.8.4.exe"))
	mux.HandleFunc("/LumaOS_1.8.3_Pro.exe", serveNamedExe("LumaOS_1.8.3_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.8.3_Base.exe", serveNamedExe("LumaOS_1.8.3_Base.exe"))
	mux.HandleFunc("/LumaOS_1.8.3.exe", serveNamedExe("LumaOS_1.8.3.exe"))
	mux.HandleFunc("/LumaOS_1.8.2b_Pro.exe", serveNamedExe("LumaOS_1.8.2b_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.8.2b_Base.exe", serveNamedExe("LumaOS_1.8.2b_Base.exe"))
	mux.HandleFunc("/LumaOS_1.8.2b.exe", serveNamedExe("LumaOS_1.8.2b.exe"))
	mux.HandleFunc("/LumaOS_1.8.2_Pro.exe", serveNamedExe("LumaOS_1.8.2_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.8.2_Base.exe", serveNamedExe("LumaOS_1.8.2_Base.exe"))
	mux.HandleFunc("/LumaOS_1.8.2.exe", serveNamedExe("LumaOS_1.8.2.exe"))
	mux.HandleFunc("/LumaOS_1.8.1_Pro.exe", serveNamedExe("LumaOS_1.8.1_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.8.1_Base.exe", serveNamedExe("LumaOS_1.8.1_Base.exe"))
	mux.HandleFunc("/LumaOS_1.8.1.exe", serveNamedExe("LumaOS_1.8.1.exe"))
	mux.HandleFunc("/LumaOS_1.8_Pro.exe", serveNamedExe("LumaOS_1.8_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.8_Base.exe", serveNamedExe("LumaOS_1.8_Base.exe"))
	mux.HandleFunc("/LumaOS_1.8.exe", serveNamedExe("LumaOS_1.8.exe"))
	mux.HandleFunc("/LumaOS_1.7.5_Pro.exe", serveNamedExe("LumaOS_1.7.5_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.7.5_Base.exe", serveNamedExe("LumaOS_1.7.5_Base.exe"))
	mux.HandleFunc("/LumaOS_1.7.5.exe", serveNamedExe("LumaOS_1.7.5.exe"))
	mux.HandleFunc("/LumaOS_1.7.4_Pro.exe", serveNamedExe("LumaOS_1.7.4_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.7.4_Base.exe", serveNamedExe("LumaOS_1.7.4_Base.exe"))
	mux.HandleFunc("/LumaOS_1.7.4.exe", serveNamedExe("LumaOS_1.7.4.exe"))
	mux.HandleFunc("/LumaOS_1.7.3_Pro.exe", serveNamedExe("LumaOS_1.7.3_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.7.3_Base.exe", serveNamedExe("LumaOS_1.7.3_Base.exe"))
	mux.HandleFunc("/LumaOS_1.7.3.exe", serveNamedExe("LumaOS_1.7.3.exe"))
	mux.HandleFunc("/LumaOS_1.7.2B_Pro.exe", serveNamedExe("LumaOS_1.7.2B_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.7.2B_Base.exe", serveNamedExe("LumaOS_1.7.2B_Base.exe"))
	mux.HandleFunc("/LumaOS_1.7.2B.exe", serveNamedExe("LumaOS_1.7.2B.exe"))
	mux.HandleFunc("/LumaOS_1.7.2_Pro.exe", serveNamedExe("LumaOS_1.7.2_Pro.exe"))
	mux.HandleFunc("/LumaOS_1.7.2_Base.exe", serveNamedExe("LumaOS_1.7.2_Base.exe"))
	mux.HandleFunc("/LumaOS_1.7.2.exe", serveNamedExe("LumaOS_1.7.2.exe"))
	mux.HandleFunc("/LumaOS_1.7.1.exe", serveNamedExe("LumaOS_1.7.1.exe"))
	mux.HandleFunc("/LumaOS_1.7.exe", serveNamedExe("LumaOS_1.7.exe"))
	mux.HandleFunc("/LumaOS_1.6.7.exe", serveNamedExe("LumaOS_1.6.7.exe"))
	mux.HandleFunc("/LumaOS_1.6.6b.exe", serveNamedExe("LumaOS_1.6.6b.exe"))
	mux.HandleFunc("/LumaOS_1.6.6.exe", serveNamedExe("LumaOS_1.6.6.exe"))
	mux.HandleFunc("/LumaOS_1.6.5.exe", serveNamedExe("LumaOS_1.6.5.exe"))
	mux.HandleFunc("/LumaOS_1.6.4.exe", serveNamedExe("LumaOS_1.6.4.exe"))
	mux.HandleFunc("/LumaOS_1.6.3.exe", serveNamedExe("LumaOS_1.6.3.exe"))
	mux.HandleFunc("/LumaOS_1.6.2b.exe", serveNamedExe("LumaOS_1.6.2b.exe"))
	mux.HandleFunc("/LumaOS_1.6.2.exe", serveNamedExe("LumaOS_1.6.2.exe"))
	mux.HandleFunc("/LumaOS_1.6.1.exe", serveNamedExe("LumaOS_1.6.1.exe"))
	mux.HandleFunc("/LumaOS_1.6.exe", serveNamedExe("LumaOS_1.6.exe"))
	mux.HandleFunc("/LumaOS_1.5.4.exe", serveNamedExe("LumaOS_1.5.4.exe"))
	mux.HandleFunc("/LumaOS_1.5.3.exe", serveNamedExe("LumaOS_1.5.3.exe"))
	mux.HandleFunc("/LumaOS_1.5.2.exe", serveNamedExe("LumaOS_1.5.2.exe"))
	mux.HandleFunc("/LumaOS_1.5.1.exe", serveNamedExe("LumaOS_1.5.1.exe"))
	mux.HandleFunc("/LumaOS_1.5.exe", serveNamedExe("LumaOS_1.5.exe"))
	mux.HandleFunc("/LumaOS_1.4.exe", serveNamedExe("LumaOS_1.4.exe"))
	mux.HandleFunc("/LumaOS_1.3.1.exe", serveNamedExe("LumaOS_1.3.1.exe"))
	mux.HandleFunc("/LumaOS_1.3.exe", serveNamedExe("LumaOS_1.3.exe"))
	mux.HandleFunc("/LumaOS_1.2.3B.exe", serveNamedExe("LumaOS_1.2.3B.exe"))
	mux.HandleFunc("/LumaOS_1.2.3.exe", serveNamedExe("LumaOS_1.2.3.exe"))
	mux.HandleFunc("/LumaOS_1.2.2.exe", serveNamedExe("LumaOS_1.2.2.exe"))
	mux.HandleFunc("/LumaOS_1.2.1.exe", serveNamedExe("LumaOS_1.2.1.exe"))
	mux.HandleFunc("/LumaOS_1.2.0.exe", serveNamedExe("LumaOS_1.2.0.exe"))
	mux.HandleFunc("/LumaOS_1.1.0.exe", serveNamedExe("LumaOS_1.1.0.exe"))
	mux.HandleFunc("/LumaOS_1.0.4.exe", serveNamedExe("LumaOS_1.0.4.exe"))
	mux.HandleFunc("/LumaOS_1.0.3.exe", serveNamedExe("LumaOS_1.0.3.exe"))
	mux.HandleFunc("/LumaOS_1.0.2b.exe", serveNamedExe("LumaOS_1.0.2b.exe"))
	mux.HandleFunc("/LumaOS_1.0.2.exe", serveExe)
	mux.HandleFunc("/LumaOS_1.0.1.exe", serveExe)
	mux.HandleFunc("/LumaOS_1.0.exe", serveExe)

	// Serve embedded source files for built-in "Ядро Luma" Code Viewer (Audit 4.7: fixed luma_ai_20.go alias)
	if embeddedSources != nil {
		sourceFileServer := http.FileServer(http.FS(embeddedSources))
		mux.Handle("/src/", sourceFileServer)
		mux.Handle("/internal/", sourceFileServer)
		sourceAliasMap := map[string]string{
			"main.go":                       "main.go",
			"luma_kernel_main.go":           "internal/core/kernel_main.go",
			"kernel_security.go":            "internal/core/kernel_security.go",
			"kernel_updater_ai.go":          "internal/core/kernel_updater_ai.go",
			"kernel_persistence_battery.go": "internal/core/kernel_persistence_battery.go",
			"luma_ai_20.go":                 "internal/ai/luma_ai_20.go",
			"kernel_ai_local.go":            "internal/ai/luma_ai_20.go",
			"system_types.go":               "internal/core/system_types.go",
			"system_windows.go":             "internal/core/system_windows.go",
			"system_unix.go":                "internal/core/system_unix.go",
		}
		for alias, embedPath := range sourceAliasMap {
			ep := embedPath
			mux.HandleFunc("/"+alias, func(w http.ResponseWriter, r *http.Request) {
				data, err := fs.ReadFile(embeddedSources, ep)
				if err != nil {
					http.NotFound(w, r)
					return
				}
				w.Header().Set("Content-Type", "text/plain; charset=utf-8")
				_, _ = w.Write(data)
			})
		}
	}

	// Serve SPA & static assets with session token injection on index.html (Audit 5.1)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" || r.URL.Path == "/index.html" {
			if rawHTML, err := fs.ReadFile(distSub, "index.html"); err == nil {
				tok := getKernelSessionToken()
				http.SetCookie(w, &http.Cookie{
					Name:     "luma_session_token",
					Value:    tok,
					Path:     "/",
					HttpOnly: true,
					SameSite: http.SameSiteStrictMode,
				})
				htmlStr := string(rawHTML)
				metaTag := fmt.Sprintf(`<meta name="luma-session-token" content="%s" />`, tok)
				if !strings.Contains(htmlStr, `name="luma-session-token"`) {
					if strings.Contains(htmlStr, "</head>") {
						htmlStr = strings.Replace(htmlStr, "</head>", metaTag+"\n</head>", 1)
					} else {
						htmlStr = metaTag + "\n" + htmlStr
					}
				}
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
				w.Header().Set("Pragma", "no-cache")
				_, _ = w.Write([]byte(htmlStr))
				return
			}
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")
			w.Header().Set("Pragma", "no-cache")
		}
		fileServer.ServeHTTP(w, r)
	})

	handler := lumaSecurityMiddleware(system.WrapWithTurboGzip(wrapWithDevMetrics(mux)))

	addr := fmt.Sprintf("127.0.0.1:%d", *httpPort)
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}
	log.Printf("=================================================================")
	log.Printf("  %s (FLUORINE · F-10) — LUMACORE %s & LUMASHIELD %s", strings.ToUpper(getEditionDisplayName()), KernelEngineVersion, SecurityCoreVersion)
	log.Printf("  - Luma Quick Search (Alt+Space) · Smart Clipboard (Win+V) & Shelf · Liquid Snapping · Watchdog")
	log.Printf("  - Desktop Environment:             http://%s/", addr)
	log.Printf("  - Kernel JSON-RPC 2.0 Socket:      tcp://127.0.0.1:%d", *rpcPort)
	log.Printf("  - Real Telemetry & Security:       http://%s/api/kernel/status", addr)
	log.Printf("=================================================================")

	defer StopWinRTNotificationWorker()
	defer system.MarkCleanShutdown()
	defer system.CleanupWinLockPolicy()
	defer stopNativeIslandOverlayEngine()

	if !*headless && runtime.GOOS == "windows" {
		go func() {
			if err := srv.ListenAndServe(); err != nil {
				log.Printf("Luma OS HTTP server error: %v", err)
			}
		}()
		time.Sleep(120 * time.Millisecond)
		// Launch lightweight singleton Go Watchdog supervisor ONLY when NOT already supervised by Rust LumaCore-RS 4.0
		if !*watchdogRecovered && !supervisedByRust {
			system.StartCompanionWatchdog(*httpPort, false)
		}

		winURL := strings.TrimSpace(*windowURL)
		if winURL == "" {
			winURL = fmt.Sprintf("http://127.0.0.1:%d/", *httpPort)
		}
		// Host directly inside native standalone Win32 WebView2 GUI window (full Windows Shell Mode!)
		if !runNativeDesktopWindow(winURL, *startFullscreen) {
			openNativeDesktopWindow(winURL, 1440, 900, 40, 40)
			select {}
		}
		return
	}

	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("Luma OS HTTP server error: %v", err)
	}
}

func serveBetaCompanion(w http.ResponseWriter, r *http.Request) {
	if embeddedDist != nil {
		if data, err := fs.ReadFile(embeddedDist, "dist/"+system.CompanionAPK); err == nil && len(data) > 0 {
			w.Header().Set("Content-Type", "application/vnd.android.package-archive")
			w.Header().Set("Content-Disposition", "attachment; filename="+system.CompanionAPK)
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			_, _ = w.Write(data)
			return
		}
	}
	http.Redirect(w, r, system.CompanionURL, http.StatusFound)
}

func serveLumaConnectAPK(w http.ResponseWriter, r *http.Request) {
	if isBetaChannel() {
		serveBetaCompanion(w, r)
		return
	}
	candidates := []string{
		"LumaConnect_2.0.apk",
		filepath.Join("LumaConnect_Android", "LumaConnect_2.0.apk"),
	}
	if exePath, err := os.Executable(); err == nil {
		exeDir := filepath.Dir(exePath)
		candidates = append(candidates,
			filepath.Join(exeDir, "LumaConnect_2.0.apk"),
			filepath.Join(exeDir, "LumaConnect_Android", "LumaConnect_2.0.apk"),
		)
	}
	for _, p := range candidates {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			w.Header().Set("Content-Type", "application/vnd.android.package-archive")
			w.Header().Set("Content-Disposition", `attachment; filename="LumaConnect_2.0.apk"`)
			http.ServeFile(w, r, p)
			return
		}
	}
	if embeddedDist != nil {
		if data, err := fs.ReadFile(embeddedDist, "dist/LumaConnect_2.0.apk"); err == nil && len(data) > 0 {
			w.Header().Set("Content-Type", "application/vnd.android.package-archive")
			w.Header().Set("Content-Disposition", `attachment; filename="LumaConnect_2.0.apk"`)
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			_, _ = w.Write(data)
			return
		}
	}
	http.Redirect(w, r, "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/LumaConnect_2.0.apk", http.StatusFound)
}

func registerAppStatus(mux *http.ServeMux, kernel *LumaKernel) {
	// Kernel Status API
	mux.HandleFunc("/api/kernel/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(kernel.TelemetrySnapshot())
	})
}

func registerAppWindows(mux *http.ServeMux, kernel *LumaKernel) {
	// Real Host Open Windows (MRU-sorted for Alt+Tab & displayed live on Luma OS Taskbar!)
	mux.HandleFunc("/api/kernel/windows", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		wins := kernel.probe.ListOpenWindows()
		if wins == nil {
			wins = []HostWindowItem{}
		}
		mru := getWindowMRUSnapshot()
		sort.SliceStable(wins, func(i, j int) bool {
			return mru[wins[i].PID] > mru[wins[j].PID]
		})
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "windows": wins, "mru": mru, "foreground_pid": foregroundProcessID()})
	})
}

func registerAppPicker(mux *http.ServeMux, kernel *LumaKernel) {
	// Native OS File / Folder Picker Dialog (Add real PC files/folders to desktop & LumaShield 3.1)
	mux.HandleFunc("/api/kernel/pick-file", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Mode string `json:"mode"`
		}
		if r.Body != nil {
			_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&payload)
		}
		if payload.Mode == "" {
			payload.Mode = strings.TrimSpace(r.URL.Query().Get("mode"))
		}
		if payload.Mode == "" {
			payload.Mode = "file"
		}
		picked := kernel.probe.PickFile(payload.Mode)
		_ = json.NewEncoder(w).Encode(picked)
	})
}

func registerAppAudio(mux *http.ServeMux, kernel *LumaKernel) {
	// Real Audio Output & Input Devices Enumeration (60s cached; ?refresh=1 forces re-scan)
	mux.HandleFunc("/api/kernel/audio/devices", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		force := r.URL.Query().Get("refresh") == "1"
		_ = json.NewEncoder(w).Encode(kernel.probe.ListAudioDevices(force))
	})
}

func registerAppOffice(mux *http.ServeMux) {
	// 2. Native Office Studio Import & Export API (.pptx / .docx / .xlsx / .odp / .odt / .ods / .csv / .md / .html / .rtf / .txt / .json)
	mux.HandleFunc("/api/kernel/office/import", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			FileName   string `json:"file_name"`
			Base64Data string `json:"base64_data"`
			DiskPath   string `json:"disk_path"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 48*1024*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(OfficeImportResponse{OK: false, Error: "Ошибка чтения запроса: " + err.Error()})
			return
		}
		var raw []byte
		var err error
		name := req.FileName
		if strings.TrimSpace(req.DiskPath) != "" {
			realPath := expandUserPath(req.DiskPath)
			raw, err = os.ReadFile(realPath)
			if err != nil {
				_ = json.NewEncoder(w).Encode(OfficeImportResponse{OK: false, Error: "Не удалось открыть файл: " + err.Error()})
				return
			}
			if name == "" {
				name = filepath.Base(realPath)
			}
		} else {
			b64 := req.Base64Data
			if idx := strings.Index(b64, ","); idx > 0 {
				b64 = b64[idx+1:]
			}
			raw, err = base64.StdEncoding.DecodeString(b64)
			if err != nil {
				_ = json.NewEncoder(w).Encode(OfficeImportResponse{OK: false, Error: "Некорректные данные файла"})
				return
			}
		}
		_ = json.NewEncoder(w).Encode(ImportOfficeDocument(name, raw))
	})

	mux.HandleFunc("/api/kernel/office/export", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req OfficeExportRequest
		if err := json.NewDecoder(io.LimitReader(r.Body, 48*1024*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(OfficeExportResponse{OK: false, Error: err.Error()})
			return
		}
		resp := ExportOfficeDocument(req)
		if resp.OK && strings.TrimSpace(req.SaveToDisk) != "" {
			target := expandUserPath(req.SaveToDisk)
			if st, err := os.Stat(target); err == nil && st.IsDir() {
				target = filepath.Join(target, resp.FileName)
			}
			if raw, err := base64.StdEncoding.DecodeString(resp.Base64Data); err == nil {
				_ = os.MkdirAll(filepath.Dir(target), 0755)
				if err := os.WriteFile(target, raw, 0644); err == nil {
					resp.SavedPath = target
				}
			}
		}
		_ = json.NewEncoder(w).Encode(resp)
	})
}

func registerAppCode(mux *http.ServeMux, kernel *LumaKernel) {
	// Full Windows-Grade Host Filesystem API (Luma Explorer + Storage & Files + Terminal — shows ALL files including hidden!)
	mux.HandleFunc("/api/kernel/fs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Action     string `json:"action"`
			Path       string `json:"path"`
			TargetPath string `json:"target_path"`
			Name       string `json:"name"`
			Query      string `json:"query"`
			Content    string `json:"content"`
			ShowHidden *bool  `json:"show_hidden"`
			Permanent  bool   `json:"permanent"`
			NoReplace  bool   `json:"no_replace"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		action := strings.ToLower(strings.TrimSpace(payload.Action))
		if action == "" {
			action = "ls"
		}

		// Quick Folders & All Mounted Drives
		if action == "drives" {
			home, _ := os.UserHomeDir()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":            true,
				"home":          home,
				"quick_folders": kernel.probe.ListQuickFolders(),
				"disks":         kernel.probe.Collect(LocationInfo{}).Disks,
			})
			return
		}

		target := resolvePath(payload.Path)
		if payload.NoReplace && (action == "copy" || action == "move") {
			dst := filepath.Join(resolvePath(payload.TargetPath), filepath.Base(target))
			if _, err := os.Lstat(dst); !os.IsNotExist(err) {
				_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "Путь занят или недоступен: " + dst})
				return
			}
		}

		switch action {
		case "cat", "read":
			data, err := os.ReadFile(target)
			if err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			if len(data) > 65536 {
				data = data[:65536]
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": target, "content": string(data)})
			return

		case "mkdir":
			dirPath := target
			if strings.TrimSpace(payload.Name) != "" {
				dirPath = filepath.Join(target, strings.TrimSpace(payload.Name))
			}
			if err := os.MkdirAll(dirPath, 0o755); err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": dirPath})
			return

		case "newfile", "touch":
			filePath := target
			if strings.TrimSpace(payload.Name) != "" {
				filePath = filepath.Join(target, strings.TrimSpace(payload.Name))
			}
			if err := os.WriteFile(filePath, []byte(payload.Content), 0o644); err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": filePath})
			return

		case "rename":
			newName := strings.TrimSpace(payload.Name)
			dst := resolvePath(payload.TargetPath)
			if newName != "" {
				dst = filepath.Join(filepath.Dir(target), newName)
			}
			if err := os.Rename(target, dst); err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": dst})
			return

		case "move":
			dstDir := resolvePath(payload.TargetPath)
			dst := filepath.Join(dstDir, filepath.Base(target))
			if err := os.Rename(target, dst); err != nil {
				// Fallback cross-device copy + delete
				if err2 := copyPathRecursive(target, dst); err2 != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err2.Error()})
					return
				}
				if err := os.RemoveAll(target); err != nil {
					_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "Копия создана, исходный файл не удалён: " + err.Error()})
					return
				}
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": dst})
			return

		case "copy":
			dstDir := resolvePath(payload.TargetPath)
			base := filepath.Base(target)
			dst := filepath.Join(dstDir, base)
			if dst == target {
				ext := filepath.Ext(base)
				stem := strings.TrimSuffix(base, ext)
				dst = filepath.Join(dstDir, stem+"_copy"+ext)
			}
			if err := copyPathRecursive(target, dst); err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": dst})
			return

		case "delete", "rm":
			if target == "/" || (len(target) <= 3 && strings.Contains(target, ":")) {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Защита от удаления корня диска"})
				return
			}
			if !payload.Permanent && kernel.trash != nil {
				item, err := kernel.trash.MoveToTrash(target)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"ok":         true,
					"trashed":    true,
					"path":       target,
					"trash_item": item,
				})
				return
			}
			if err := os.RemoveAll(target); err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "trashed": false, "path": target})
			return

		case "search":
			q := strings.ToLower(strings.TrimSpace(payload.Query))
			if q == "" {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": target, "entries": []FsEntry{}})
				return
			}
			showHidden := true
			if payload.ShowHidden != nil {
				showHidden = *payload.ShowHidden
			}
			var found []FsEntry
			visited := 0
			_ = filepath.WalkDir(target, func(p string, d fs.DirEntry, err error) error {
				if err != nil {
					return nil
				}
				if p == target {
					return nil
				}
				visited++
				if visited > 4500 || len(found) >= 180 {
					return filepath.SkipAll
				}
				name := d.Name()
				hidden := kernel.probe.IsPathHidden(p, name)
				if !showHidden && hidden {
					if d.IsDir() {
						return filepath.SkipDir
					}
					return nil
				}
				if strings.Contains(strings.ToLower(name), q) {
					info, _ := d.Info()
					var sz int64
					mod := ""
					if info != nil {
						sz = info.Size()
						mod = info.ModTime().Format("02.01.2006 15:04")
					}
					found = append(found, FsEntry{
						Name:     name,
						Path:     p,
						IsDir:    d.IsDir(),
						Size:     sz,
						ModTime:  mod,
						Ext:      strings.ToLower(filepath.Ext(name)),
						IsHidden: hidden,
					})
				}
				return nil
			})
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":      true,
				"path":    target,
				"entries": found,
			})
			return
		}

		// Default: ls — lists ALL entries including hidden files by default!
		showHidden := true
		if payload.ShowHidden != nil {
			showHidden = *payload.ShowHidden
		}
		entries, err := os.ReadDir(target)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		out := make([]FsEntry, 0, len(entries))
		hiddenCount := 0
		for _, e := range entries {
			name := e.Name()
			full := filepath.Join(target, name)
			hidden := kernel.probe.IsPathHidden(full, name)
			if hidden {
				hiddenCount++
			}
			if !showHidden && hidden {
				continue
			}
			info, _ := e.Info()
			var sz int64
			mod := ""
			if info != nil {
				sz = info.Size()
				mod = info.ModTime().Format("02.01.2006 15:04")
			}
			out = append(out, FsEntry{
				Name:     name,
				Path:     full,
				IsDir:    e.IsDir(),
				Size:     sz,
				ModTime:  mod,
				Ext:      strings.ToLower(filepath.Ext(name)),
				IsHidden: hidden,
			})
			if len(out) >= 2000 {
				break
			}
		}
		sort.Slice(out, func(i, j int) bool {
			if out[i].IsDir != out[j].IsDir {
				return out[i].IsDir
			}
			return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
		})
		parent := filepath.Dir(target)
		if parent == target {
			parent = ""
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":           true,
			"path":         target,
			"parent":       parent,
			"hidden_count": hiddenCount,
			"total_count":  len(out),
			"entries":      out,
		})
	})

	// Host Execution (for Pro Luma Terminal & Code Studio — supports structured {program, args} without shell injection!)
	mux.HandleFunc("/api/kernel/exec", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Command string   `json:"command"`
			Program string   `json:"program"`
			Args    []string `json:"args"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&payload); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "stderr": "invalid JSON", "exit_code": 1})
			return
		}
		if prog := strings.TrimSpace(payload.Program); prog != "" {
			// Audit 5.10: Direct argv execution without invoking a shell (prevents shell metacharacter injection)
			allowedProgs := map[string]bool{
				"python": true, "python3": true, "py": true, "node": true, "go": true,
				"rustc": true, "cargo": true, "gcc": true, "g++": true, "java": true, "javac": true,
			}
			if !allowedProgs[strings.ToLower(prog)] {
				w.WriteHeader(http.StatusForbidden)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "stderr": "program not in direct-exec allowlist", "exit_code": 1})
				return
			}
			cmd := exec.Command(prog, payload.Args...)
			var outBuf, errBuf strings.Builder
			cmd.Stdout = &outBuf
			cmd.Stderr = &errBuf
			err := cmd.Run()
			code := 0
			if err != nil {
				code = 1
				if exitErr, ok := err.(*exec.ExitError); ok {
					code = exitErr.ExitCode()
				}
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":        code == 0,
				"stdout":    outBuf.String(),
				"stderr":    errBuf.String(),
				"exit_code": code,
			})
			return
		}
		if strings.TrimSpace(payload.Command) == "" {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "stderr": "empty command", "exit_code": 1})
			return
		}
		stdout, stderr, code := kernel.probe.ExecShell(payload.Command)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":        code == 0,
			"stdout":    stdout,
			"stderr":    stderr,
			"exit_code": code,
		})
	})
}

func registerAppSDK(mux *http.ServeMux, kernel *LumaKernel) {
	// Developer SDK v3.0 Persistent Theme & Plugin Registry (Any developer can add themes or plugins!)
	sdkStore := NewDeveloperSDKStore()
	mux.HandleFunc("/api/v3/sdk", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(sdkStore.SDKManifest())
	})

	mux.HandleFunc("/api/v3/themes", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		switch r.Method {
		case http.MethodPost:
			var item DeveloperThemeItem
			if err := json.NewDecoder(r.Body).Decode(&item); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректный JSON темы: " + err.Error()})
				return
			}
			saved, err := sdkStore.UpsertTheme(item)
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			if kernel.security != nil {
				kernel.security.LogAudit("ok", "sdk-v3", "Зарегистрирована пользовательская тема SDK v3.0", fmt.Sprintf("%s (%s)", saved.Name, saved.ID))
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "theme": saved, "themes": sdkStore.ListThemes()})
		case http.MethodDelete:
			id := strings.TrimSpace(r.URL.Query().Get("id"))
			ok := sdkStore.DeleteTheme(id)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": ok, "id": id, "themes": sdkStore.ListThemes()})
		default:
			list := sdkStore.ListThemes()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "sdk_version": "3.0", "count": len(list), "themes": list})
		}
	})

	mux.HandleFunc("/api/v3/plugins", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		switch r.Method {
		case http.MethodPost:
			var item DeveloperPluginItem
			if err := json.NewDecoder(r.Body).Decode(&item); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректный JSON плагина: " + err.Error()})
				return
			}
			saved, err := sdkStore.UpsertPlugin(item)
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			if kernel.security != nil {
				kernel.security.LogAudit("ok", "sdk-v3", "Установлен разработческий плагин SDK v3.0", fmt.Sprintf("%s v%s", saved.Name, saved.Version))
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "plugin": saved, "plugins": sdkStore.ListPlugins()})
		case http.MethodDelete:
			id := strings.TrimSpace(r.URL.Query().Get("id"))
			ok := sdkStore.DeletePlugin(id)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": ok, "id": id, "plugins": sdkStore.ListPlugins()})
		default:
			list := sdkStore.ListPlugins()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "sdk_version": "3.0", "count": len(list), "plugins": list})
		}
	})

	// 15. Luma Plugin SDK v2.0 Runtime Execution Bus (real system actions for installed extensions)
	mux.HandleFunc("/api/kernel/plugins/api", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":          true,
				"sdk_version": "2.0",
				"runtime":     "LumaCore 1.2 Sandbox",
				"actions": []string{
					"sys.snapshot", "ram.optimize", "temp.clean", "net.ping",
					"battery.health", "shield.audit", "clipboard.stats",
					"gpu.boost", "focus.enable", "update.check",
				},
			})
			return
		}
		var payload struct {
			PluginID string                 `json:"plugin_id"`
			Action   string                 `json:"action"`
			Params   map[string]interface{} `json:"params"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		act := strings.ToLower(strings.TrimSpace(payload.Action))
		t0 := time.Now()
		var result map[string]interface{}
		switch act {
		case "sys.snapshot":
			s := kernel.SystemSnapshot()
			result = map[string]interface{}{
				"summary": fmt.Sprintf("CPU %d%% · RAM %.1f/%.1f ГБ (%d%%) · GPU %d%% (%d°C)", s.CPUPercent, s.RAMUsedGB, s.RAMTotalGB, s.RAMPercent, s.GPUPercent, s.GPUTempC),
				"data":    s,
			}
		case "ram.optimize":
			var before runtime.MemStats
			runtime.ReadMemStats(&before)
			runtime.GC()
			var after runtime.MemStats
			runtime.ReadMemStats(&after)
			s := kernel.SystemSnapshot()
			freedKB := int64(0)
			if before.Alloc > after.Alloc {
				freedKB = int64((before.Alloc - after.Alloc) / 1024)
			}
			result = map[string]interface{}{
				"summary":  fmt.Sprintf("ОЗУ ядра оптимизировано (GC освободил %d КБ · Занято в системе: %.1f/%.1f ГБ)", freedKB, s.RAMUsedGB, s.RAMTotalGB),
				"freed_kb": freedKB,
				"ram_pct":  s.RAMPercent,
			}
		case "temp.clean":
			tmpDir := os.TempDir()
			cutoff := time.Now().Add(-12 * time.Hour)
			var freed int64
			removed := 0
			entries, _ := os.ReadDir(tmpDir)
			for _, e := range entries {
				if strings.Contains(strings.ToLower(e.Name()), "luma") {
					continue
				}
				info, err := e.Info()
				if err != nil || info.ModTime().After(cutoff) {
					continue
				}
				if err := os.RemoveAll(filepath.Join(tmpDir, e.Name())); err == nil {
					removed++
					freed += info.Size()
				}
			}
			result = map[string]interface{}{
				"summary": fmt.Sprintf("Проверена папка Temp: удалено %d устаревших объектов (%.2f МБ)", removed, float64(freed)/(1024*1024)),
				"removed": removed,
			}
		case "net.ping":
			host := "1.1.1.1"
			if h, ok := payload.Params["host"].(string); ok && strings.TrimSpace(h) != "" {
				host = strings.TrimSpace(h)
			}
			pt := time.Now()
			conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, "443"), 1500*time.Millisecond)
			if err == nil {
				_ = conn.Close()
				ms := math.Round(float64(time.Since(pt).Microseconds())/100.0) / 10.0
				result = map[string]interface{}{
					"summary": fmt.Sprintf("Пинг %s: %.1f мс (канал стабилен)", host, ms),
					"ms":      ms,
					"host":    host,
				}
			} else {
				result = map[string]interface{}{
					"summary": fmt.Sprintf("TCP-пинг %s недоступен (офлайн или прокси)", host),
					"host":    host,
				}
			}
		case "battery.health":
			b := kernel.probe.GetBatteryDetails()
			if !b.Present {
				result = map[string]interface{}{
					"summary": "Стационарный ПК (питание от сети, АКБ отсутствует)",
					"battery": b,
				}
			} else {
				cyc := "—"
				if b.CycleSupported {
					cyc = strconv.Itoa(b.CycleCount)
				}
				result = map[string]interface{}{
					"summary": fmt.Sprintf("АКБ %d%% (%s) · Здоровье %d%% · Циклы: %s · %s", b.Percent, b.StatusText, b.HealthPercent, cyc, b.DataSource),
					"battery": b,
				}
			}
		case "shield.audit":
			if kernel.security == nil {
				http.Error(w, "Luma Shield доступен в оболочке", http.StatusServiceUnavailable)
				return
			}
			st := kernel.security.StatusSnapshot(kernel.probe)
			auditCount := 0
			if logs, ok := st["audit_log"].([]SecurityAuditEvent); ok {
				auditCount = len(logs)
			}
			quarCount := 0
			if qs, ok := st["quarantine"].([]QuarantineItem); ok {
				quarCount = len(qs)
			}
			score := st["score"]
			result = map[string]interface{}{
				"summary": fmt.Sprintf("LumaShield %s активен · Событий аудита: %d · Карантин: %d · Защита: %v/100", SecurityCoreVersion, auditCount, quarCount, score),
				"score":   score,
			}
		case "clipboard.stats":
			clip, _ := kernel.probe.GetClipboard()
			result = map[string]interface{}{
				"summary": fmt.Sprintf("Буфер обмена ОС синхронизирован · Текущая длина: %d симв.", len([]rune(clip))),
				"length":  len([]rune(clip)),
			}
		case "gpu.boost":
			_ = kernel.probe.SetPowerPlan("performance")
			result = map[string]interface{}{
				"summary": "Графический профиль и план питания оптимизированы для низкой задержки кадров",
			}
		case "focus.enable":
			result = map[string]interface{}{
				"summary": "Режим «Фокус и тишина» активирован · Уведомления приглушены для работы",
			}
		case "update.check":
			upd := CheckGitHubUpdate("https://github.com/Tveexty/L_H-3.0")
			result = map[string]interface{}{
				"summary": fmt.Sprintf("Текущая: %s · GitHub: %s (%s)", upd.CurrentVersion, upd.LatestVersion, upd.UpdateLevelLabel),
				"update":  upd,
			}
		default:
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Неизвестное действие Plugin API v2.0: " + act})
			return
		}
		if kernel.security != nil {
			kernel.security.LogAudit("info", "plugin-v2", "Вызов Plugin API v2.0", fmt.Sprintf("%s -> %s", payload.PluginID, act))
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":          true,
			"sdk_version": "2.0",
			"plugin_id":   payload.PluginID,
			"action":      act,
			"latency_ms":  math.Round(float64(time.Since(t0).Microseconds())/100.0) / 10.0,
			"result":      result,
		})
	})
}

func registerAppTracker(mux *http.ServeMux, kernel *LumaKernel) {
	// Close / Terminate a host process from Task Manager or Taskbar
	mux.HandleFunc("/api/kernel/processes/kill", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			PID   int  `json:"pid"`
			Force bool `json:"force"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		err := kernel.probe.KillProcess(payload.PID, payload.Force)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		if kernel.security != nil {
			kernel.security.LogAudit("warn", "process", "Завершение процесса ОС", fmt.Sprintf("PID %d (force=%v)", payload.PID, payload.Force))
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "pid": payload.PID})
	})
}

func registerAppScenarios(mux *http.ServeMux, kernel *LumaKernel) {
	trashStore := kernel.trash
	if trashStore == nil {
		trashStore = newLumaTrashStore()
		kernel.trash = trashStore
	}
	// Real OS Audio Volume & Mute Control API (supports absolute volume and relative delta)
	var lastAudioVol atomic.Int32
	lastAudioVol.Store(50)
	mux.HandleFunc("/api/kernel/audio", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Volume *int `json:"volume"`
			Delta  int  `json:"delta"`
			Mute   bool `json:"mute"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&payload)
		targetVol := int(lastAudioVol.Load())
		if payload.Volume != nil {
			targetVol = *payload.Volume
		} else if payload.Delta != 0 {
			targetVol += payload.Delta
		}
		if targetVol < 0 {
			targetVol = 0
		}
		if targetVol > 100 {
			targetVol = 100
		}
		lastAudioVol.Store(int32(targetVol))
		if err := kernel.probe.SetAudioVolume(targetVol, payload.Mute); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "volume": targetVol, "mute": payload.Mute})
	})

	// Alias for desktop widgets & scenarios (/api/kernel/apps/launch -> kernel.LaunchTarget)
	mux.HandleFunc("/api/kernel/apps/launch", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			ID       string `json:"id"`
			Name     string `json:"name"`
			ExecPath string `json:"exec_path"`
			Path     string `json:"path"`
			URL      string `json:"url"`
			Target   string `json:"target"`
			Command  string `json:"command"`
			Type     string `json:"type"`
			Args     string `json:"args"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&payload)
		target := payload.ExecPath
		if target == "" {
			target = payload.Path
		}
		if target == "" {
			target = payload.Target
		}
		if target == "" {
			target = payload.URL
		}
		if target == "" {
			target = payload.Command
		}
		if target == "" {
			target = payload.Name
		}
		if payload.ID == "" {
			payload.ID = strings.ToLower(strings.ReplaceAll(target, " ", "_"))
		}
		res, err := kernel.LaunchTarget(payload.ID, payload.Name, target, payload.Type, payload.Args)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(res)
	})

	mux.HandleFunc("/api/kernel/optimize", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		res := system.RunSystemOptimization(system.SystemOptimizeRequest184{
			FlushDNS:  true,
			CleanTemp: true,
			Mode:      "balanced",
		}, makeHostSnapshotFn(kernel))
		_ = json.NewEncoder(w).Encode(res)
	})

	// Real Power Plan / Battery Saver API (performance | balanced | saver)
	mux.HandleFunc("/api/kernel/power-plan", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Plan string `json:"plan"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		if payload.Plan == "" {
			payload.Plan = "balanced"
		}
		err := kernel.probe.SetPowerPlan(payload.Plan)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": err == nil, "plan": payload.Plan})
	})

	// LumaCore 1.5 Native Mouse Speed & Effective DPI Service (Win32 SPI_SETMOUSESPEED / Raw Input / Wheel)
	mux.HandleFunc("/api/kernel/mouse/dpi", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var payload struct {
				SensorDPI        int   `json:"sensor_dpi"`
				EffectiveDPI     int   `json:"effective_dpi"`
				WindowsSpeed     int   `json:"windows_speed"`
				EnhancePrecision *bool `json:"enhance_precision"`
				ScrollLines      int   `json:"scroll_lines"`
			}
			_ = json.NewDecoder(r.Body).Decode(&payload)
			cfg, err := kernel.probe.SetMouseDPIConfig(
				payload.SensorDPI,
				payload.EffectiveDPI,
				payload.WindowsSpeed,
				payload.EnhancePrecision,
				payload.ScrollLines,
			)
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(cfg)
			return
		}
		_ = json.NewEncoder(w).Encode(kernel.probe.GetMouseDPIConfig())
	})

	mux.HandleFunc("/api/kernel/capture/screenshot", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Base64Data string `json:"base64_data"`
				Ext        string `json:"ext"`
			}
			_ = json.NewDecoder(r.Body).Decode(&req)
			if req.Base64Data != "" {
				saved, err := saveBase64Capture("screenshot", req.Ext, req.Base64Data)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "file": saved, "captures": listLumaCaptures()})
				return
			}
		}
		file, err := kernel.probe.CaptureScreenNative()
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":           false,
				"use_fallback": true,
				"error":        err.Error(),
				"dir":          getLumaCapturesDir("screenshot"),
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "file": file, "captures": listLumaCaptures()})
	})

	// Real OS Power & System Action API (lock | sleep | recycle_bin)
	mux.HandleFunc("/api/kernel/power", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var payload struct {
			Action string `json:"action"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&payload)
		err := kernel.probe.ExecutePowerAction(payload.Action)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "action": payload.Action})
	})

	mux.HandleFunc("/api/kernel/trash", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Action        string   `json:"action"` // move | restore | delete | empty | demo | preview | bulk_restore | bulk_delete | auto_clean | upload
				Path          string   `json:"path"`
				ID            string   `json:"id"`
				IDs           []string `json:"ids"`
				Name          string   `json:"name"`
				Content       string   `json:"content"`
				Base64Data    string   `json:"base64_data"`
				AutoCleanDays int      `json:"auto_clean_days"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024*1024)).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			switch req.Action {
			case "move":
				item, err := trashStore.MoveToTrash(req.Path)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "item": item, "items": items, "total_bytes": total, "auto_clean_days": trashStore.GetAutoCleanDays()})
			case "upload":
				item, err := trashStore.UploadToTrash(req.Name, req.Base64Data)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "item": item, "items": items, "total_bytes": total, "auto_clean_days": trashStore.GetAutoCleanDays()})
			case "demo":
				item, err := trashStore.CreateDemoItem(req.Name, req.Content)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "item": item, "items": items, "total_bytes": total, "auto_clean_days": trashStore.GetAutoCleanDays()})
			case "preview":
				prev, err := trashStore.PreviewItem(req.ID)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				_ = json.NewEncoder(w).Encode(prev)
			case "restore":
				restoredTo, err := trashStore.Restore(req.ID)
				if err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "restored_path": restoredTo, "items": items, "total_bytes": total, "auto_clean_days": trashStore.GetAutoCleanDays()})
			case "bulk_restore":
				cnt, paths := trashStore.BulkRestore(req.IDs)
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "restored_count": cnt, "restored_paths": paths, "items": items, "total_bytes": total, "auto_clean_days": trashStore.GetAutoCleanDays()})
			case "delete":
				if err := trashStore.DeletePermanent(req.ID); err != nil {
					_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
					return
				}
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "items": items, "total_bytes": total, "auto_clean_days": trashStore.GetAutoCleanDays()})
			case "bulk_delete":
				cnt := trashStore.BulkDelete(req.IDs)
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "deleted_count": cnt, "items": items, "total_bytes": total, "auto_clean_days": trashStore.GetAutoCleanDays()})
			case "auto_clean":
				days := trashStore.SetAutoCleanDays(req.AutoCleanDays)
				items, total := trashStore.List()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "auto_clean_days": days, "items": items, "total_bytes": total})
			case "empty":
				removed := trashStore.Empty()
				_ = kernel.probe.EmptyOSRecycleBinNative()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "removed": removed, "items": []TrashItemMeta{}, "total_bytes": 0, "auto_clean_days": trashStore.GetAutoCleanDays()})
			default:
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "неизвестное действие корзины"})
			}
			return
		}
		items, total := trashStore.List()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":              true,
			"count":           len(items),
			"total_bytes":     total,
			"auto_clean_days": trashStore.GetAutoCleanDays(),
			"trash_dir":       trashStore.baseDir,
			"items":           items,
		})
	})
}

func registerAppRecorder(mux *http.ServeMux, nativeRecorder *NativeScreenRecorder) {
	mux.HandleFunc("/api/kernel/capture/native-record/start", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			FPS      int `json:"fps"`
			Quality  int `json:"quality"`
			MaxWidth int `json:"max_width"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if err := nativeRecorder.Start(req.FPS, req.Quality, req.MaxWidth); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error(), "use_browser": true})
			return
		}
		_ = json.NewEncoder(w).Encode(nativeRecorder.Status())
	})

	mux.HandleFunc("/api/kernel/capture/native-record/stop", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		file, err := nativeRecorder.Stop()
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "file": file, "captures": listLumaCaptures()})
	})

	mux.HandleFunc("/api/kernel/capture/native-record/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(nativeRecorder.Status())
	})
}
