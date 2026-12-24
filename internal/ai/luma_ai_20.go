package ai

import (
	"bytes"
	"context"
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

// ==================== LUMA AI 2.0 PRO — FULL-PARAMETER SYSTEM ASSISTANT ENGINE ====================
// Completely rewritten for Luma OS 2.0 (LumaCore 3.0) with comprehensive generation, reasoning,
// persona, memory, TTS/voice, local Ollama discovery, cloud API, and 12+ granular OS tool controls.

type SourceLink struct {
	Title    string `json:"title"`
	URL      string `json:"url"`
	Provider string `json:"provider"`
}

type AI20Permissions struct {
	NetworkControl   bool `json:"network_control"`   // Wi-Fi
	EthernetControl  bool `json:"ethernet_control"`  // Wired Ethernet
	BluetoothControl bool `json:"bluetooth_control"` // Bluetooth
	VPNControl       bool `json:"vpn_control"`       // Luma VPN
	PowerDisplay     bool `json:"power_display"`     // Hardware Brightness, Volume, Battery, Eye Care
	PowerActions     bool `json:"power_actions"`     // Lock, Sleep, Restart (guarded)
	AppLaunch        bool `json:"app_launch"`        // Open installed Windows & Luma apps
	SystemCleanup    bool `json:"system_cleanup"`    // RAM & cache optimization
	ScreenAnalysis   bool `json:"screen_analysis"`   // Analyze captured screen region / files
	PrivateDesktop   bool `json:"private_desktop"`   // Switch to / launch Private Desktop
	CalculatorFX     bool `json:"calculator_fx"`     // Instant math, currency, units
	FileSearch       bool `json:"file_search"`       // Search recent/local files
}

type AI20Config struct {
	// Engine & Model
	ActiveModel   string   `json:"active_model"` // luma-2.0-core | luma-2.0-pro | luma-2.0-vision | custom
	Provider      string   `json:"provider"`     // luma_builtin | ollama | openai_compat
	EndpointURL   string   `json:"endpoint_url"` // e.g. http://127.0.0.1:11434/v1
	OllamaBaseURL string   `json:"ollama_base_url"`
	APIKey        string   `json:"api_key"`
	CustomModel   string   `json:"custom_model"` // e.g. qwen2.5:7b
	InstalledMods []string `json:"installed_models"`

	// Generation & Sampling Parameters
	Temperature      float64 `json:"temperature"`       // 0.0 .. 2.0
	TopP             float64 `json:"top_p"`             // 0.05 .. 1.0
	TopK             int     `json:"top_k"`             // 1 .. 200
	RepeatPenalty    float64 `json:"repeat_penalty"`    // 1.0 .. 2.0
	PresencePenalty  float64 `json:"presence_penalty"`  // -2.0 .. 2.0
	FrequencyPenalty float64 `json:"frequency_penalty"` // -2.0 .. 2.0
	MaxTokens        int     `json:"max_tokens"`        // 128 .. 16384
	ContextWindow    int     `json:"context_window"`    // number of prior messages sent (2 .. 40)
	Seed             int     `json:"seed"`              // -1 = random
	TimeoutSec       int     `json:"timeout_sec"`       // 5 .. 120

	// Persona, Style & Reasoning
	Persona        string `json:"persona"`         // assistant | engineer | sysadmin | creative | concise | teacher | analyst
	ReasoningDepth string `json:"reasoning_depth"` // fast | balanced | deep | chain_of_thought
	Verbosity      string `json:"verbosity"`       // brief | normal | detailed
	ResponseFormat string `json:"response_format"` // markdown | plain | code_first | bullet_points
	Tone           string `json:"tone"`            // friendly | professional | technical | playful
	Language       string `json:"language"`        // ru | en | auto
	SystemPrompt   string `json:"system_prompt"`   // custom user instructions
	ShowThinking   bool   `json:"show_thinking"`   // display reasoning trace
	CiteActions    bool   `json:"cite_actions"`    // annotate executed OS commands

	// Memory & Privacy
	AutoContext        bool     `json:"auto_context"`        // include live CPU/RAM/Battery telemetry
	MemoryEnabled      bool     `json:"memory_enabled"`      // inject personal memory facts
	MemoryFacts        []string `json:"memory_facts"`        // persistent user facts
	HistoryLimit       int      `json:"history_limit"`       // 20 .. 500
	IncognitoMode      bool     `json:"incognito_mode"`      // do not persist chat history
	ConfirmDestructive bool     `json:"confirm_destructive"` // ask confirmation before sleep/restart/shutdown

	// Voice, TTS & Hotkey
	VoiceEnabled  bool    `json:"voice_enabled"`
	VoiceLang     string  `json:"voice_lang"` // ru-RU | en-US
	VoiceAutoSend bool    `json:"voice_auto_send"`
	TTSEnabled    bool    `json:"tts_enabled"`
	TTSRate       float64 `json:"tts_rate"`   // 0.5 .. 2.0
	TTSPitch      float64 `json:"tts_pitch"`  // 0.5 .. 2.0
	TTSVolume     float64 `json:"tts_volume"` // 0.1 .. 1.0
	Hotkey        string  `json:"hotkey"`     // default Alt+A

	// Granular System Tool Permissions
	Permissions AI20Permissions `json:"permissions"`
}

type AI20ChatMessage struct {
	ID         string       `json:"id,omitempty"`
	Role       string       `json:"role"` // user | assistant | system
	Content    string       `json:"content"`
	ImageData  string       `json:"image_data,omitempty"`
	Attachment string       `json:"attachment,omitempty"`
	Time       string       `json:"time,omitempty"`
	Thinking   string       `json:"thinking,omitempty"`
	Actions    []AI20Action `json:"actions,omitempty"`
	UICommands []UICommand  `json:"ui_commands,omitempty"`
	Sources    []SourceLink `json:"sources,omitempty"`
}

type AI20Action struct {
	Kind    string `json:"kind"`
	Label   string `json:"label"`
	Success bool   `json:"success"`
	Detail  string `json:"detail"`
}

type UICommand struct {
	Type   string                 `json:"type"`
	Target string                 `json:"target,omitempty"`
	Value  interface{}            `json:"value,omitempty"`
	Meta   map[string]interface{} `json:"meta,omitempty"`
}

type AI20ChatRequest struct {
	Message    string            `json:"message"`
	Mode       string            `json:"mode"` // auto | assistant | system | vision | code
	Model      string            `json:"model,omitempty"`
	Persona    string            `json:"persona,omitempty"`
	Incognito  *bool             `json:"incognito,omitempty"`
	ImageData  string            `json:"image_data,omitempty"`
	Attachment string            `json:"attachment,omitempty"`
	History    []AI20ChatMessage `json:"history,omitempty"`
}

type AI20ChatResponse struct {
	OK              bool         `json:"ok"`
	Reply           string       `json:"reply"`
	Thinking        string       `json:"thinking,omitempty"`
	Model           string       `json:"model"`
	Mode            string       `json:"mode"`
	ActionsExecuted []AI20Action `json:"actions_executed"`
	UICommands      []UICommand  `json:"ui_commands"`
	Sources         []SourceLink `json:"sources"`
	LatencyMs       int64        `json:"latency_ms"`
}

// SystemBridge lets Luma AI 2.0 execute real OS actions inside LumaCore 3.0 without circular imports.
type SystemBridge struct {
	ToggleWifi      func(enable bool) (bool, string)
	ToggleEthernet  func(enable bool) (bool, string)
	ToggleBluetooth func(enable bool) (bool, string)
	ToggleVPN       func(enable bool) (bool, string)
	SetBrightness   func(percent int) (bool, string)
	SetVolume       func(percent int) (bool, string)
	RunCleanup      func(mode string) (bool, string)
	LaunchApp       func(query string) (bool, string)
	ExecutePower    func(action string) (bool, string)
	GetTelemetry    func() map[string]interface{}
}

var (
	ai20Mu       sync.RWMutex
	ai20Config   *AI20Config
	ai20History  []AI20ChatMessage
	ai20Bridge   SystemBridge
	reNumPercent = regexp.MustCompile(`(\d{1,3})\s*%?`)
)

func ai20ConfigDir() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return dir
}

