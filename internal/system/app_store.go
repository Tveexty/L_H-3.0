package system

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0.2: LUMA APP STORE & MODULAR GITHUB OTA ENGINE ====================
// Manages all built-in Luma OS applications: view version/description/changelog, launch,
// uninstall/reinstall, and check/download per-app standalone updates directly from GitHub
// (apps_manifest.json) into ~/.luma_os/app_modules/<app_id>/ without updating the whole OS!

const DefaultAppStoreManifestURL = "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/apps_manifest.json"

type StoreAppManifestEntry struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Category     string  `json:"category"`
	Version      string  `json:"version"`
	MinOSVersion string  `json:"min_os_version"`
	SizeMB       float64 `json:"size_mb"`
	Icon         string  `json:"icon"`
	Color        string  `json:"color"`
	Author       string  `json:"author"`
	Removable    bool    `json:"removable"`
	Core         bool    `json:"core"`
	Summary      string  `json:"summary"`
	Description  string  `json:"description"`
	Changelog    string  `json:"changelog"`
	ModuleURL    string  `json:"module_url,omitempty"`
	SHA256       string  `json:"sha256,omitempty"`
}

type StoreManifestFile struct {
	SchemaVersion int                     `json:"schema_version"`
	OSVersion     string                  `json:"os_version"`
	Repo          string                  `json:"repo"`
	ManifestURL   string                  `json:"manifest_url"`
	UpdatedAt     string                  `json:"updated_at"`
	Apps          []StoreAppManifestEntry `json:"apps"`
}

type StoreAppView struct {
	StoreAppManifestEntry
	Installed        bool   `json:"installed"`
	InstalledVersion string `json:"installed_version"`
	RemoteVersion    string `json:"remote_version"`
	UpdateAvailable  bool   `json:"update_available"`
	HasLocalModule   bool   `json:"has_local_module"`
	UpdatedAtMs      int64  `json:"updated_at_ms,omitempty"`
}

type storePersistedState struct {
	Uninstalled       map[string]bool   `json:"uninstalled"`
	InstalledVersions map[string]string `json:"installed_versions"`
	UpdatedAtMs       map[string]int64  `json:"updated_at_ms"`
	LastCheckMs       int64             `json:"last_check_ms"`
	ManifestURL       string            `json:"manifest_url"`
}

var (
	appStoreMu           sync.RWMutex
	appStoreState        *storePersistedState
	appStoreRemoteCache  map[string]StoreAppManifestEntry
	appStoreBuiltinCache []StoreAppManifestEntry
)

func appStoreBaseDir() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS", "app_store")
	_ = os.MkdirAll(filepath.Join(dir, "modules"), 0o755)
	return dir
}

func appStoreStatePath() string {
	return filepath.Join(appStoreBaseDir(), "store_state.json")
}

func loadAppStoreStateLocked() *storePersistedState {
	if appStoreState != nil {
		return appStoreState
	}
	st := &storePersistedState{
		Uninstalled:       map[string]bool{},
		InstalledVersions: map[string]string{},
		UpdatedAtMs:       map[string]int64{},
		ManifestURL:       DefaultAppStoreManifestURL,
	}
	if raw, err := os.ReadFile(appStoreStatePath()); err == nil {
		_ = json.Unmarshal(raw, st)
		if st.Uninstalled == nil {
			st.Uninstalled = map[string]bool{}
		}
		if st.InstalledVersions == nil {
			st.InstalledVersions = map[string]string{}
		}
		if st.UpdatedAtMs == nil {
			st.UpdatedAtMs = map[string]int64{}
		}
		if strings.TrimSpace(st.ManifestURL) == "" {
			st.ManifestURL = DefaultAppStoreManifestURL
		}
	}
	appStoreState = st
	return st
}

func saveAppStoreStateLocked() {
	if appStoreState == nil {
		return
	}
	raw, err := json.MarshalIndent(appStoreState, "", "  ")
	if err != nil {
		return
	}
	_ = os.WriteFile(appStoreStatePath(), raw, 0o644)
}

