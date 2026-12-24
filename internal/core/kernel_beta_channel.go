package core

import (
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

// ==================== LUMA OS 2.0.5: BETA TEST CLIENT CHANNEL (H26.12.x) ====================
// Dual-channel release engine:
//   - Stable Channel: weekly releases (2.x.x -> e.g. 2.0.5)
//   - Beta Test Client Channel: calendar-versioned test builds HYY.MM.N (e.g. H26.12.1 = 2026, Dec, #1)
// Allows switching between Stable 2.x.x and Beta H26.12.x in 1 click inside Settings -> Updates.

const DefaultBetaManifestURL = "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/beta_manifest.json"

type BetaBuildEntry struct {
	Version string `json:"version"` // e.g. "H26.12.1"
	Tag     string `json:"tag"`     // e.g. "vH26.12.1"
	Date    string `json:"date"`
	ProURL  string `json:"pro_url"`
	BaseURL string `json:"base_url"`
	Summary string `json:"summary"`
}

type BetaManifestFile struct {
	SchemaVersion int              `json:"schema_version"`
	Channel       string           `json:"channel"`
	LatestVersion string           `json:"latest_version"`
	Tag           string           `json:"tag"`
	BaseOSVersion string           `json:"base_os_version"`
	Title         string           `json:"title"`
	PublishedAt   string           `json:"published_at"`
	ProURL        string           `json:"pro_url"`
	BaseURL       string           `json:"base_url"`
	NotesURL      string           `json:"notes_url"`
	Changelog     []string         `json:"changelog"`
	Builds        []BetaBuildEntry `json:"builds"`
}

var (
	updateChannelMu   sync.RWMutex
	updateChannelPref string // "stable" | "beta"
)

func updateChannelFilePath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o755)
	return filepath.Join(dir, "update_channel.json")
}

func getUpdateChannel() string {
	updateChannelMu.RLock()
	if updateChannelPref != "" {
		ch := updateChannelPref
		updateChannelMu.RUnlock()
		return ch
	}
	updateChannelMu.RUnlock()

	updateChannelMu.Lock()
	defer updateChannelMu.Unlock()
	if updateChannelPref != "" {
		return updateChannelPref
	}
	if raw, err := os.ReadFile(updateChannelFilePath()); err == nil {
		var saved struct {
			Channel string `json:"channel"`
		}
		if json.Unmarshal(raw, &saved) == nil {
			if saved.Channel == "beta" || saved.Channel == "stable" {
				updateChannelPref = saved.Channel
				return updateChannelPref
			}
		}
	}
	if isBetaChannel() {
		updateChannelPref = "beta"
	} else {
		updateChannelPref = "stable"
	}
	return updateChannelPref
}

func setUpdateChannel(ch string) string {
	ch = strings.ToLower(strings.TrimSpace(ch))
	if ch != "beta" {
		ch = "stable"
	}
	updateChannelMu.Lock()
	updateChannelPref = ch
	updateChannelMu.Unlock()
	if raw, err := json.MarshalIndent(map[string]string{
		"channel":    ch,
		"updated_at": time.Now().Format(time.RFC3339),
	}, "", "  "); err == nil {
		_ = os.WriteFile(updateChannelFilePath(), raw, 0o644)
	}
	return ch
}

var reBetaVersion = regexp.MustCompile(`^(\d{2})\.(\d{1,2})\.(\d+)$`)

// parseBetaVersion extracts (year, month, build) from strings like "H26.12.1", "vH26.12.1", "26.12.2".
func parseBetaVersion(v string) (int, int, int, bool) {
	clean := strings.TrimSpace(strings.ToUpper(v))
	clean = strings.TrimPrefix(clean, "V")
	clean = strings.TrimPrefix(clean, "H")
	m := reBetaVersion.FindStringSubmatch(clean)
	if len(m) != 4 {
		return 0, 0, 0, false
	}
	yy, _ := strconv.Atoi(m[1])
	mm, _ := strconv.Atoi(m[2])
	nn, _ := strconv.Atoi(m[3])
	return yy, mm, nn, true
}