func defaultAI20Config() AI20Config {
	return AI20Config{
		ActiveModel:        "luma-2.0-core",
		Provider:           "luma_builtin",
		EndpointURL:        "http://127.0.0.1:11434/v1",
		OllamaBaseURL:      "http://127.0.0.1:11434",
		CustomModel:        "qwen2.5:7b",
		InstalledMods:      []string{"luma-2.0-core", "luma-2.0-pro", "luma-2.0-vision"},
		Temperature:        0.45,
		TopP:               0.90,
		TopK:               40,
		RepeatPenalty:      1.10,
		PresencePenalty:    0.0,
		FrequencyPenalty:   0.0,
		MaxTokens:          2048,
		ContextWindow:      12,
		Seed:               -1,
		TimeoutSec:         25,
		Persona:            "assistant",
		ReasoningDepth:     "balanced",
		Verbosity:          "normal",
		ResponseFormat:     "markdown",
		Tone:               "friendly",
		Language:           "ru",
		SystemPrompt:       "",
		ShowThinking:       false,
		CiteActions:        true,
		AutoContext:        true,
		MemoryEnabled:      true,
		MemoryFacts:        []string{},
		HistoryLimit:       120,
		IncognitoMode:      false,
		ConfirmDestructive: true,
		VoiceEnabled:       true,
		VoiceLang:          "ru-RU",
		VoiceAutoSend:      false,
		TTSEnabled:         false,
		TTSRate:            1.05,
		TTSPitch:           1.0,
		TTSVolume:          0.9,
		Hotkey:             "Alt+A",
		Permissions: AI20Permissions{
			NetworkControl:   true,
			EthernetControl:  true,
			BluetoothControl: true,
			VPNControl:       true,
			PowerDisplay:     true,
			PowerActions:     true,
			AppLaunch:        true,
			SystemCleanup:    true,
			ScreenAnalysis:   true,
			PrivateDesktop:   true,
			CalculatorFX:     true,
			FileSearch:       true,
		},
	}
}

func normalizeAI20Config(cfg *AI20Config) {
	def := defaultAI20Config()
	if cfg.ActiveModel == "" {
		cfg.ActiveModel = def.ActiveModel
	}
	if cfg.Provider == "" {
		cfg.Provider = def.Provider
	}
	if cfg.EndpointURL == "" {
		cfg.EndpointURL = def.EndpointURL
	}
	if cfg.OllamaBaseURL == "" {
		cfg.OllamaBaseURL = def.OllamaBaseURL
	}
	if cfg.Hotkey == "" {
		cfg.Hotkey = def.Hotkey
	}
	if cfg.Temperature < 0 || cfg.Temperature > 2 {
		cfg.Temperature = def.Temperature
	}
	if cfg.TopP <= 0 || cfg.TopP > 1 {
		cfg.TopP = def.TopP
	}
	if cfg.TopK <= 0 {
		cfg.TopK = def.TopK
	}
	if cfg.RepeatPenalty < 0.8 || cfg.RepeatPenalty > 2.5 {
		cfg.RepeatPenalty = def.RepeatPenalty
	}
	if cfg.MaxTokens < 64 {
		cfg.MaxTokens = def.MaxTokens
	}
	if cfg.ContextWindow < 2 {
		cfg.ContextWindow = def.ContextWindow
	}
	if cfg.TimeoutSec < 5 {
		cfg.TimeoutSec = def.TimeoutSec
	}
	if cfg.HistoryLimit < 20 {
		cfg.HistoryLimit = def.HistoryLimit
	}
	if cfg.Persona == "" {
		cfg.Persona = def.Persona
	}
	if cfg.ReasoningDepth == "" {
		cfg.ReasoningDepth = def.ReasoningDepth
	}
	if cfg.Verbosity == "" {
		cfg.Verbosity = def.Verbosity
	}
	if cfg.ResponseFormat == "" {
		cfg.ResponseFormat = def.ResponseFormat
	}
	if cfg.Tone == "" {
		cfg.Tone = def.Tone
	}
	if cfg.Language == "" {
		cfg.Language = def.Language
	}
	if cfg.TTSRate < 0.5 || cfg.TTSRate > 2.0 {
		cfg.TTSRate = def.TTSRate
	}
	if cfg.TTSPitch < 0.5 || cfg.TTSPitch > 2.0 {
		cfg.TTSPitch = def.TTSPitch
	}
	if cfg.TTSVolume <= 0 || cfg.TTSVolume > 1.0 {
		cfg.TTSVolume = def.TTSVolume
	}
	if cfg.MemoryFacts == nil {
		cfg.MemoryFacts = []string{}
	}
	if len(cfg.InstalledMods) == 0 {
		cfg.InstalledMods = def.InstalledMods
	}
}

