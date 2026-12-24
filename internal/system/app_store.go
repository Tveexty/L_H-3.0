package system

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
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

var reValidStoreAppID = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

func isValidStoreAppID(id string) bool {
	return reValidStoreAppID.MatchString(id)
}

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
	Standalone   bool    `json:"standalone"`
	Summary      string  `json:"summary"`
	Description  string  `json:"description"`
	Changelog    string  `json:"changelog"`
	ModuleURL    string  `json:"module_url,omitempty"`
	BundleURL    string  `json:"bundle_url,omitempty"`
	BundleMode   string  `json:"bundle_mode,omitempty"` // "native" | "standalone"
	SHA256       string  `json:"sha256,omitempty"`
	BundleSHA256 string  `json:"bundle_sha256,omitempty"`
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
	Installed         bool   `json:"installed"`
	InstalledVersion  string `json:"installed_version"`
	RemoteVersion     string `json:"remote_version"`
	UpdateAvailable   bool   `json:"update_available"`
	HasLocalModule    bool   `json:"has_local_module"`
	HasOverrideBundle bool   `json:"has_override_bundle"`
	OverrideVersion   string `json:"override_version,omitempty"`
	RuntimeMode       string `json:"runtime_mode"` // "builtin" | "standalone_override"
	UpdatedAtMs       int64  `json:"updated_at_ms,omitempty"`
}