func compareBetaVersion(a, b string) int {
	aY, aM, aN, okA := parseBetaVersion(a)
	bY, bM, bN, okB := parseBetaVersion(b)
	if !okA && !okB {
		return compareSemver(a, b)
	}
	if okA && !okB {
		// Moving from stable (2.x.x) to beta (H26.12.x) counts as an available beta switch
		return 1
	}
	if !okA && okB {
		return -1
	}
	if aY != bY {
		if aY > bY {
			return 1
		}
		return -1
	}
	if aM != bM {
		if aM > bM {
			return 1
		}
		return -1
	}
	if aN != bN {
		if aN > bN {
			return 1
		}
		return -1
	}
	return 0
}

func defaultEmbeddedBetaManifest(owner, repo string) *BetaManifestFile {
	baseRaw := fmt.Sprintf("https://github.com/%s/%s/raw/main", owner, repo)
	rawGit := fmt.Sprintf("https://raw.githubusercontent.com/%s/%s/main", owner, repo)
	return &BetaManifestFile{
		SchemaVersion: 1,
		Channel:       "beta",
		LatestVersion: "H26.12.13",
		Tag:           "vH26.12.13",
		BaseOSVersion: KernelVersion,
		Title:         "Luma OS Beta H26.12.13 · Creative Studio",
		PublishedAt:   "2026-12-24T07:20:58Z",
		ProURL:        baseRaw + "/beta/LumaOS_H26.12.13_Pro.exe",
		BaseURL:       baseRaw + "/beta/LumaOS_H26.12.13_Base.exe",
		NotesURL:      rawGit + "/docs/patch_notes/PATCH_NOTES_H26.12.13.md",
		Changelog: []string{
			"В Cut Studio (Alt + Shift + C) появился покадровый экспорт FFmpeg с микшированием звука, разрешением до 4K и частотой до 120 FPS.",
			"Для отделения человека от фона встроена MediaPipe. Для субтитров, перевода и генерации можно подключить Whisper, Ollama и ComfyUI.",
			"Broadcast Studio (Alt + Shift + B) записывает и передаёт сцену «Программа» с микрофоном и звуком экрана. Состояние эфира зависит от вывода FFmpeg.",
			"Команды звонка Dynamic Island передаются сопряжённому телефону. Исправлены очередь уведомлений, диктовка и настройки часов.",
			"В обеих студиях появилась зимняя сцена. Часть интерфейса и журнал версий загружаются при открытии.",
		},
		Builds: []BetaBuildEntry{
			{
				Version: "H26.12.13",
				Tag:     "vH26.12.13",
				Date:    "2026-12-24",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.13_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.13_Base.exe",
				Summary: "Creative Studio · экспорт FFmpeg, запись и трансляция сцен, зимнее оформление и исправления оболочки",
			},
			{
				Version: "H26.12.12",
				Tag:     "vH26.12.12",
				Date:    "2026-12-23",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.12_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.12_Base.exe",
				Summary: "Widget Studio · виджеты по описанию и блокировка Windows при бездействии",
			},
			{
				Version: "H26.12.11",
				Tag:     "vH26.12.11",
				Date:    "2026-12-23",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.11_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.11_Base.exe",
				Summary: "Уведомления Android в Luma OS · выбор приложений, быстрые ответы и проверка доступа Windows",
			},
			{
				Version: "H26.12.10",
				Tag:     "vH26.12.10",
				Date:    "2026-12-23",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.10_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.10_Base.exe",
				Summary: "Для Luma OS 2.2 · панель задач, восстановление окон, заметки и календарь, Luma Browser 2.2.1-beta",
			},
			{
				Version: "H26.12.9",
				Tag:     "vH26.12.9",
				Date:    "2026-12-22",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.9_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.9_Base.exe",
				Summary: "Тест функций 2.2 · локальный AI, Face ID v3, обмен файлами и экранами, управление, звонки и ответы на SMS",
			},
			{
				Version: "H26.12.8",
				Tag:     "vH26.12.8",
				Date:    "2026-12-15",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.8_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.8_Base.exe",
				Summary: "Полное восстановление оболочки поверх Windows (нативный WebView2 + AlwaysOnTop + Shell_TrayWnd + WH_KEYBOARD_LL + Per-Monitor DPI v2) и 100% рабочий CircleX Search с нативной панелью Google Lens WebView2",
			},
			{
				Version: "H26.12.7",
				Tag:     "vH26.12.7",
				Date:    "2026-12-15",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.7_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.7_Base.exe",
				Summary: "CircleX Search 1:1 (Google Lens + встроенный браузер + Multi-QR + Instant Search Bar), область скрытых значков в системном трее (^), глобальные хоткеи Rust Win32 и полное исправление багов",
			},
			{
				Version: "H26.12.6",
				Tag:     "vH26.12.6",
				Date:    "2026-12-15",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.6_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.6_Base.exe",
				Summary: "Вечное сохранение всех настроек, новый визуальный дизайн плеера Dynamic Island 2.0 и исправленные патч-ноуты / «О системе»",
			},
			{
				Version: "H26.12.5",
				Tag:     "vH26.12.5",
				Date:    "2026-12-14",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.5_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.5_Base.exe",
				Summary: "Чистый интерфейс без ореолов, полный Bluetooth-менеджер в Панели управления, отключаемое окно BT, чистые настройки Dynamic Island и Монитор батарей 2.4GHz/BT",
			},
			{
				Version: "H26.12.4",
				Tag:     "vH26.12.4",
				Date:    "2026-12-14",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.4_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.4_Base.exe",
				Summary: "Гибридное Rust-ядро LumaCore-RS 4.0, полное исправление 6 разделов аудита безопасности/утечек/багов и Dynamic Island 2.0 (Баннер трека, Караоке по словам, Живая волна, Поверх всех окон Windows)",
			},
			{
				Version: "H26.12.3",
				Tag:     "vH26.12.3",
				Date:    "2026-12-08",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.3_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.3_Base.exe",
				Summary: "Фикс видимости Dynamic Island 2.0, настройка строки состояния (Всегда видна / При наведении / Всегда скрыта) и надёжное определение музыки GSMTC (включая трей)",
			},
			{
				Version: "H26.12.2",
				Tag:     "vH26.12.2",
				Date:    "2026-12-08",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.2_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.2_Base.exe",
				Summary: "Новый Dynamic Island 2.0 (Arusaky v1.7.4): Zero-Flicker Overlay, Liquid Glass, Spring Physics, Dual Bubble, GSMTC + lrclib.net, Таймер/Будильник, Inline Reply и жесты",
			},
			{
				Version: "H26.12.1",
				Tag:     "vH26.12.1",
				Date:    "2026-12-08",
				ProURL:  baseRaw + "/beta/LumaOS_H26.12.1_Pro.exe",
				BaseURL: baseRaw + "/beta/LumaOS_H26.12.1_Base.exe",
				Summary: "Стартовая сборка Бета-тест клиента (H26.12.1) на базе Luma OS 2.0.5",
			},
		},
	}
}