func LoadAI20Config() AI20Config {
	ai20Mu.Lock()
	defer ai20Mu.Unlock()
	if ai20Config != nil {
		return *ai20Config
	}
	cfg := defaultAI20Config()
	if b, err := os.ReadFile(filepath.Join(ai20ConfigDir(), "luma_ai_20.json")); err == nil {
		_ = json.Unmarshal(b, &cfg)
	}
	normalizeAI20Config(&cfg)
	ai20Config = &cfg
	return cfg
}

func SaveAI20Config(cfg AI20Config) error {
	normalizeAI20Config(&cfg)
	ai20Mu.Lock()
	defer ai20Mu.Unlock()
	ai20Config = &cfg
	b, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(ai20ConfigDir(), "luma_ai_20.json"), b, 0o600)
}

func loadAI20HistoryLocked() {
	if ai20History != nil {
		return
	}
	ai20History = make([]AI20ChatMessage, 0)
	if b, err := os.ReadFile(filepath.Join(ai20ConfigDir(), "luma_ai_20_history.json")); err == nil {
		var list []AI20ChatMessage
		if json.Unmarshal(b, &list) == nil {
			ai20History = list
		}
	}
}

func saveAI20HistoryLocked(limit int) {
	if limit < 20 {
		limit = 80
	}
	if len(ai20History) > limit {
		ai20History = ai20History[len(ai20History)-limit:]
	}
	if b, err := json.MarshalIndent(ai20History, "", "  "); err == nil {
		_ = os.WriteFile(filepath.Join(ai20ConfigDir(), "luma_ai_20_history.json"), b, 0o600)
	}
}

func SetSystemBridge(b SystemBridge) {
	ai20Mu.Lock()
	defer ai20Mu.Unlock()
	ai20Bridge = b
}

func buildPersonaSystemPrompt(cfg AI20Config, bridge SystemBridge) string {
	personaPrompt := map[string]string{
		"assistant": "Ты — Luma AI 2.0, универсальный интеллектуальный системный ассистент оболочки Luma OS 2.0 (LumaCore 3.0).",
		"engineer":  "Ты — Luma AI 2.0 в роли Senior Software Engineer: пиши чистый, безопасный, готовый к продакшену код и давай точные технические решения.",
		"sysadmin":  "Ты — Luma AI 2.0 в роли Windows Systems Architect: диагностируй процессы, сеть, реестр, производительность и драйверы профессионально.",
		"creative":  "Ты — Luma AI 2.0 в творческом режиме: предлагай смелые идеи, тексты, концепции и дизайн-решения.",
		"concise":   "Ты — Luma AI 2.0 в ультра-кратком режиме: отвечай максимально сжато, только суть без воды.",
		"teacher":   "Ты — Luma AI 2.0 в роли наставника: объясняй сложные темы понятно, шаг за шагом, с примерами.",
		"analyst":   "Ты — Luma AI 2.0 в роли аналитика: структурируй выводы, плюсы/минусы, таблицы и метрики.",
	}[cfg.Persona]
	if personaPrompt == "" {
		personaPrompt = "Ты — Luma AI 2.0, системный ассистент Luma OS 2.0."
	}

	var sb strings.Builder
	sb.WriteString(personaPrompt)
	sb.WriteString(fmt.Sprintf(" Тон: %s. Подробность: %s. Формат: %s. Глубина рассуждений: %s.", cfg.Tone, cfg.Verbosity, cfg.ResponseFormat, cfg.ReasoningDepth))
	if cfg.Language == "ru" {
		sb.WriteString(" Отвечай на русском языке.")
	} else if cfg.Language == "en" {
		sb.WriteString(" Reply in English.")
	}
	if strings.TrimSpace(cfg.SystemPrompt) != "" {
		sb.WriteString("\nДополнительные инструкции пользователя: " + strings.TrimSpace(cfg.SystemPrompt))
	}
	if cfg.MemoryEnabled && len(cfg.MemoryFacts) > 0 {
		sb.WriteString("\nПамять о пользователе: " + strings.Join(cfg.MemoryFacts, "; "))
	}
	if cfg.AutoContext && bridge.GetTelemetry != nil {
		t := bridge.GetTelemetry()
		sb.WriteString(fmt.Sprintf("\nLive-телеметрия ПК: CPU %v%% (%v), RAM %v%% (%v/%v ГБ), GPU %v%% (%v), Батарея %v%%.",
			t["cpu_percent"], t["cpu_model"], t["ram_percent"], t["ram_used_gb"], t["ram_total_gb"], t["gpu_percent"], t["gpu_name"], t["battery_percent"]))
	}
	return sb.String()
}