type storePersistedState struct {
	Uninstalled       map[string]bool   `json:"uninstalled"`
	InstalledVersions map[string]string `json:"installed_versions"`
	OverrideModes     map[string]string `json:"override_modes"` // "native" | "standalone"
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
		OverrideModes:     map[string]string{},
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
		if st.OverrideModes == nil {
			st.OverrideModes = map[string]string{}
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

func saveAppStoreStateLocked() error {
	raw, err := json.MarshalIndent(appStoreState, "", "  ")
	if err == nil {
		err = writeModuleFile(appStoreStatePath(), raw)
	}
	if err != nil {
		appStoreState = nil
	} // reload the committed version on the next read
	return err
}

func persistStoreChangeLocked(w http.ResponseWriter) bool {
	if err := saveAppStoreStateLocked(); err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "Не удалось сохранить состояние магазина"})
		return false
	}
	return true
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
			ID: "luma_browser", Name: "Luma Browser", Category: "Интернет и Автономность", Version: "2.2.0",
			MinOSVersion: "2.1.0", SizeMB: 55.0, Icon: "Globe", Color: "from-blue-600 to-indigo-600",
			Author: "Luma OS Core", Removable: true, Core: false, Standalone: true,
			Summary:     "Отдельный нативный браузер Luma Browser 2.2.0: вертикальные вкладки, папки, расширения, AdBlock Pro, Cookie, автопереводчик и новый логотип",
			Description: "Полноценное отдельное приложение Windows на Chromium WebView2 (обновляется независимо от Luma OS 2.1.2): вертикальные вкладки слева (как в Chrome) с переключением в горизонтальный режим (Ctrl+Shift+B) и единой кнопкой трея сверху; папки вкладок (создание, цвета, перетаскивание, сворачивание, поиск); менеджер расширений (распакованные папки и архивы .zip/.crx CRX2/CRX3); кнопка полного удаления базы данных браузера (2-шаговое подтверждение); расширенная кастомизация (10 тем, ширина и прозрачность панели, цвет фона, шрифт, масштаб, скругление адреса); AdBlock Pro (4 категории, трекеры, cookie-баннеры, счётчик блокировок, свои домены и Element Zapper); менеджер Cookie по сайтам; встроенный автопереводчик страниц (14 языков, двуязычный режим, перевод выделения); обновлённая крупная иконка и импорт Chrome/Яндекс с DPAPI-хранилищем паролей.",
			Changelog:   "v2.2.0 (отдельное обновление браузера, ОС остаётся 2.1.2): вертикальные вкладки слева + единый верхний трей, папки вкладок с drag-and-drop, менеджер расширений (.zip/.crx/папки), кнопка полного удаления базы данных (2-шаговый сброс), 10 тем и тонкая кастомизация, AdBlock Pro с Element Zapper и статистикой, менеджер Cookie по сайтам, автопереводчик страниц (14 языков, двуязычный режим) и обновлённая крупная иконка.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "luma_voice", Name: "Luma Voice", Category: "ИИ и Поиск", Version: "2.1.0",
			MinOSVersion: "2.1.0", SizeMB: 4.4, Icon: "Mic", Color: "from-cyan-500 to-fuchsia-600",
			Author: "Luma OS Neural Core", Removable: true, Core: false, Standalone: true,
			Summary:     "Собственный голосовой ассистент («Привет, Лума», Alt+V) с 60 FPS волной, STT/TTS и выполнением системных команд",
			Description: "Голосовой ассистент Luma Voice: активация по фразе «Привет, Лума» или горячей клавише Alt+V, живая звуковая волна, распознавание русской и английской речи, озвучка ответов (Web Speech + Windows SAPI5), управление громкостью/медиа/таймерами/приложениями и ответы через Luma AI.",
			Changelog:   "v2.1.0: Первый релиз Luma Voice — глобальный хоткей Alt+V, wake-word, текстовые и голосовые команды RU/EN, 60 FPS визуализатор и интеграция с Luma AI.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "broadcast_studio", Name: "Luma Broadcast Studio", Category: "Творчество", Version: "2.0.4",
			MinOSVersion: "2.0.2", SizeMB: 16.4, Icon: "Radio", Color: "from-rose-600 to-purple-700",
			Author: "Luma OS Studio", Removable: true, Core: false,
			Summary:     "Полный аналог OBS Studio: меню, профили, коллекции сцен, фильтры, Z-порядок, расширенный аудиомикшер и все кодеки",
			Description: "Студия записи и стримов уровня OBS Studio: верхнее меню, Профили и Коллекции сцен JSON, живые Фильтры источников (Цветокоррекция, Crop/Pad, Маска, Прокрутка, Chroma Key), Z-порядок ↑/↓ и трансформации, Расширенные свойства аудио (дорожки 1–6, задержка мс), Мастер автонастройки, скриншот PNG и переходы Luma Wipe / Stinger.",
			Changelog:   "v2.0.4: Полный функционал OBS Studio — меню, профили, коллекции сцен JSON, фильтры источников на холсте, Z-порядок/трансформации, расширенный аудиомикшер (6 дорожек + задержка мс), Мастер автонастройки, PNG-снимок и переходы Luma Wipe / Stinger.",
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
			ID: "settings", Name: "Настройки Luma OS", Category: "Система", Version: "2.0.5",
			MinOSVersion: "2.0.0", SizeMB: 8.2, Icon: "Settings", Color: "from-slate-600 to-zinc-800",
			Author: "Luma OS Core", Removable: false, Core: true,
			Summary:     "Центр управления системой, Бета-тест клиентом H26.12.x, Wallpaper Engine, бэкапом настроек и всеми отчётами",
			Description: "Все параметры Luma OS: персонализация, нативная интеграция Wallpaper Engine, встроенные часы на обоях, экспорт/импорт всех настроек, переключение канала на Бета-тест клиент H26.12.x и полная история отчётов всех версий 2.0+.",
			Changelog:   "v2.0.5: Добавлен Бета-тест клиент (канал H26.12.x), полностью удалён старый Dynamic Island, восстановлены все отчёты после версии 2.0.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "app_store", Name: "Магазин приложений Luma", Category: "Система", Version: "2.0.5",
			MinOSVersion: "2.0.2", SizeMB: 4.1, Icon: "Store", Color: "from-blue-500 to-cyan-500",
			Author: "Luma OS Core", Removable: false, Core: true,
			Summary:     "Независимый менеджер 21 автономного приложения-дополнения с выборочным пакетным обновлением без смены версии ОС",
			Description: "Все встроенные программы отделены от ядра Luma OS как самостоятельные модули-дополнения: можно выбрать 1, 2 или 3 приложения и обновить их напрямую из GitHub (apps/<id>/) или откатить без обновления самой системы.",
			Changelog:   "v2.0.5: Полное отделение 21 приложения от ядра ОС, мультивыбор и пакетное обновление выбранных модулей, live-загрузка автономных пакетов (LumaModularAppHost) и откат модулей.",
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
			ID: "cut_studio", Name: "Luma Cut Studio", Category: "Творчество", Version: "2.0.4",
			MinOSVersion: "2.0.0", SizeMB: 14.9, Icon: "Film", Color: "from-purple-600 to-indigo-600",
			Author: "Luma OS Studio", Removable: true, Core: false,
			Summary:     "Нелинейный видеоредактор Pro: 18 LUT, прямой импорт из Broadcast Studio, главы YouTube, спектр звука и 2K/4K 120 FPS",
			Description: "Многодорожечный видеоредактор: импорт записей из Luma Broadcast Studio в 1 клик, 18 кино-LUT, живой аудиоспектр, маркеры глав с экспортом таймкодов для YouTube, дублирование/стоп-кадр/снимок PNG, виньетка, 21:9 кинополосы, AI EditPilot и экспорт до 4K 120 FPS 25 Мбит/с.",
			Changelog:   "v2.0.4: Прямой импорт записей из Luma Broadcast Studio, +6 новых кино-LUT (18 всего), маркеры глав + экспорт таймкодов YouTube, живой спектр звука на холсте, дублирование клипов, PNG-снимок кадра, ползунок виньетки, 2 новых шаблона и экспорт 2K 1440p / 120 FPS / 25 Мбит/с.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "code_studio", Name: "Luma Code Studio", Category: "Разработка", Version: "2.0.4",
			MinOSVersion: "2.0.0", SizeMB: 12.6, Icon: "Code2", Color: "from-cyan-600 to-blue-700",
			Author: "Luma OS DevTools", Removable: true, Core: false,
			Summary:     "IDE + Конструктор системных приложений Luma OS (HTML/CSS/JS + LumaAppAPI) с установкой в 1 клик",
			Description: "Полноценная IDE с подсветкой синтаксиса, live-диагностикой, терминалом, Luma AI 5.0 и новым визуальным сборщиком «Создать приложение ОС» — пишите или берите готовые шаблоны, тестируйте в песочнице и устанавливайте собственные программы прямо в Luma OS!",
			Changelog:   "v2.0.4: Встроенный Конструктор системных приложений Luma OS — 4 стартовых шаблона, импорт кода из открытых вкладок редактора, настройка иконки/цвета/размера окна, live-превью, API ядра window.LumaAppAPI и установка приложения прямо в систему (Приложения, Пуск, Магазин) в 1 клик.",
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
			ID: "sdk_studio", Name: "Developer SDK Studio", Category: "Разработка", Version: "2.0.4",
			MinOSVersion: "2.0.0", SizeMB: 4.5, Icon: "Boxes", Color: "from-fuchsia-600 to-purple-700",
			Author: "Luma OS DevTools", Removable: true, Core: false,
			Summary:     "SDK v4.0: живая API-песочница LumaCore 3.0, монитор FPS/событий, конструктор тем/плагинов и OTA-валидатор",
			Description: "Профессиональная студия разработчика Luma OS: 6 вкладок — Live REST API Playground (12+ пресетов), живой монитор FPS/DOM/JS Heap и событий шины, студия тем и плагинов, валидатор манифеста apps_manifest.json и полная документация SDK v4.0 / window.LumaAppAPI.",
			Changelog:   "v2.0.4: Полный переход на SDK v4.0 / LumaCore 3.0 — 6 вкладок, Live Kernel REST API Playground с замером мс, живой монитор FPS и Event Bus, валидатор OTA-манифеста и справочник window.LumaAppAPI.",
			ModuleURL:   DefaultAppStoreManifestURL,
		},
		{
			ID: "luma_vpn", Name: "Luma VPN Pro", Category: "Сеть и Безопасность", Version: "2.0.4",
			MinOSVersion: "2.0.0", SizeMB: 5.2, Icon: "Shield", Color: "from-emerald-500 to-teal-600",
			Author: "Luma OS Security", Removable: true, Core: false,
			Summary:     "8 протоколов (WireGuard/AmneziaWG/VLESS/Hysteria2), подписки, пинг, Double VPN, DoH DNS, Leak Test и Split Domains",
			Description: "Системный VPN-клиент нового поколения: поддержка WireGuard, AmneziaWG (анти-DPI), OpenVPN, VLESS Reality, VMess, Trojan, Shadowsocks и Hysteria2; импорт подписок по URL и пакетных ключей; реальный параллельный TCP-пинг узлов и автовыбор самого быстрого сервера; Multi-Hop Double VPN; зашифрованный DNS (Cloudflare/AdGuard/Quad9/Custom); защита от утечек WebRTC/IPv6; Split Tunneling по приложениям и доменам; реальный IP/ISP Leak Test и телеметрия скорости.",
			Changelog:   "v2.0.4: 8 протоколов (+AmneziaWG, VMess, Trojan, Shadowsocks, Hysteria2), импорт подписок по URL, реальный TCP-пинг всех серверов и автовыбор быстрейшего, Double VPN Multi-Hop, Encrypted DoH DNS, защита WebRTC/IPv6, Split Domains и реальный Leak Test.",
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

const DefaultAppModulesBaseURL = "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/apps"

func normalizeStandaloneAppEntry(entry StoreAppManifestEntry) StoreAppManifestEntry {
	if !entry.Core {
		entry.Standalone = true
		if entry.ModuleURL == "" || entry.ModuleURL == DefaultAppStoreManifestURL {
			entry.ModuleURL = fmt.Sprintf("%s/%s/module.json", DefaultAppModulesBaseURL, entry.ID)
		}
		if entry.BundleURL == "" {
			entry.BundleURL = fmt.Sprintf("%s/%s/bundle.html", DefaultAppModulesBaseURL, entry.ID)
		}
		if entry.BundleMode == "" {
			entry.BundleMode = "native"
		}
	} else {
		entry.Standalone = false
		if entry.BundleMode == "" {
			entry.BundleMode = "native"
		}
	}
	return entry
}

func buildAppStoreViewsLocked() []StoreAppView {
	st := loadAppStoreStateLocked()
	base := loadBuiltinStoreCatalogLocked()
	merged := make([]StoreAppManifestEntry, 0, len(base)+4)
	seen := map[string]bool{}
	for _, b := range base {
		entry := normalizeStandaloneAppEntry(b)
		if rem, ok := appStoreRemoteCache[b.ID]; ok {
			if rem.Description != "" {
				entry.Description = rem.Description
			}
			if rem.Summary != "" {
				entry.Summary = rem.Summary
			}
			if rem.Changelog != "" {
				entry.Changelog = rem.Changelog
			}
			if rem.ModuleURL != "" {
				entry.ModuleURL = rem.ModuleURL
			}
			if rem.BundleURL != "" {
				entry.BundleURL = rem.BundleURL
			}
			if rem.BundleMode != "" {
				entry.BundleMode = rem.BundleMode
			}
			if rem.SHA256 != "" {
				entry.SHA256 = rem.SHA256
			}
			if rem.BundleSHA256 != "" {
				entry.BundleSHA256 = rem.BundleSHA256
			}
			if rem.Standalone {
				entry.Standalone = true
			}
			entry = normalizeStandaloneAppEntry(entry)
		}
		seen[b.ID] = true
		merged = append(merged, entry)
	}
	// Also surface brand-new apps published later in GitHub apps_manifest.json!
	for id, rem := range appStoreRemoteCache {
		if !seen[id] {
			merged = append(merged, normalizeStandaloneAppEntry(rem))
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
		if instVer == "" || compareSemverStrings(instVer, m.Version) < 0 {
			instVer = m.Version
		}
		remVer := m.Version
		if rem, ok := appStoreRemoteCache[m.ID]; ok && rem.Version != "" {
			remVer = rem.Version
		}
		updAvail := installed && compareSemverStrings(instVer, remVer) < 0
		modDir := filepath.Join(modRoot, m.ID)
		_, modStatErr := os.Stat(filepath.Join(modDir, "module.json"))
		_, bundleStatErr := os.Stat(filepath.Join(modDir, "bundle.html"))
		hasOverride := bundleStatErr == nil
		overrideMode := st.OverrideModes[m.ID]
		runtimeMode := "builtin"
		overrideVer := ""
		if hasOverride && overrideMode == "standalone" && !m.Core {
			runtimeMode = "standalone_override"
			overrideVer = instVer
		}
		views = append(views, StoreAppView{
			StoreAppManifestEntry: m,
			Installed:             installed,
			InstalledVersion:      instVer,
			RemoteVersion:         remVer,
			UpdateAvailable:       updAvail,
			HasLocalModule:        modStatErr == nil,
			HasOverrideBundle:     hasOverride,
			OverrideVersion:       overrideVer,
			RuntimeMode:           runtimeMode,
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
	req.Header.Set("User-Agent", "LumaOS-AppStore/2.1.0")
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

type singleAppUpdateResult struct {
	OK              bool   `json:"ok"`
	ID              string `json:"id"`
	Name            string `json:"name,omitempty"`
	Version         string `json:"version,omitempty"`
	RuntimeMode     string `json:"runtime_mode,omitempty"`
	DownloadedBytes int    `json:"downloaded_bytes"`
	BundleBytes     int    `json:"bundle_bytes"`
	SHA256          string `json:"sha256,omitempty"`
	BundleSHA256    string `json:"bundle_sha256,omitempty"`
	Source          string `json:"source,omitempty"`
	Detail          string `json:"detail,omitempty"`
	Error           string `json:"error,omitempty"`
}

func readLocalOrRemoteModuleArtifact(appID, fileName, remoteURL string, client *http.Client) ([]byte, string) {
	// 1. Try remote GitHub URL first for real OTA per-app delivery
	if strings.HasPrefix(remoteURL, "http://") || strings.HasPrefix(remoteURL, "https://") {
		if req, err := http.NewRequest(http.MethodGet, remoteURL, nil); err == nil {
			req.Header.Set("User-Agent", "LumaOS-AppStore/2.1.0")
			req.Header.Set("Cache-Control", "no-cache")
			if resp, err := client.Do(req); err == nil {
				defer resp.Body.Close()
				if resp.StatusCode == http.StatusOK {
					if raw, rErr := io.ReadAll(io.LimitReader(resp.Body, 16*1024*1024+1)); rErr == nil && len(raw) > 0 && len(raw) <= 16*1024*1024 {
						return raw, "github"
					}
				}
			}
		}
	}
	// 2. Fallback to local apps/<id>/<fileName> (offline / local dev / bundled mirror)
	for _, cand := range []string{
		filepath.Join("apps", filepath.Base(appID), fileName),
		filepath.Join("..", "apps", filepath.Base(appID), fileName),
	} {
		if raw, err := os.ReadFile(cand); err == nil && len(raw) > 0 {
			return raw, "local"
		}
	}
	return nil, ""
}

func performSingleAppUpdate(appID string, forceStandalone bool) singleAppUpdateResult {
	appStoreMu.Lock()
	views := buildAppStoreViewsLocked()
	var target *StoreAppView
	for i := range views {
		if views[i].ID == appID {
			cp := views[i]
			target = &cp
			break
		}
	}
	appStoreMu.Unlock()

	if target == nil {
		return singleAppUpdateResult{
			OK:    false,
			ID:    appID,
			Error: "Приложение не найдено в каталоге",
		}
	}

	fail := func(msg string) singleAppUpdateResult {
		return singleAppUpdateResult{ID: appID, Name: target.Name, Error: msg}
	}
	if target.ID == "luma_browser" {
		return fail("Для обновления Luma Browser скачайте отдельный EXE браузера")
	}
	if target.Core || (!strings.EqualFold(target.BundleMode, "standalone") && !forceStandalone) {
		return fail("Встроенный модуль обновляется вместе с Luma OS")
	}
	client := &http.Client{Timeout: 10 * time.Second}
	dlURL, bundleURL := target.ModuleURL, target.BundleURL
	raw, source := readLocalOrRemoteModuleArtifact(target.ID, "module.json", dlURL, client)
	var meta struct {
		ID      string
		Version string
	}
	if json.Unmarshal(raw, &meta) != nil || meta.ID != target.ID || meta.Version == "" || meta.Version != target.RemoteVersion {
		return fail("Не удалось подтвердить идентификатор и версию модуля")
	}
	sum := sha256.Sum256(raw)
	downloadedSHA := hex.EncodeToString(sum[:])
	if target.SHA256 != "" && !strings.EqualFold(target.SHA256, downloadedSHA) {
		return fail("Ошибка SHA-256 метаданных")
	}
	rawB, srcB := readLocalOrRemoteModuleArtifact(target.ID, "bundle.html", bundleURL, client)
	if srcB != source || len(strings.TrimSpace(string(rawB))) == 0 {
		return fail("Пакет bundle.html этой версии недоступен")
	}
	bundleSum := sha256.Sum256(rawB)
	bundleSHA := hex.EncodeToString(bundleSum[:])
	if target.BundleSHA256 != "" && !strings.EqualFold(target.BundleSHA256, bundleSHA) {
		return fail("Ошибка SHA-256 пакета bundle.html")
	}
	downloadedBytes, bundleBytes := len(raw), len(rawB)
	const effectiveMode = "standalone"
	modMeta := map[string]interface{}{
		"id":               target.ID,
		"name":             target.Name,
		"version":          target.RemoteVersion,
		"standalone":       target.Standalone,
		"bundle_mode":      effectiveMode,
		"source_url":       dlURL,
		"bundle_url":       bundleURL,
		"source":           source,
		"sha256":           downloadedSHA,
		"bundle_sha256":    bundleSHA,
		"downloaded_bytes": downloadedBytes,
		"bundle_bytes":     bundleBytes,
		"os_unchanged":     true,
		"updated_at":       time.Now().Format(time.RFC3339),
	}
	rawMeta, err := json.MarshalIndent(modMeta, "", "  ")
	if err != nil {
		return fail(err.Error())
	}
	root := filepath.Join(appStoreBaseDir(), "modules")
	if err = os.MkdirAll(root, 0700); err != nil {
		return fail(err.Error())
	}
	stage, err := os.MkdirTemp(root, ".update-")
	if err != nil {
		return fail(err.Error())
	}
	defer os.RemoveAll(stage)
	for name, data := range map[string][]byte{"module.json": rawMeta, "remote_module.json": raw, "bundle.html": rawB} {
		if err = writeModuleFile(filepath.Join(stage, name), data); err != nil {
			return fail(err.Error())
		}
	}

	appStoreMu.Lock()
	defer appStoreMu.Unlock()
	modDir := filepath.Join(root, filepath.Base(target.ID))
	previous := stage + ".previous"
	err = os.Rename(modDir, previous)
	hadPrevious := err == nil
	if err != nil && !os.IsNotExist(err) {
		return fail(err.Error())
	}
	if err = os.Rename(stage, modDir); err != nil {
		if hadPrevious {
			_ = os.Rename(previous, modDir)
		}
		return fail(err.Error())
	}
	st := loadAppStoreStateLocked()
	delete(st.Uninstalled, target.ID)
	st.InstalledVersions[target.ID] = target.RemoteVersion
	st.OverrideModes[target.ID] = effectiveMode
	st.UpdatedAtMs[target.ID] = time.Now().UnixMilli()
	if err = saveAppStoreStateLocked(); err != nil {
		_ = os.Rename(modDir, stage)
		if hadPrevious {
			_ = os.Rename(previous, modDir)
		}
		return fail(err.Error())
	}
	if hadPrevious {
		_ = os.RemoveAll(previous)
	}
	return singleAppUpdateResult{
		OK:              true,
		ID:              target.ID,
		Name:            target.Name,
		Version:         target.RemoteVersion,
		RuntimeMode:     "standalone_override",
		DownloadedBytes: downloadedBytes,
		BundleBytes:     bundleBytes,
		SHA256:          downloadedSHA,
		BundleSHA256:    bundleSHA,
		Source:          source,
		Detail:          fmt.Sprintf("Модуль «%s» обновлён до v%s без изменения версии Luma OS", target.Name, target.RemoteVersion),
	}
}

func buildStandaloneModuleRunHTML(appID string, bundleHTML string, view *StoreAppView) string {
	meta := map[string]interface{}{
		"id":          appID,
		"name":        appID,
		"version":     "2.1.0",
		"standalone":  true,
		"runtimeMode": "standalone_override",
	}
	if view != nil {
		meta["name"] = view.Name
		meta["version"] = view.InstalledVersion
		meta["summary"] = view.Summary
		meta["category"] = view.Category
		meta["author"] = view.Author
		meta["runtimeMode"] = view.RuntimeMode
	}
	metaJSON, _ := json.Marshal(meta)
	bridgeScript := fmt.Sprintf(`<script>
window.LumaModuleMeta = %s;
window.LumaAppAPI = {
  appId: window.LumaModuleMeta.id,
  version: window.LumaModuleMeta.version,
  async kernel(path, opts) {
    const res = await fetch(path, opts);
    const ct = (res.headers.get('content-type') || '');
    return ct.includes('application/json') ? res.json() : res.text();
  },
  async status() {
    return this.kernel('/api/kernel/status');
  },
  async storeApps() {
    return this.kernel('/api/kernel/store/apps');
  },
  notify(title, message) {
    try { window.parent.postMessage({ type: 'luma-module-notify', appId: window.LumaModuleMeta.id, title, message }, '*'); } catch(e) {}
  },
  requestBuiltinMode() {
    try { window.parent.postMessage({ type: 'luma-module-fallback', appId: window.LumaModuleMeta.id }, '*'); } catch(e) {}
  }
};
</script>`, string(metaJSON))

	if strings.Contains(bundleHTML, "</head>") {
		return strings.Replace(bundleHTML, "</head>", bridgeScript+"\n</head>", 1)
	}
	if strings.Contains(bundleHTML, "<body") {
		return strings.Replace(bundleHTML, "<body", bridgeScript+"\n<body", 1)
	}
	return "<!doctype html><html><head><meta charset=\"utf-8\">" + bridgeScript + "</head><body>" + bundleHTML + "</body></html>"
}

// RegisterAppStoreRoutes registers the Luma App Store & Standalone Per-App OTA endpoints.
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
		standaloneCount := 0
		coreCount := 0
		overrideCount := 0
		uninstalled := make([]string, 0)
		for _, a := range apps {
			if a.UpdateAvailable {
				updatesCount++
			}
			if a.Standalone {
				standaloneCount++
			}
			if a.Core {
				coreCount++
			}
			if a.RuntimeMode == "standalone_override" {
				overrideCount++
			}
			if !a.Installed {
				uninstalled = append(uninstalled, a.ID)
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                     true,
			"apps":                   apps,
			"updates_count":          updatesCount,
			"standalone_count":       standaloneCount,
			"core_count":             coreCount,
			"active_overrides_count": overrideCount,
			"os_independent":         true,
			"app_store_architecture": "modular-standalone-v2",
			"uninstalled_ids":        uninstalled,
			"manifest_url":           mfURL,
			"last_check_ms":          lastChk,
			"github_ota_ready":       true,
		})
	})

	mux.HandleFunc("/api/kernel/store/check-updates", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		appStoreMu.Lock()
		st := loadAppStoreStateLocked()
		mfURL := st.ManifestURL
		appStoreMu.Unlock()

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
				"ok":             false,
				"error":          "Не удалось проверить GitHub-манифест: " + err.Error(),
				"apps":           apps,
				"manifest_url":   mfURL,
				"os_independent": true,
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
		if !persistStoreChangeLocked(w) {
			appStoreMu.Unlock()
			return
		}
		apps := buildAppStoreViewsLocked()
		appStoreMu.Unlock()

		updatesCount := 0
		for _, a := range apps {
			if a.UpdateAvailable {
				updatesCount++
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":             true,
			"apps":           apps,
			"updates_count":  updatesCount,
			"remote_os":      mf.OSVersion,
			"updated_at":     mf.UpdatedAt,
			"manifest_url":   mfURL,
			"os_independent": true,
			"detail":         fmt.Sprintf("Проверено %d модулей в GitHub (%d обновлений доступно · ОС обновлять не нужно)", len(apps), updatesCount),
		})
	})

	mux.HandleFunc("/api/kernel/store/uninstall", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil || !isValidStoreAppID(req.ID) {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректный id приложения"})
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
		delete(st.InstalledVersions, req.ID)
		delete(st.OverrideModes, req.ID)
		if !persistStoreChangeLocked(w) {
			return
		}
		modBase := filepath.Join(appStoreBaseDir(), "modules")
		modDir := filepath.Join(modBase, req.ID)
		if isWithinBaseDir(modBase, modDir) && modDir != modBase {
			_ = os.RemoveAll(modDir)
		}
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
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil || !isValidStoreAppID(req.ID) {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректный id приложения"})
			return
		}
		appStoreMu.Lock()
		defer appStoreMu.Unlock()
		st := loadAppStoreStateLocked()
		delete(st.Uninstalled, req.ID)
		st.UpdatedAtMs[req.ID] = time.Now().UnixMilli()
		if !persistStoreChangeLocked(w) {
			return
		}
		nextApps := buildAppStoreViewsLocked()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":   true,
			"id":   req.ID,
			"apps": nextApps,
		})
	})

	// Standalone per-app GitHub OTA updater: downloads module metadata + bundle.html into
	// ~/.config/LumaOS/app_store/modules/<id>/ without replacing or changing the OS version!
	mux.HandleFunc("/api/kernel/store/update", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID              string `json:"id"`
			ForceStandalone bool   `json:"force_standalone"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil || !isValidStoreAppID(req.ID) {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректный id приложения"})
			return
		}
		res := performSingleAppUpdate(req.ID, req.ForceStandalone)
		appStoreMu.Lock()
		nextApps := buildAppStoreViewsLocked()
		appStoreMu.Unlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               res.OK,
			"id":               res.ID,
			"version":          res.Version,
			"runtime_mode":     res.RuntimeMode,
			"downloaded_bytes": res.DownloadedBytes,
			"bundle_bytes":     res.BundleBytes,
			"sha256":           res.SHA256,
			"bundle_sha256":    res.BundleSHA256,
			"source":           res.Source,
			"os_unchanged":     true,
			"detail":           res.Detail,
			"error":            res.Error,
			"apps":             nextApps,
		})
	})

	// Selective batch per-app updater: update 1, 2, 3 or more chosen apps independently
	// WITHOUT updating or changing the Luma OS version!
	mux.HandleFunc("/api/kernel/store/update-batch", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			IDs             []string `json:"ids"`
			ForceStandalone bool     `json:"force_standalone"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil || len(req.IDs) == 0 {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Укажите список id приложений для обновления"})
			return
		}
		results := make([]singleAppUpdateResult, 0, len(req.IDs))
		updatedIDs := make([]string, 0, len(req.IDs))
		failedIDs := make([]string, 0)
		seen := map[string]bool{}
		for _, rawID := range req.IDs {
			id := strings.TrimSpace(rawID)
			if !isValidStoreAppID(id) || seen[id] {
				continue
			}
			seen[id] = true
			res := performSingleAppUpdate(id, req.ForceStandalone)
			results = append(results, res)
			if res.OK {
				updatedIDs = append(updatedIDs, id)
			} else {
				failedIDs = append(failedIDs, id)
			}
		}

		appStoreMu.Lock()
		nextApps := buildAppStoreViewsLocked()
		appStoreMu.Unlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            len(failedIDs) == 0 && len(updatedIDs) > 0,
			"updated_ids":   updatedIDs,
			"failed_ids":    failedIDs,
			"updated_count": len(updatedIDs),
			"results":       results,
			"os_unchanged":  true,
			"detail":        fmt.Sprintf("Обновлено модулей: %d (версия ОС не изменилась)", len(updatedIDs)),
			"apps":          nextApps,
		})
	})

	// Rollback a standalone app module override back to the built-in bundled version
	mux.HandleFunc("/api/kernel/store/rollback", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil || !isValidStoreAppID(req.ID) {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректный id приложения"})
			return
		}
		appStoreMu.Lock()
		st := loadAppStoreStateLocked()
		delete(st.OverrideModes, req.ID)
		delete(st.InstalledVersions, req.ID)
		if !persistStoreChangeLocked(w) {
			appStoreMu.Unlock()
			return
		}
		modBase := filepath.Join(appStoreBaseDir(), "modules")
		modDir := filepath.Join(modBase, req.ID)
		if isWithinBaseDir(modBase, modDir) && modDir != modBase {
			_ = os.RemoveAll(modDir)
		}
		nextApps := buildAppStoreViewsLocked()
		appStoreMu.Unlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":           true,
			"id":           req.ID,
			"os_unchanged": true,
			"detail":       fmt.Sprintf("Модуль «%s» сброшен к встроенной версии без изменения ОС", req.ID),
			"apps":         nextApps,
		})
	})

	// Live standalone app execution host: serves bundle.html with injected window.LumaAppAPI bridge
	mux.HandleFunc("/api/kernel/store/module-run/", func(w http.ResponseWriter, r *http.Request) {
		appID := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/kernel/store/module-run/"), "/")
		if !isValidStoreAppID(appID) {
			http.NotFound(w, r)
			return
		}

		appStoreMu.Lock()
		views := buildAppStoreViewsLocked()
		var target *StoreAppView
		for i := range views {
			if views[i].ID == appID {
				cp := views[i]
				target = &cp
				break
			}
		}
		appStoreMu.Unlock()

		var rawBundle []byte
		modBase := filepath.Join(appStoreBaseDir(), "modules")
		userBundle := filepath.Join(modBase, appID, "bundle.html")
		if isWithinBaseDir(modBase, userBundle) {
			if b, err := os.ReadFile(userBundle); err == nil && len(b) > 0 {
				rawBundle = b
			}
		}
		if len(rawBundle) == 0 {
			name := html.EscapeString(appID)
			ver := "2.1.0"
			if target != nil {
				name = html.EscapeString(target.Name)
				ver = html.EscapeString(target.InstalledVersion)
			}
			rawBundle = []byte(fmt.Sprintf(
				`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>%s</title><style>body{margin:0;background:#0b1120;color:#e2e8f0;font-family:Inter,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}.card{max-width:480px;padding:24px;border-radius:18px;background:rgba(30,41,59,.85);border:1px solid rgba(148,163,184,.25)}</style></head><body><div class="card"><h2>%s <small>v%s</small></h2><p>Автономный модуль Luma OS готов к независимым обновлениям без смены версии системы.</p></div></body></html>`,
				name, name, ver,
			))
		}

		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Security-Policy", "default-src 'self' 'unsafe-inline' data: blob:; connect-src 'self'; object-src 'none';")
		_, _ = w.Write([]byte(buildStandaloneModuleRunHTML(appID, string(rawBundle), target)))
	})

	// Serve raw locally installed modular app bundle files
	mux.HandleFunc("/api/kernel/store/module/", func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimPrefix(r.URL.Path, "/api/kernel/store/module/")
		parts := strings.SplitN(rel, "/", 2)
		if len(parts) != 2 || !isValidStoreAppID(parts[0]) || parts[1] == "" {
			http.NotFound(w, r)
			return
		}
		appID := parts[0]
		fileName := filepath.Base(parts[1])
		modBase := filepath.Join(appStoreBaseDir(), "modules")
		full := filepath.Join(modBase, appID, fileName)
		if !isWithinBaseDir(modBase, full) {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if _, err := os.Stat(full); err != nil {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, full)
	})
}