func fetchBetaManifest(repoURL string) (*BetaManifestFile, string) {
	owner, repo := extractRepoOwnerName(repoURL)
	mfURL := fmt.Sprintf("https://raw.githubusercontent.com/%s/%s/main/beta_manifest.json", owner, repo)
	client := &http.Client{Timeout: 8 * time.Second}
	if req, err := http.NewRequest("GET", mfURL, nil); err == nil {
		req.Header.Set("User-Agent", "LumaOS-BetaClient/"+getActiveOSVersion())
		req.Header.Set("Cache-Control", "no-cache")
		if resp, err := client.Do(req); err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				if raw, rerr := io.ReadAll(io.LimitReader(resp.Body, 2*1024*1024)); rerr == nil {
					var mf BetaManifestFile
					if json.Unmarshal(raw, &mf) == nil && mf.LatestVersion != "" {
						return &mf, "github"
					}
				}
			}
		}
	}
	// Local fallback if running inside repository directory
	if raw, err := os.ReadFile("beta_manifest.json"); err == nil {
		var mf BetaManifestFile
		if json.Unmarshal(raw, &mf) == nil && mf.LatestVersion != "" {
			return &mf, "local"
		}
	}
	return defaultEmbeddedBetaManifest(owner, repo), "embedded"
}