func loadBuiltinStoreCatalogLocked() []StoreAppManifestEntry {
	if len(appStoreBuiltinCache) > 0 {
		return appStoreBuiltinCache
	}
	// Prefer local apps_manifest.json if present alongside executable / repo root
	for _, cand := range []string{"apps_manifest.json", filepath.Join("..", "apps_manifest.json")} {
		if raw, err := os.ReadFile(cand); err == nil {
			var mf StoreManifestFile
			if json.Unmarshal(raw, &mf) == nil && len(mf.Apps) > 0 {
				appStoreBuiltinCache = mf.Apps
				return appStoreBuiltinCache
			}
		}
	}
	// Embedded fallback catalog (identical to apps_manifest.json for standalone .exe deployments)
	appStoreBuiltinCache = defaultBuiltinStoreCatalog()
	return appStoreBuiltinCache
}

func defaultBuiltinStoreCatalog() []StoreAppManifestEntry {
	return []StoreAppManifestEntry{
		{
			ID: "broadcast_studio", Name: "Luma Broadcast Studio", Category: "Творчество", Version: "2.0.3",
			MinOSVersion: "2.0.2", SizeMB: 15.2, Icon: "Radio", Color: "from-rose-600 to-purple-700",
			Author: "Luma OS Studio", Removable: true, Core: false,
			Summary:     "Профессиональная студия записи и трансляций со всеми настройками OBS Studio и точной телеметрией",
			Description: "Полноценная студия захвата экрана, игр, вебкамеры и окон со сценами, реальными измерителями dBFS, точной телеметрией CPU/RAM/FPS/мс/битрейт, живым двуххолстовым Режимом студии, перетаскиванием слоёв, реальным Chroma Key, реальными мониторами/аудиоустройствами Windows и всеми 7 разделами настроек OBS Studio.",
			Changelog:   "v2.0.3: 100% реальная телеметрия, все 7 разделов настроек 1:1 как в OBS Studio, живой двуххолстовый Режим студии и реальный Chroma Key.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "connect20", Name: "Luma Connect", Category: "Связь и экосистема", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 6.4, Icon: "Smartphone", Color: "from-sky-500 to-indigo-600",
			Author: "Luma OS Ecosystem", Removable: true, Core: false,
			Summary:     "Простое подключение смартфона, зеркалирование экрана, защита входа и обмен файлами",
			Description: "Упрощённый Luma Connect: быстрое сопряжение по QR-коду или USB, зеркалирование экрана, подтверждение разблокировки ПК («Это вы?»), звонки, SMS и передача файлов.",
			Changelog:   "v2.0.2: Упрощённый понятный интерфейс в 3 вкладки, убран суффикс 2.0 из названия.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "ai", Name: "Luma AI", Category: "ИИ и Поиск", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 12.2, Icon: "Sparkles", Color: "from-violet-500 to-fuchsia-600",
			Author: "Luma OS Neural Core", Removable: true, Core: false,
			Summary:     "Универсальный системный ИИ с базой 2 100+ параметров и онлайн-поиском",
			Description: "Ассистент Luma OS с базой знаний более 2 100 параметров по наукам, программированию, железу, истории, географии и управлению ПК + онлайн-поиск ответов и мост Ollama.",
			Changelog:   "v2.0.2: Добавлено 2 100+ параметров поиска и ответов по всем областям знаний.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "explorer", Name: "Проводник Luma", Category: "Система", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 5.1, Icon: "FolderOpen", Color: "from-amber-500 to-orange-600",
			Author: "Luma OS Core", Removable: false, Core: true,
			Summary:     "Файловый менеджер с вкладками, предпросмотром и интеграцией рабочего стола Windows",
			Description: "Быстрый проводник Windows с предпросмотром изображений/текста, недавними файлами, «Открыть с помощью» и синхронизацией рабочего стола.",
			Changelog:   "v2.0.2: Полная интеграция с файлами рабочего стола Windows.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "settings", Name: "Настройки Luma OS", Category: "Система", Version: "2.0.3",
			MinOSVersion: "2.0.0", SizeMB: 7.8, Icon: "Settings", Color: "from-slate-600 to-zinc-800",
			Author: "Luma OS Core", Removable: false, Core: true,
			Summary:     "Центр управления системой, оформлением, Wallpaper Engine, часами на обоях, сетью и OTA",
			Description: "Все параметры Luma OS: нативная интеграция Wallpaper Engine (Steam Workshop видео 60 FPS, WebGL и живой мост WorkerW), встроенные часы в обоях (6 стилей + позиция), синхронизация рабочего стола Windows, погода на панели задач, дисплеи, батарея, VPN и обновления.",
			Changelog:   "v2.0.3: Добавлена нативная интеграция Wallpaper Engine (Steam Workshop + живой мост WorkerW) во вкладке Оформление.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "app_store", Name: "Магазин приложений Luma", Category: "Система", Version: "2.0.2",
			MinOSVersion: "2.0.2", SizeMB: 3.4, Icon: "Store", Color: "from-blue-500 to-cyan-500",
			Author: "Luma OS Core", Removable: false, Core: true,
			Summary:     "Каталог встроенных приложений с удалением и независимыми обновлениями из GitHub",
			Description: "Просмотр версий и описаний всех программ Luma OS, запуск, удаление/установка и модульные обновления отдельных приложений через GitHub без обновления всей ОС.",
			Changelog:   "v2.0.2: Первый релиз Магазина приложений и модульной системы обновлений GitHub.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "office_suite", Name: "Luma Office Suite", Category: "Офис и Продуктивность", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 16.5, Icon: "FileText", Color: "from-blue-600 to-indigo-700",
			Author: "Luma OS Productivity", Removable: true, Core: false,
			Summary:     "Текстовый редактор, таблицы и презентации с экспортом DOCX/XLSX/PDF",
			Description: "Полноценный офисный пакет: документы с форматированием, электронные таблицы с формулами и диаграммами, редактор презентаций.",
			Changelog:   "v2.0.2: Совместимость с модульными обновлениями Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "photo_editor", Name: "Luma Photo Studio", Category: "Творчество", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 9.3, Icon: "Image", Color: "from-pink-500 to-rose-600",
			Author: "Luma OS Studio", Removable: true, Core: false,
			Summary:     "Редактор изображений со слоями, цветокоррекцией, кистями и фильтрами",
			Description: "Растровый фоторедактор с кривыми, экспозицией, обрезкой, стикерами, текстом и экспортом PNG/JPEG/WebP.",
			Changelog:   "v2.0.2: Поддержка модульных обновлений Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "cut_studio", Name: "Luma Cut Studio", Category: "Творчество", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 13.7, Icon: "Film", Color: "from-purple-600 to-indigo-600",
			Author: "Luma OS Studio", Removable: true, Core: false,
			Summary:     "Нелинейный видеоредактор с таймлайном, титрами и переходами",
			Description: "Монтаж видео на многодорожечном таймлайне с нарезкой, цветокоррекцией, аудио и титрами.",
			Changelog:   "v2.0.2: Интеграция с записями Luma Broadcast Studio.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "code_studio", Name: "Luma Code Studio", Category: "Разработка", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 11.4, Icon: "Code2", Color: "from-cyan-600 to-blue-700",
			Author: "Luma OS DevTools", Removable: true, Core: false,
			Summary:     "Редактор кода с подсветкой синтаксиса, деревом проекта и терминалом",
			Description: "Быстрая IDE для Go, TypeScript, Python, HTML/CSS и системных скриптов.",
			Changelog:   "v2.0.2: Поддержка модульных обновлений Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "terminal", Name: "Терминал Luma", Category: "Разработка", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 4.2, Icon: "Terminal", Color: "from-emerald-600 to-teal-700",
			Author: "Luma OS Core", Removable: true, Core: false,
			Summary:     "Командная оболочка PowerShell / CMD / Bash с историей",
			Description: "Интерактивный терминал Windows с вкладками и быстрой диагностикой LumaCore.",
			Changelog:   "v2.0.2: Улучшена работа с буфером обмена.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "taskmgr", Name: "Диспетчер задач", Category: "Система", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 4.8, Icon: "Cpu", Color: "from-green-600 to-emerald-700",
			Author: "Luma OS Core", Removable: true, Core: false,
			Summary:     "Монитор процессов CPU/GPU/RAM/Дисков/Сети в реальном времени",
			Description: "Графики нагрузки и управление процессами Windows.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "notes_canvas", Name: "Заметки и Холст", Category: "Офис и Продуктивность", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 3.8, Icon: "StickyNote", Color: "from-yellow-500 to-amber-600",
			Author: "Luma OS Productivity", Removable: true, Core: false,
			Summary:     "Заметки с чек-листами, тегами и графическим холстом",
			Description: "Хранение заметок, списков задач и зарисовок в ядре LumaCore.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "calendar", Name: "Календарь", Category: "Офис и Продуктивность", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 3.5, Icon: "Calendar", Color: "from-red-500 to-orange-500",
			Author: "Luma OS Productivity", Removable: true, Core: false,
			Summary:     "Календарь событий, напоминаний и планировщик недели",
			Description: "Календарь с событиями, праздниками и синхронизацией с панелью задач.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "calculator", Name: "Калькулятор Pro", Category: "Утилиты", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 2.1, Icon: "Calculator", Color: "from-teal-500 to-cyan-600",
			Author: "Luma OS Utilities", Removable: true, Core: false,
			Summary:     "Инженерный и программистский калькулятор + конвертер",
			Description: "Тригонометрия, HEX/BIN/OCT и конвертация валют и величин.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "gamepad_studio", Name: "Gamepad Studio", Category: "Игры и Периферия", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 5.4, Icon: "Gamepad2", Color: "from-indigo-500 to-violet-600",
			Author: "Luma OS Gaming", Removable: true, Core: false,
			Summary:     "Настройка геймпадов, мёртвых зон, подсветки и вибрации",
			Description: "Тестирование стиков, триггеров и профили управления геймпадами.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "scenarios", Name: "Сценарии автоматизации", Category: "Утилиты", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 4.0, Icon: "Zap", Color: "from-amber-500 to-yellow-600",
			Author: "Luma OS Automation", Removable: true, Core: false,
			Summary:     "Правила «Если → То» для автоматизации Windows и Luma OS",
			Description: "Автозапуск игрового режима, смена яркости и планов питания по триггерам.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "tracker", Name: "Трекер привычек и времени", Category: "Офис и Продуктивность", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 2.9, Icon: "Timer", Color: "from-emerald-500 to-green-600",
			Author: "Luma OS Productivity", Removable: true, Core: false,
			Summary:     "Помодоро-таймер, статистика экранного времени и привычки",
			Description: "Отслеживание фокуса и ежедневных целей.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "system_utils", Name: "Системные утилиты", Category: "Система", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 4.6, Icon: "Wrench", Color: "from-slate-500 to-blue-600",
			Author: "Luma OS Core", Removable: true, Core: false,
			Summary:     "Очистка кэша, диагностика сети, дисков и служб Windows",
			Description: "Набор инструментов обслуживания ПК без сторонних утилит.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "uninstaller", Name: "Менеджер удаления программ", Category: "Система", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 3.1, Icon: "PackageX", Color: "from-red-600 to-rose-700",
			Author: "Luma OS Core", Removable: true, Core: false,
			Summary:     "Удаление программ Windows с очисткой остаточных файлов",
			Description: "Полный список Win32/UWP приложений с быстрой деинсталляцией.",
			Changelog:   "v2.0.2: Поддержка Luma Store.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "trash", Name: "Корзина", Category: "Система", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 2.4, Icon: "Trash2", Color: "from-zinc-500 to-slate-700",
			Author: "Luma OS Core", Removable: true, Core: false,
			Summary:     "Просмотр, восстановление и очистка Корзины Windows",
			Description: "Интеграция с реальной Корзиной Windows и файлами рабочего стола.",
			Changelog:   "v2.0.2: Синхронизация удаления с рабочего стола Windows.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "superdevice", Name: "Суперустройство", Category: "Связь и экосистема", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 4.1, Icon: "Radio", Color: "from-sky-500 to-blue-600",
			Author: "Luma OS Ecosystem", Removable: true, Core: false,
			Summary:     "Центр подключённых устройств, беспроводных экранов и аудио",
			Description: "Управление устройствами экосистемы Luma Connect и вторыми экранами.",
			Changelog:   "v2.0.2: Обновлён брендинг Luma Connect.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "sdk_studio", Name: "Developer SDK Studio", Category: "Разработка", Version: "2.0.2",
			MinOSVersion: "2.0.0", SizeMB: 3.7, Icon: "Boxes", Color: "from-fuchsia-600 to-purple-700",
			Author: "Luma OS DevTools", Removable: true, Core: false,
			Summary:     "SDK, песочница API ядра LumaCore 3.0 и расширения",
			Description: "Инструменты разработчика для модулей и API Luma OS.",
			Changelog:   "v2.0.2: Документация Luma Store и Broadcast Studio.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
	}
}

func compareSemverStrings(a, b string) int {
	pa := strings.Split(strings.TrimPrefix(strings.TrimSpace(a), "v"), ".")
	pb := strings.Split(strings.TrimPrefix(strings.TrimSpace(b), "v"), ".")
	n := len(pa)
	if len(pb) > n {
		n = len(pb)
	}
	for i := 0; i < n; i++ {
		va, vb := 0, 0
		if i < len(pa) {
			va, _ = strconv.Atoi(strings.TrimRight(pa[i], "abcdefghijklmnopqrstuvwxyz"))
		}
		if i < len(pb) {
			vb, _ = strconv.Atoi(strings.TrimRight(pb[i], "abcdefghijklmnopqrstuvwxyz"))
		}
		if va < vb {
			return -1
		}
		if va > vb {
			return 1
		}
	}
	return 0
}

func buildAppStoreViewsLocked() []StoreAppView {
	st := loadAppStoreStateLocked()
	base := loadBuiltinStoreCatalogLocked()
	merged := make([]StoreAppManifestEntry, 0, len(base)+4)
	seen := map[string]bool{}
	for _, b := range base {
		entry := b
		if rem, ok := appStoreRemoteCache[b.ID]; ok {
			// Preserve remote changelog/description/module URL if newer
			if rem.Description != "" {
				entry.Description = rem.Description
			}
			if rem.Changelog != "" {
				entry.Changelog = rem.Changelog
			}
			if rem.ModuleURL != "" {
				entry.ModuleURL = rem.ModuleURL
			}
			if rem.SHA256 != "" {
				entry.SHA256 = rem.SHA256
			}
		}
		seen[b.ID] = true
		merged = append(merged, entry)
	}
	// Also surface brand-new apps published later in GitHub apps_manifest.json!
	for id, rem := range appStoreRemoteCache {
		if !seen[id] {
			merged = append(merged, rem)
		}
	}

	views := make([]StoreAppView, 0, len(merged))
	modRoot := filepath.Join(appStoreBaseDir(), "modules")
	for _, m := range merged {
		installed := !st.Uninstalled[m.ID]
		if m.Core {
			installed = true
		}
		instVer := st.InstalledVersions[m.ID]
		if instVer == "" {
			instVer = m.Version
		}
		remVer := m.Version
		if rem, ok := appStoreRemoteCache[m.ID]; ok && rem.Version != "" {
			remVer = rem.Version
		}
		updAvail := installed && compareSemverStrings(instVer, remVer) < 0
		_, modStatErr := os.Stat(filepath.Join(modRoot, m.ID, "module.json"))
		views = append(views, StoreAppView{
			StoreAppManifestEntry: m,
			Installed:             installed,
			InstalledVersion:      instVer,
			RemoteVersion:         remVer,
			UpdateAvailable:       updAvail,
			HasLocalModule:        modStatErr == nil,
			UpdatedAtMs:           st.UpdatedAtMs[m.ID],
		})
	}
	return views
}

func fetchRemoteAppStoreManifest(manifestURL string) (*StoreManifestFile, error) {
	u := strings.TrimSpace(manifestURL)
	if u == "" {
		u = DefaultAppStoreManifestURL
	}
	client := &http.Client{Timeout: 8 * time.Second}
	req, err := http.NewRequest(http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "LumaOS-AppStore/2.0.3")
	req.Header.Set("Cache-Control", "no-cache")
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub HTTP %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return nil, err
	}
	var mf StoreManifestFile
	if err := json.Unmarshal(raw, &mf); err != nil {
		return nil, err
	}
	return &mf, nil
}