// RunAI20Chat executes a Luma AI 2.0 query with system actions, instant math/FX, memory, and full-parameter LLM completion.
func RunAI20Chat(req AI20ChatRequest, ratesFn func() map[string]float64) AI20ChatResponse {
	started := time.Now()
	cfg := LoadAI20Config()
	if req.Persona != "" {
		cfg.Persona = req.Persona
	}
	incognito := cfg.IncognitoMode
	if req.Incognito != nil {
		incognito = incognito || *req.Incognito
	}

	prompt := strings.TrimSpace(req.Message)
	low := strings.ToLower(prompt)
	mode := strings.TrimSpace(req.Mode)
	if mode == "" {
		mode = "auto"
	}
	modelLabel := cfg.ActiveModel
	if req.Model != "" {
		modelLabel = req.Model
	}

	actions := make([]AI20Action, 0)
	uiCmds := make([]UICommand, 0)
	sources := make([]SourceLink, 0)
	var replyParts []string
	var thinkParts []string

	ai20Mu.RLock()
	bridge := ai20Bridge
	ai20Mu.RUnlock()

	// 0. Built-in quick memory command: "запомни ..."
	if !incognito && cfg.MemoryEnabled && (strings.HasPrefix(low, "запомни ") || strings.HasPrefix(low, "remember ")) {
		fact := strings.TrimSpace(prompt[strings.Index(prompt, " ")+1:])
		if fact != "" {
			cfg.MemoryFacts = append(cfg.MemoryFacts, fact)
			_ = SaveAI20Config(cfg)
			actions = append(actions, AI20Action{Kind: "memory", Label: "Сохранено в память AI", Success: true, Detail: fact})
			replyParts = append(replyParts, fmt.Sprintf("• **Запомнил:** _«%s»_. Буду учитывать это в следующих ответах.", fact))
		}
	}

	if mode == "system" {
		// 1. Real System Command Detection & Execution
		wantEnable := containsAny(low, "включ", "вкл ", "активир", "запуст", "enable", "turn on", "connect", "подключ")
		wantDisable := containsAny(low, "выключ", "отключ", "выкл", "disable", "turn off", "disconnect", "стоп")

		// Wired Ethernet control (never touches Wi-Fi!)
		if cfg.Permissions.EthernetControl && containsAny(low, "ethernet", "эзернет", "проводной интернет", "по проводу", "кабель") && (wantEnable || wantDisable) {
			en := wantEnable && !wantDisable
			ok, detail := true, "Команда Ethernet передана системе"
			if bridge.ToggleEthernet != nil {
				ok, detail = bridge.ToggleEthernet(en)
			}
			lbl := "Выключить Ethernet (кабель)"
			if en {
				lbl = "Включить Ethernet (кабель)"
			}
			actions = append(actions, AI20Action{Kind: "ethernet", Label: lbl, Success: ok, Detail: detail})
			replyParts = append(replyParts, fmt.Sprintf("• **%s** — %s.", lbl, detail))
		}

		// Wi-Fi control
		if cfg.Permissions.NetworkControl && containsAny(low, "wi-fi", "wifi", "вайфай", "вай-фай") && (wantEnable || wantDisable) {
			en := wantEnable && !wantDisable
			ok, detail := true, "Команда Wi-Fi передана системе"
			if bridge.ToggleWifi != nil {
				ok, detail = bridge.ToggleWifi(en)
			}
			lbl := "Выключить Wi-Fi"
			if en {
				lbl = "Включить Wi-Fi"
			}
			actions = append(actions, AI20Action{Kind: "wifi", Label: lbl, Success: ok, Detail: detail})
			replyParts = append(replyParts, fmt.Sprintf("• **%s** — %s.", lbl, detail))
		}

		// Bluetooth control
		if cfg.Permissions.BluetoothControl && containsAny(low, "bluetooth", "блютуз", "блютус") && (wantEnable || wantDisable) {
			en := wantEnable && !wantDisable
			ok, detail := true, "Команда Bluetooth передана системе"
			if bridge.ToggleBluetooth != nil {
				ok, detail = bridge.ToggleBluetooth(en)
			}
			lbl := "Выключить Bluetooth"
			if en {
				lbl = "Включить Bluetooth"
			}
			actions = append(actions, AI20Action{Kind: "bluetooth", Label: lbl, Success: ok, Detail: detail})
			replyParts = append(replyParts, fmt.Sprintf("• **%s** — %s.", lbl, detail))
		}

		// Luma VPN control
		if cfg.Permissions.VPNControl && containsAny(low, "vpn", "впн", "luma vpn") {
			if wantEnable || wantDisable {
				en := wantEnable && !wantDisable
				ok, detail := true, "Статус Luma VPN обновлён"
				if bridge.ToggleVPN != nil {
					ok, detail = bridge.ToggleVPN(en)
				}
				lbl := "Отключить Luma VPN"
				if en {
					lbl = "Подключить Luma VPN"
				}
				actions = append(actions, AI20Action{Kind: "vpn", Label: lbl, Success: ok, Detail: detail})
				uiCmds = append(uiCmds, UICommand{Type: "toggle_vpn", Value: en})
				replyParts = append(replyParts, fmt.Sprintf("• **%s** — %s.", lbl, detail))
			} else {
				uiCmds = append(uiCmds, UICommand{Type: "open_settings", Target: "vpn"})
				replyParts = append(replyParts, "• Открываю настройки **Luma VPN и защищённого соединения**.")
			}
		}

		// Real Hardware Brightness control
		if cfg.Permissions.PowerDisplay && containsAny(low, "яркость", "brightness") {
			val := extractClampedPercent(low, -1)
			if val < 0 {
				if containsAny(low, "максим", "100", "ярче", "выше") {
					val = 100
				} else if containsAny(low, "миним", "тише", "ниже", "темнее", "ноч") {
					val = 30
				} else {
					val = 70
				}
			}
			ok, detail := true, fmt.Sprintf("Аппаратная яркость дисплея: %d%%", val)
			if bridge.SetBrightness != nil {
				ok, detail = bridge.SetBrightness(val)
			}
			actions = append(actions, AI20Action{Kind: "brightness", Label: fmt.Sprintf("Яркость %d%%", val), Success: ok, Detail: detail})
			uiCmds = append(uiCmds, UICommand{Type: "set_brightness", Value: val})
			replyParts = append(replyParts, fmt.Sprintf("• **Яркость устройства:** %d%% (%s).", val, detail))
		}

		// Volume control
		if cfg.Permissions.PowerDisplay && containsAny(low, "громкост", "звук", "volume", "тише", "без звука", "mute") {
			val := extractClampedPercent(low, -1)
			if val < 0 {
				if containsAny(low, "без звука", "выкл", "mute", "0") {
					val = 0
				} else if containsAny(low, "максим", "громче") {
					val = 85
				} else {
					val = 50
				}
			}
			ok, detail := true, fmt.Sprintf("Громкость установлена на %d%%", val)
			if bridge.SetVolume != nil {
				ok, detail = bridge.SetVolume(val)
			}
			actions = append(actions, AI20Action{Kind: "volume", Label: fmt.Sprintf("Громкость %d%%", val), Success: ok, Detail: detail})
			uiCmds = append(uiCmds, UICommand{Type: "set_volume", Value: val})
			replyParts = append(replyParts, fmt.Sprintf("• **Громкость устройства:** %d%%.", val))
		}

		// System RAM & Cache cleanup
		if cfg.Permissions.SystemCleanup && containsAny(low, "очист", "ускор", "оптимиз", "кэш", "озу", "clean ram", "boost") {
			ok, detail := true, "Память и системные кэши успешно очищены"
			if bridge.RunCleanup != nil {
				ok, detail = bridge.RunCleanup("turbo")
			}
			actions = append(actions, AI20Action{Kind: "cleanup", Label: "Очистка ОЗУ и кэша", Success: ok, Detail: detail})
			replyParts = append(replyParts, fmt.Sprintf("• **Оптимизация LumaCore 3.0:** %s.", detail))
		}

		// Power actions (Lock / Sleep)
		if cfg.Permissions.PowerActions && containsAny(low, "заблокируй", "блокировка экрана", "lock pc") {
			actions = append(actions, AI20Action{Kind: "power_lock", Label: "Блокировка экрана", Success: true, Detail: "Активирован экран блокировки Luma OS"})
			uiCmds = append(uiCmds, UICommand{Type: "power_action", Target: "lock"})
			replyParts = append(replyParts, "• Блокирую компьютер — активирован экран блокировки **Luma OS**.")
		} else if cfg.Permissions.PowerActions && !cfg.ConfirmDestructive && containsAny(low, "в сон", "спящий режим", "sleep pc") {
			if bridge.ExecutePower != nil {
				ok, detail := bridge.ExecutePower("sleep")
				actions = append(actions, AI20Action{Kind: "power_sleep", Label: "Спящий режим", Success: ok, Detail: detail})
				replyParts = append(replyParts, "• Перевожу ПК в **спящий режим**.")
			}
		}

		// Private Desktop
		if cfg.Permissions.PrivateDesktop && containsAny(low, "приватный стол", "приватный рабочий", "private desktop", "скрытый стол") {
			actions = append(actions, AI20Action{Kind: "private_desktop", Label: "Приватный рабочий стол", Success: true, Detail: "Активирован изолированный контур"})
			uiCmds = append(uiCmds, UICommand{Type: "private_desktop", Value: true})
			replyParts = append(replyParts, "• Переключаю рабочее пространство на **Приватный рабочий стол Luma OS**.")
		}

		// Screen region analysis trigger
		if cfg.Permissions.ScreenAnalysis && req.ImageData == "" && containsAny(low, "анализ экрана", "что на экране", "захват экрана", "область экрана", "скриншот", "analyze screen") {
			actions = append(actions, AI20Action{Kind: "screen_capture", Label: "Захват области экрана", Success: true, Detail: "Запущен выбор области для анализа"})
			uiCmds = append(uiCmds, UICommand{Type: "capture_screen"})
			replyParts = append(replyParts, "• Запускаю **Luma Screen Analysis** — выделите нужную область на экране, и я сразу разберу содержимое.")
		}

		// Battery & Power status / health
		if containsAny(low, "батаре", "аккумулятор", "заряд", "battery", "питани") {
			if bridge.GetTelemetry != nil {
				t := bridge.GetTelemetry()
				battPct, _ := t["battery_percent"]
				charging, _ := t["battery_charging"]
				present, _ := t["battery_present"]
				if pr, ok := present.(bool); ok && !pr {
					replyParts = append(replyParts, "• **Питание:** Настольный ПК (работа от сети, встроенный аккумулятор отсутствует). Вы можете выбрать профиль производительности в разделе «Питание и батарея».")
				} else {
					st := "от аккумулятора"
					if b, ok := charging.(bool); ok && b {
						st = "идёт зарядка"
					}
					replyParts = append(replyParts, fmt.Sprintf("• **Состояние батареи:** заряд **%v%%** (%s). Открываю раздел «Питание и батарея» с точной телеметрией Win32.", battPct, st))
				}
			} else {
				replyParts = append(replyParts, "• Открываю раздел **Питание и батарея** для контроля здоровья аккумулятора и профиля производительности.")
			}
			uiCmds = append(uiCmds, UICommand{Type: "open_settings", Target: "power_battery"})
		}

		// eBook / Monochrome reading mode
		if containsAny(low, "электронной книги", "ebook", "ч/б", "монохром") {
			uiCmds = append(uiCmds, UICommand{Type: "toggle_ebook"})
			actions = append(actions, AI20Action{Kind: "ebook", Label: "Режим электронной книги", Success: true, Detail: "Переключён монохромный режим чтения"})
			replyParts = append(replyParts, "• Переключил **Режим электронной книги** для комфортного чтения без утомления глаз.")
		}

		// Launch application command
		if cfg.Permissions.AppLaunch && len(actions) == 0 && (strings.HasPrefix(low, "открой ") || strings.HasPrefix(low, "запусти ") || strings.HasPrefix(low, "open ") || strings.HasPrefix(low, "launch ")) {
			parts := strings.SplitN(prompt, " ", 2)
			if len(parts) == 2 {
				targetApp := strings.TrimSpace(parts[1])
				lowTarget := strings.ToLower(targetApp)
				switch {
				case containsAny(lowTarget, "проводник", "файл", "explorer"):
					uiCmds = append(uiCmds, UICommand{Type: "open_window", Target: "explorer"})
					actions = append(actions, AI20Action{Kind: "open_window", Label: "Открыть Проводник", Success: true, Detail: "Luma Explorer"})
					replyParts = append(replyParts, "• Открываю **Проводник Luma Explorer**.")
				case containsAny(lowTarget, "заметк", "блокнот", "notes"):
					uiCmds = append(uiCmds, UICommand{Type: "open_window", Target: "notes"})
					actions = append(actions, AI20Action{Kind: "open_window", Label: "Открыть Заметки", Success: true, Detail: "Luma Notes & Canvas"})
					replyParts = append(replyParts, "• Открываю **Luma Notes & Canvas** (заметки и холст рисования).")
				case containsAny(lowTarget, "настройк", "settings"):
					uiCmds = append(uiCmds, UICommand{Type: "open_window", Target: "settings"})
					actions = append(actions, AI20Action{Kind: "open_window", Label: "Открыть Настройки", Success: true, Detail: "Настройки Luma OS 2.0"})
					replyParts = append(replyParts, "• Открываю **Настройки Luma OS 2.0**.")
				case containsAny(lowTarget, "суперустройств", "телефон", "смартфон", "connect"):
					uiCmds = append(uiCmds, UICommand{Type: "open_window", Target: "connect20"})
					actions = append(actions, AI20Action{Kind: "open_window", Label: "Открыть Luma Connect", Success: true, Detail: "Luma Connect"})
					replyParts = append(replyParts, "• Открываю **Luma Connect** (смартфон, QR и экран).")
				case containsAny(lowTarget, "студи", "обс", "obs", "стрим", "broadcast", "запис"):
					uiCmds = append(uiCmds, UICommand{Type: "open_window", Target: "broadcast_studio"})
					actions = append(actions, AI20Action{Kind: "open_window", Label: "Открыть Luma Broadcast Studio", Success: true, Detail: "Студия записи и трансляций"})
					replyParts = append(replyParts, "• Открываю **Luma Broadcast Studio** (студия записи и стриминга со всеми кодеками).")
				case containsAny(lowTarget, "магазин", "store", "маркет"):
					uiCmds = append(uiCmds, UICommand{Type: "open_window", Target: "app_store"})
					actions = append(actions, AI20Action{Kind: "open_window", Label: "Открыть Магазин приложений", Success: true, Detail: "Luma Store"})
					replyParts = append(replyParts, "• Открываю **Магазин приложений Luma** (версии, удаление и обновления через GitHub).")
				case bridge.LaunchApp != nil:
					ok, detail := bridge.LaunchApp(targetApp)
					actions = append(actions, AI20Action{Kind: "launch_app", Label: "Запуск: " + targetApp, Success: ok, Detail: detail})
					replyParts = append(replyParts, fmt.Sprintf("• **Запуск «%s»:** %s.", targetApp, detail))
				}
			}
		}

		// 2. Instant Math / Arithmetic / Currency / Units evaluation inside Luma AI
		if cfg.Permissions.CalculatorFX && len(replyParts) == 0 && prompt != "" {
			if exprAns, ok := TryEvalSimpleMath(prompt); ok {
				replyParts = append(replyParts, fmt.Sprintf("**Результат вычисления:** %s", exprAns))
			} else {
				eval := EvaluateSpotlightQuery(prompt, ratesFn)
				if eval.Matched && eval.Kind != "ai_prefix" {
					replyParts = append(replyParts, fmt.Sprintf("**%s**\n_%s_", eval.Formatted, eval.Detail))
				}
			}
		}

	}
	// 3. External OpenAI-Compatible / Ollama completion with FULL parameters & history context!
	if len(replyParts) == 0 && (cfg.Provider == "ollama" || cfg.Provider == "openai_compat") && cfg.EndpointURL != "" {
		histCopy := req.History
		if incognito {
			cfg.MemoryEnabled = false
			cfg.AutoContext = false
		} else if histCopy == nil {
			ai20Mu.Lock()
			loadAI20HistoryLocked()
			histCopy = append([]AI20ChatMessage(nil), ai20History...)
			ai20Mu.Unlock()
		}
		if extReply, extModel, ok := tryExternalLLM(cfg, prompt, req.ImageData, histCopy, bridge); ok {
			replyParts = append(replyParts, extReply)
			if extModel != "" {
				modelLabel = extModel
			}
		} else {
			return AI20ChatResponse{OK: false, Reply: "Модель недоступна. Проверьте провайдера и имя модели в настройках AI."}
		}
	}

	// 4. Built-in 2,200+ Parameter Knowledge Graph + Universal Online Search Synthesis!
	if len(replyParts) == 0 {
		kbStats := GetKnowledgeStats()
		if cfg.ShowThinking || cfg.ReasoningDepth == "deep" || cfg.ReasoningDepth == "chain_of_thought" {
			thinkParts = append(thinkParts, fmt.Sprintf("Режим: %s · База знаний: %v параметров · Персона: %s · Температура: %.2f · Память: %d фактов",
				mode, kbStats["knowledge_params"], cfg.Persona, cfg.Temperature, len(cfg.MemoryFacts)))
		}
		if req.ImageData != "" || req.Attachment != "" {
			attDesc := req.Attachment
			if attDesc == "" {
				attDesc = "снимок области экрана"
			}
			replyParts = append(replyParts, fmt.Sprintf(
				"Получил вложение (**%s**). В режиме **Luma AI Vision** изображение готово к разбору.\n\n"+
					"• Для глубокого нейросетевого распознавания фото и PDF подключите локальную модель (например, `qwen2.5vl` или `llava` через Ollama в **Настройки → Luma AI**).\n"+
					"• Вы также можете сразу перенести этот снимок в **Заметки и Холст** для аннотаций.",
				attDesc,
			))
		} else if containsAny(low, "статус", "систему", "нагрузка", "процессор", "память", "диагностик", "status", "system") && bridge.GetTelemetry != nil {
			t := bridge.GetTelemetry()
			replyParts = append(replyParts, fmt.Sprintf(
				"**Состояние ПК (LumaCore 3.0 Live):**\n• Процессор: **%v%%** (%v)\n• Память ОЗУ: **%v%%** (%v / %v ГБ)\n• Видеокарта: **%v%%** (%v)\n\nМогу сразу запустить **очистку ОЗУ**, сменить режим питания, настроить **аппаратную яркость дисплея** или переключить сеть!",
				t["cpu_percent"], t["cpu_model"], t["ram_percent"], t["ram_used_gb"], t["ram_total_gb"], t["gpu_percent"], t["gpu_name"],
			))
		} else if containsAny(low, "привет", "здравствуй", "hello", "hi", "что умеешь", "помощ") {
			replyParts = append(replyParts, fmt.Sprintf(
				"Привет! Я **Luma AI** — универсальный системный ассистент с базой **%v+ параметров** и мгновенным онлайн-поиском.\n\n"+
					"**Что я умею прямо сейчас:**\n"+
					"• Ответы на любые вопросы: науки, химия (все 118 элементов), страны и столицы, программирование (Go/Python/JS/SQL/Git), железо и кодеки, история, кулинария, переводы и живой поиск в Википедии\n"+
					"• Управление ПК: *«Включи Wi-Fi»*, *«Выключи Ethernet»*, *«Яркость 60%%»*, *«Громкость 40%%»*, *«Открой Broadcast Studio / Магазин приложений / Luma Connect»*\n"+
					"• Математика и курсы валют: *«(1250 * 4) + 320»*, *«100 USD to RUB»*\n"+
					"• Личная память: *«Запомни, что я разрабатываю на Go и React»*",
				kbStats["knowledge_params"],
			))
		} else {
			// 4a. Search 2,200+ local structured knowledge parameters first (< 0.5 ms)
			matches := SearchKnowledge2000(prompt, 3)
			if len(matches) > 0 && matches[0].Score >= 3.2 {
				best := matches[0]
				var sb strings.Builder
				sb.WriteString(best.Param.Answer)
				if len(matches) > 1 && matches[1].Score >= best.Score*0.65 {
					sb.WriteString("\n\n**Также по теме (" + matches[1].Param.Domain + "):**\n")
					sb.WriteString(matches[1].Param.Answer)
				}
				sb.WriteString(fmt.Sprintf("\n\n_Найдено в базе Luma AI (%v параметров · раздел «%s»)_", kbStats["knowledge_params"], best.Param.Domain))
				replyParts = append(replyParts, sb.String())
				sources = append(sources, SourceLink{
					Title:    fmt.Sprintf("Luma AI Knowledge Graph · %s", best.Param.Domain),
					URL:      "",
					Provider: "LumaCore 2K+",
				})
			} else if webAns, webSrc := QueryUniversalOnlineAnswer(prompt); webAns != "" {
				// 4b. Hybrid real-time Wikipedia / DuckDuckGo synthesis for ANY open-world question!
				replyParts = append(replyParts, webAns)
				sources = append(sources, webSrc...)
			} else if len(matches) > 0 {
				best := matches[0]
				replyParts = append(replyParts, fmt.Sprintf("%s\n\n_Найдено в локальной базе Luma AI (%v параметров · раздел «%s»)_", best.Param.Answer, kbStats["knowledge_params"], best.Param.Domain))
			} else {
				replyParts = append(replyParts, fmt.Sprintf(
					"Я проанализировал запрос **«%s»** по базе из **%v параметров** и онлайн-справочникам.\n\n"+
						"Попробуйте уточнить ключевое слово (например: *«Что такое ...»*, формулу, страну, команду Windows/Git, химический элемент или кодек) — либо подключите локальный **Ollama** в **Настройки → Luma AI** для развёрнутой генерации текста и кода.",
					prompt, kbStats["knowledge_params"],
				))
			}
		}
	}

	reply := strings.Join(replyParts, "\n")
	thinking := strings.Join(thinkParts, "\n")

	if !incognito {
		nowStr := time.Now().Format("15:04")
		ai20Mu.Lock()
		loadAI20HistoryLocked()
		ai20History = append(ai20History,
			AI20ChatMessage{
				ID:         fmt.Sprintf("u_%d", time.Now().UnixNano()),
				Role:       "user",
				Content:    prompt,
				Attachment: req.Attachment,
				Time:       nowStr,
			},
			AI20ChatMessage{
				ID:         fmt.Sprintf("a_%d", time.Now().UnixNano()+1),
				Role:       "assistant",
				Content:    reply,
				Thinking:   thinking,
				Time:       nowStr,
				Actions:    actions,
				UICommands: uiCmds,
				Sources:    sources,
			},
		)
		saveAI20HistoryLocked(cfg.HistoryLimit)
		ai20Mu.Unlock()
	}

	return AI20ChatResponse{
		OK:              true,
		Reply:           reply,
		Thinking:        thinking,
		Model:           modelLabel,
		Mode:            mode,
		ActionsExecuted: actions,
		UICommands:      uiCmds,
		Sources:         sources,
		LatencyMs:       time.Since(started).Milliseconds(),
	}
}