func CheckBetaChannelUpdate(repoURL string) map[string]interface{} {
	owner, repo := extractRepoOwnerName(repoURL)
	mf, src := fetchBetaManifest(repoURL)
	dlURL := mf.ProURL
	if !isProEdition() && mf.BaseURL != "" {
		dlURL = mf.BaseURL
	}
	notesBody := ""
	if mf.NotesURL != "" {
		client := &http.Client{Timeout: 5 * time.Second}
		if resp, err := client.Get(mf.NotesURL); err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				if data, rerr := io.ReadAll(io.LimitReader(resp.Body, 48*1024)); rerr == nil {
					notesBody = string(data)
				}
			}
		}
	}
	if notesBody == "" {
		notesBody = strings.Join(mf.Changelog, "\n• ")
	}
	curVer := getActiveOSVersion()
	hasUpdate := !isBetaChannel() || compareBetaVersion(mf.LatestVersion, curVer) > 0
	buildDate := ""
	summary := mf.Title
	if len(mf.Builds) > 0 {
		if mf.Builds[0].Date != "" {
			buildDate = mf.Builds[0].Date
		}
		if mf.Builds[0].Summary != "" {
			summary = mf.Builds[0].Summary
		}
	}
	if buildDate == "" && len(mf.PublishedAt) >= 10 {
		buildDate = mf.PublishedAt[:10]
	}
	return map[string]interface{}{
		"ok":                   true,
		"channel":              "beta",
		"running_channel":      KernelChannel,
		"is_running_beta":      isBetaChannel(),
		"is_beta_client":       isBetaChannel(),
		"source":               src,
		"current_version":      curVer,
		"current_name":         getEditionDisplayName(),
		"latest_version":       mf.LatestVersion,
		"latest_beta_version":  mf.LatestVersion,
		"latest_tag":           mf.Tag,
		"base_os_version":      mf.BaseOSVersion,
		"build_date":           buildDate,
		"summary":              summary,
		"release_title":        mf.Title,
		"release_notes":        notesBody,
		"release_url":          fmt.Sprintf("https://github.com/%s/%s/releases/tag/%s", owner, repo, mf.Tag),
		"download_url":         dlURL,
		"pro_url":              mf.ProURL,
		"base_url":             mf.BaseURL,
		"published_at":         mf.PublishedAt,
		"checked_at":           time.Now().Format("15:04:05"),
		"has_update":           hasUpdate,
		"update_level":         "beta",
		"update_level_label":   "Бета-клиент " + mf.LatestVersion,
		"highlights":           mf.Changelog,
		"changelog_highlights": mf.Changelog,
		"builds":               mf.Builds,
		"stable_return_url": fmt.Sprintf("https://github.com/%s/%s/raw/main/LumaOS_%s_%s.exe", owner, repo, KernelVersion, func() string {
			if isProEdition() {
				return "Pro"
			}
			return "Base"
		}()),
		"stable_version": KernelVersion,
	}
}

func RegisterBetaChannelRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/update/channel", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Channel string `json:"channel"`
			}
			_ = json.NewDecoder(io.LimitReader(r.Body, 8*1024)).Decode(&req)
			setUpdateChannel(req.Channel)
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                true,
			"channel":           getUpdateChannel(),
			"running_channel":   KernelChannel,
			"is_running_beta":   isBetaChannel(),
			"current_version":   getActiveOSVersion(),
			"stable_version":    KernelVersion,
			"beta_version":      KernelBetaVersion,
			"beta_manifest_url": DefaultBetaManifestURL,
		})
	})

	mux.HandleFunc("/api/kernel/update/beta-check", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		repo := r.URL.Query().Get("repo")
		if repo == "" {
			repo = "https://github.com/Tveexty/L_H-3.0"
		}
		_ = json.NewEncoder(w).Encode(CheckBetaChannelUpdate(repo))
	})
}