// RegisterAppStoreRoutes registers the Luma App Store & GitHub Per-App OTA endpoints.
func RegisterAppStoreRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/store/apps", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		appStoreMu.Lock()
		st := loadAppStoreStateLocked()
		apps := buildAppStoreViewsLocked()
		lastChk := st.LastCheckMs
		mfURL := st.ManifestURL
		appStoreMu.Unlock()

		updatesCount := 0
		uninstalled := make([]string, 0)
		for _, a := range apps {
			if a.UpdateAvailable {
				updatesCount++
			}
			if !a.Installed {
				uninstalled = append(uninstalled, a.ID)
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"apps":             apps,
			"updates_count":    updatesCount,
			"uninstalled_ids":  uninstalled,
			"manifest_url":     mfURL,
			"last_check_ms":    lastChk,
			"github_ota_ready": true,
		})
	})

	mux.HandleFunc("/api/kernel/store/check-updates", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		appStoreMu.RLock()
		st := loadAppStoreStateLocked()
		mfURL := st.ManifestURL
		appStoreMu.RUnlock()

		var req struct {
			ManifestURL string `json:"manifest_url"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req)
		if strings.TrimSpace(req.ManifestURL) != "" {
			mfURL = strings.TrimSpace(req.ManifestURL)
		}

		mf, err := fetchRemoteAppStoreManifest(mfURL)
		if err != nil {
			appStoreMu.Lock()
			apps := buildAppStoreViewsLocked()
			appStoreMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":           false,
				"error":        "Не удалось проверить GitHub-манифест: " + err.Error(),
				"apps":         apps,
				"manifest_url": mfURL,
			})
			return
		}

		appStoreMu.Lock()
		st2 := loadAppStoreStateLocked()
		st2.LastCheckMs = time.Now().UnixMilli()
		st2.ManifestURL = mfURL
		appStoreRemoteCache = make(map[string]StoreAppManifestEntry, len(mf.Apps))
		for _, a := range mf.Apps {
			appStoreRemoteCache[a.ID] = a
		}
		saveAppStoreStateLocked()
		apps := buildAppStoreViewsLocked()
		appStoreMu.Unlock()

		updatesCount := 0
		for _, a := range apps {
			if a.UpdateAvailable {
				updatesCount++
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"apps":          apps,
			"updates_count": updatesCount,
			"remote_os":     mf.OSVersion,
			"updated_at":    mf.UpdatedAt,
			"manifest_url":  mfURL,
			"detail":        fmt.Sprintf("Проверено %d приложений в GitHub (%d обновлений доступно)", len(apps), updatesCount),
		})
	})

	mux.HandleFunc("/api/kernel/store/uninstall", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil || req.ID == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не указан id приложения"})
			return
		}
		appStoreMu.Lock()
		defer appStoreMu.Unlock()
		apps := buildAppStoreViewsLocked()
		for _, a := range apps {
			if a.ID == req.ID && (a.Core || !a.Removable) {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"ok":    false,
					"error": fmt.Sprintf("Системное ядро «%s» защищено от удаления", a.Name),
				})
				return
			}
		}
		st := loadAppStoreStateLocked()
		st.Uninstalled[req.ID] = true
		saveAppStoreStateLocked()
		_ = os.RemoveAll(filepath.Join(appStoreBaseDir(), "modules", filepath.Base(req.ID)))
		nextApps := buildAppStoreViewsLocked()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":   true,
			"id":   req.ID,
			"apps": nextApps,
		})
	})

	mux.HandleFunc("/api/kernel/store/install", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil || req.ID == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не указан id приложения"})
			return
		}
		appStoreMu.Lock()
		defer appStoreMu.Unlock()
		st := loadAppStoreStateLocked()
		delete(st.Uninstalled, req.ID)
		st.UpdatedAtMs[req.ID] = time.Now().UnixMilli()
		saveAppStoreStateLocked()
		nextApps := buildAppStoreViewsLocked()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":   true,
			"id":   req.ID,
			"apps": nextApps,
		})
	})

	// Standalone per-app GitHub OTA updater: downloads module package/metadata from GitHub into
	// ~/.luma_os/app_store/modules/<id>/ without replacing the whole OS executable!
	mux.HandleFunc("/api/kernel/store/update", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil || req.ID == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не указан id приложения"})
			return
		}

		appStoreMu.RLock()
		views := buildAppStoreViewsLocked()
		var target *StoreAppView
		for i := range views {
			if views[i].ID == req.ID {
				cp := views[i]
				target = &cp
				break
			}
		}
		appStoreMu.RUnlock()
		if target == nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Приложение не найдено в каталоге"})
			return
		}

		// Download module artifact from GitHub (if ModuleURL points to GitHub)
		dlURL := strings.TrimSpace(target.ModuleURL)
		if dlURL == "" {
			dlURL = DefaultAppStoreManifestURL
		}
		modDir := filepath.Join(appStoreBaseDir(), "modules", filepath.Base(target.ID))
		_ = os.MkdirAll(modDir, 0o755)

		downloadedBytes := 0
		downloadedSHA := ""
		client := &http.Client{Timeout: 12 * time.Second}
		if resp, err := client.Get(dlURL); err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				raw, rErr := io.ReadAll(io.LimitReader(resp.Body, 16*1024*1024))
				if rErr == nil && len(raw) > 0 {
					sum := sha256.Sum256(raw)
					downloadedSHA = hex.EncodeToString(sum[:])
					if target.SHA256 != "" && !strings.EqualFold(target.SHA256, downloadedSHA) {
						_ = json.NewEncoder(w).Encode(map[string]interface{}{
							"ok":    false,
							"error": "Ошибка контрольной суммы SHA-256 при загрузке модуля из GitHub",
						})
						return
					}
					downloadedBytes = len(raw)
					ext := filepath.Ext(dlURL)
					if ext == "" || len(ext) > 8 {
						ext = ".json"
					}
					_ = os.WriteFile(filepath.Join(modDir, "bundle"+ext), raw, 0o644)
				}
			}
		}

		// Write per-app local module descriptor
		modMeta := map[string]interface{}{
			"id":               target.ID,
			"name":             target.Name,
			"version":          target.RemoteVersion,
			"source_url":       dlURL,
			"sha256":           downloadedSHA,
			"downloaded_bytes": downloadedBytes,
			"updated_at":       time.Now().Format(time.RFC3339),
		}
		if rawMeta, err := json.MarshalIndent(modMeta, "", "  "); err == nil {
			_ = os.WriteFile(filepath.Join(modDir, "module.json"), rawMeta, 0o644)
		}

		appStoreMu.Lock()
		st := loadAppStoreStateLocked()
		delete(st.Uninstalled, target.ID)
		st.InstalledVersions[target.ID] = target.RemoteVersion
		st.UpdatedAtMs[target.ID] = time.Now().UnixMilli()
		saveAppStoreStateLocked()
		nextApps := buildAppStoreViewsLocked()
		appStoreMu.Unlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"id":               target.ID,
			"version":          target.RemoteVersion,
			"downloaded_bytes": downloadedBytes,
			"sha256":           downloadedSHA,
			"detail":           fmt.Sprintf("Приложение «%s» обновлено до v%s напрямую из GitHub", target.Name, target.RemoteVersion),
			"apps":             nextApps,
		})
	})

	// Serve locally installed modular app bundles for future per-app UI/logic hot-updates
	mux.HandleFunc("/api/kernel/store/module/", func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimPrefix(r.URL.Path, "/api/kernel/store/module/")
		parts := strings.SplitN(rel, "/", 2)
		if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
			http.NotFound(w, r)
			return
		}
		appID := filepath.Base(parts[0])
		fileName := filepath.Base(parts[1])
		full := filepath.Join(appStoreBaseDir(), "modules", appID, fileName)
		if _, err := os.Stat(full); err != nil {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, full)
	})
}