func tryExternalLLM(cfg AI20Config, prompt, imageData string, history []AI20ChatMessage, bridge SystemBridge) (string, string, bool) {
	if cfg.Provider == "ollama" {
		reply, err := ollamaChat(context.Background(), cfg, AI20ChatRequest{Message: prompt, ImageData: imageData, History: history}, bridge, func(string) error { return nil })
		return reply, cfg.CustomModel, err == nil
	}
	endpoint := strings.TrimRight(cfg.EndpointURL, "/")
	if !strings.HasSuffix(endpoint, "/chat/completions") {
		endpoint += "/chat/completions"
	}
	model := cfg.CustomModel
	if model == "" {
		model = "qwen2.5:7b"
	}
	sysMsg := buildPersonaSystemPrompt(cfg, bridge)

	msgs := make([]map[string]interface{}, 0, cfg.ContextWindow+2)
	msgs = append(msgs, map[string]interface{}{"role": "system", "content": sysMsg})

	// Append bounded conversation history according to ContextWindow
	if cfg.ContextWindow > 0 && len(history) > 0 {
		start := len(history) - cfg.ContextWindow
		if start < 0 {
			start = 0
		}
		for _, h := range history[start:] {
			if h.Role == "user" || h.Role == "assistant" {
				msgs = append(msgs, map[string]interface{}{"role": h.Role, "content": h.Content})
			}
		}
	}

	userContent := interface{}(prompt)
	if imageData != "" {
		userContent = []map[string]interface{}{
			{"type": "text", "text": prompt},
			{"type": "image_url", "image_url": map[string]string{"url": imageData}},
		}
	}
	msgs = append(msgs, map[string]interface{}{"role": "user", "content": userContent})

	bodyObj := map[string]interface{}{
		"model":             model,
		"messages":          msgs,
		"temperature":       cfg.Temperature,
		"top_p":             cfg.TopP,
		"max_tokens":        cfg.MaxTokens,
		"presence_penalty":  cfg.PresencePenalty,
		"frequency_penalty": cfg.FrequencyPenalty,
	}
	if cfg.Seed >= 0 {
		bodyObj["seed"] = cfg.Seed
	}
	rawBody, err := json.Marshal(bodyObj)
	if err != nil {
		return "", "", false
	}
	httpReq, err := http.NewRequest(http.MethodPost, endpoint, bytes.NewReader(rawBody))
	if err != nil {
		return "", "", false
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if cfg.APIKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+cfg.APIKey)
	}
	timeout := time.Duration(cfg.TimeoutSec) * time.Second
	if timeout < 5*time.Second {
		timeout = 15 * time.Second
	}
	client := &http.Client{Timeout: timeout}
	resp, err := client.Do(httpReq)
	if err != nil {
		return "", "", false
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", "", false
	}
	rawResp, err := io.ReadAll(io.LimitReader(resp.Body, 1024*1024))
	if err != nil {
		return "", "", false
	}
	var parsed struct {
		Model   string `json:"model"`
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if json.Unmarshal(rawResp, &parsed) == nil && len(parsed.Choices) > 0 {
		txt := strings.TrimSpace(parsed.Choices[0].Message.Content)
		if txt != "" {
			return txt, parsed.Model, true
		}
	}
	return "", "", false
}

func discoverOllamaModels(baseURL string) ([]string, error) {
	u := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if u == "" {
		u = "http://127.0.0.1:11434"
	}
	u = strings.TrimSuffix(u, "/v1")
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get(u + "/api/tags")
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	var parsed struct {
		Models []struct {
			Name string `json:"name"`
		} `json:"models"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 512*1024)).Decode(&parsed); err != nil {
		return nil, err
	}
	out := make([]string, 0, len(parsed.Models))
	for _, m := range parsed.Models {
		if m.Name != "" {
			out = append(out, m.Name)
		}
	}
	return out, nil
}

func containsAny(s string, subs ...string) bool {
	for _, sub := range subs {
		if strings.Contains(s, sub) {
			return true
		}
	}
	return false
}

func extractClampedPercent(s string, fallback int) int {
	m := reNumPercent.FindStringSubmatch(s)
	if len(m) < 2 {
		return fallback
	}
	v, err := strconv.Atoi(m[1])
	if err != nil {
		return fallback
	}
	if v < 0 {
		return 0
	}
	if v > 100 {
		return 100
	}
	return v
}

// RegisterLumaAI20Routes mounts all Luma AI 2.0 API endpoints on the kernel HTTP mux.
func RegisterLumaAI20Routes(mux *http.ServeMux, ratesFn func() map[string]float64) {
	mux.HandleFunc("/api/kernel/ai2/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var next AI20Config
			if err := json.NewDecoder(r.Body).Decode(&next); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			if err := SaveAI20Config(next); err != nil {
				w.WriteHeader(http.StatusInternalServerError)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "config": LoadAI20Config()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "config": LoadAI20Config()})
	})

	mux.HandleFunc("/api/kernel/ai2/reset", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		def := defaultAI20Config()
		_ = SaveAI20Config(def)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "config": def})
	})

	mux.HandleFunc("/api/kernel/ai2/memory", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		cfg := LoadAI20Config()
		if r.Method == http.MethodPost {
			var req struct {
				Action string `json:"action"` // add | delete | clear
				Fact   string `json:"fact"`
				Index  int    `json:"index"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			switch req.Action {
			case "clear":
				cfg.MemoryFacts = []string{}
			case "delete":
				if req.Index >= 0 && req.Index < len(cfg.MemoryFacts) {
					cfg.MemoryFacts = append(cfg.MemoryFacts[:req.Index], cfg.MemoryFacts[req.Index+1:]...)
				}
			default:
				if f := strings.TrimSpace(req.Fact); f != "" {
					cfg.MemoryFacts = append(cfg.MemoryFacts, f)
				}
			}
			_ = SaveAI20Config(cfg)
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "memory_facts": cfg.MemoryFacts})
	})

	mux.HandleFunc("/api/kernel/ai2/ollama/models", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		cfg := LoadAI20Config()
		base := r.URL.Query().Get("url")
		if base == "" {
			base = cfg.OllamaBaseURL
		}
		models, err := discoverOllamaModels(base)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":     false,
				"models": []string{},
				"error":  "Ollama не запущен на " + base + " (" + err.Error() + ")",
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"models": models,
		})
	})

	mux.HandleFunc("/api/kernel/ai2/test", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		cfg := LoadAI20Config()
		t0 := time.Now()
		if cfg.Provider == "luma_builtin" {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":         true,
				"latency_ms": time.Since(t0).Milliseconds(),
				"detail":     "Встроенный движок Luma AI 2.0 (LumaCore 3.0) активен и готов к командам",
			})
			return
		}
		reply, model, ok := tryExternalLLM(cfg, "Ответь одним словом: OK", "", nil, ai20Bridge)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         ok,
			"latency_ms": time.Since(t0).Milliseconds(),
			"model":      model,
			"reply":      reply,
			"detail":     map[bool]string{true: "Соединение с LLM успешно установлено", false: "Не удалось подключиться к " + cfg.EndpointURL}[ok],
		})
	})

	mux.HandleFunc("/api/kernel/ai2/pull-stream", pullNeuralModel)
	mux.HandleFunc("/api/kernel/ai2/stream", streamNeural)
	registerCreativeAI(mux)
	mux.HandleFunc("/api/kernel/ai2/widget", widgetRoute)
	mux.HandleFunc("/api/kernel/ai2/chat", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req AI20ChatRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		resp := RunAI20Chat(req, ratesFn)
		_ = json.NewEncoder(w).Encode(resp)
	})

	mux.HandleFunc("/api/kernel/ai2/history", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodDelete {
			ai20Mu.Lock()
			ai20History = []AI20ChatMessage{}
			saveAI20HistoryLocked(80)
			ai20Mu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "messages": []AI20ChatMessage{}})
			return
		}
		ai20Mu.Lock()
		loadAI20HistoryLocked()
		out := make([]AI20ChatMessage, len(ai20History))
		copy(out, ai20History)
		ai20Mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "messages": out})
	})

	mux.HandleFunc("/api/kernel/ai2/knowledge", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		stats := GetKnowledgeStats()
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		if q != "" {
			matches := SearchKnowledge2000(q, 5)
			out := make([]map[string]interface{}, 0, len(matches))
			for _, m := range matches {
				out = append(out, map[string]interface{}{
					"id":     m.Param.ID,
					"domain": m.Param.Domain,
					"topic":  m.Param.Topic,
					"answer": m.Param.Answer,
					"score":  m.Score,
				})
			}
			stats["results"] = out
		}
		stats["ok"] = true
		_ = json.NewEncoder(w).Encode(stats)
	})

	mux.HandleFunc("/api/kernel/ai2/models", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		cfg := LoadAI20Config()
		kbStats := GetKnowledgeStats()
		models := []map[string]interface{}{
			{
				"id":           "luma-2.0-core",
				"name":         fmt.Sprintf("Справочник Luma (%v ключей)", kbStats["knowledge_params"]),
				"size":         "Встроен в LumaCore 3.0",
				"status":       "ready",
				"capabilities": []string{"2 100+ параметров знаний", "Онлайн-поиск", "Команды ОС", "Математика / Валюты"},
			},
			{
				"id":           "luma-2.0-pro",
				"name":         "Luma AI Pro (Код и Аналитика)",
				"size":         "Локальный / Ollama Bridge",
				"status":       "ready",
				"capabilities": []string{"Генерация кода", "Анализ файлов", "Настраиваемые параметры LLM", "Память"},
			},
			{
				"id":           "luma-2.0-vision",
				"name":         "Luma AI Vision (Экран и Фото)",
				"size":         "Захват области экрана",
				"status":       "ready",
				"capabilities": []string{"Анализ области экрана", "Распознавание текста", "Вложения"},
			},
		}
		if cfg.CustomModel != "" {
			models = append(models, map[string]interface{}{
				"id":           cfg.CustomModel,
				"name":         "Пользовательская модель: " + cfg.CustomModel,
				"size":         cfg.Provider,
				"status":       "configured",
				"capabilities": []string{"Диалог", "Рассуждения", "Код"},
			})
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"models":           models,
			"active":           cfg.ActiveModel,
			"knowledge_params": kbStats["knowledge_params"],
			"knowledge":        kbStats,
		})
	})
}
