package core

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/ai"
)

// ==================== LUMA OS 2.1.0: LUMA VOICE ASSISTANT ====================
// Native voice assistant with wake-word config, RU+EN OS command execution,
// Windows SAPI5 TTS fallback, and instant Luma AI 2.0 Q&A integration (2,100+ params).

type VoiceConfig struct {
	Enabled         bool    `json:"enabled"`
	WakeWordEnabled bool    `json:"wake_word_enabled"`
	WakePhrase      string  `json:"wake_phrase"`
	Language        string  `json:"language"` // ru-RU | en-US
	TTSEnabled      bool    `json:"tts_enabled"`
	TTSRate         float64 `json:"tts_rate"`
	Hotkey          string  `json:"hotkey"` // Alt+V
}

type VoiceAction struct {
	Type  string      `json:"type"` // open_window | open_url | open_circlex | start_timer | set_volume | restore_taskbar | media | none
	Value interface{} `json:"value,omitempty"`
	Label string      `json:"label,omitempty"`
}

var (
	voiceCfgMu     sync.RWMutex
	voiceCfgLoaded bool
	voiceCfg       VoiceConfig
	reVoiceNumber  = regexp.MustCompile(`\d{1,3}`)
)

func voiceConfigPath() string {
	return filepath.Join(resolveEternalLumaDir(), "voice_config.json")
}

func defaultVoiceConfig() VoiceConfig {
	return VoiceConfig{
		Enabled:         true,
		WakeWordEnabled: false,
		WakePhrase:      "привет лума",
		Language:        "ru-RU",
		TTSEnabled:      true,
		TTSRate:         1.0,
		Hotkey:          "Alt+V",
	}
}

func LoadVoiceConfig() VoiceConfig {
	voiceCfgMu.Lock()
	defer voiceCfgMu.Unlock()
	if voiceCfgLoaded {
		return voiceCfg
	}
	voiceCfgLoaded = true
	voiceCfg = defaultVoiceConfig()
	if raw, err := os.ReadFile(voiceConfigPath()); err == nil && len(raw) > 2 {
		var parsed VoiceConfig
		if json.Unmarshal(raw, &parsed) == nil {
			if strings.TrimSpace(parsed.WakePhrase) != "" {
				voiceCfg.WakePhrase = strings.TrimSpace(parsed.WakePhrase)
			}
			if strings.TrimSpace(parsed.Language) != "" {
				voiceCfg.Language = strings.TrimSpace(parsed.Language)
			}
			if parsed.TTSRate >= 0.5 && parsed.TTSRate <= 2.0 {
				voiceCfg.TTSRate = parsed.TTSRate
			}
			if strings.TrimSpace(parsed.Hotkey) != "" {
				voiceCfg.Hotkey = strings.TrimSpace(parsed.Hotkey)
			}
			voiceCfg.Enabled = parsed.Enabled
			voiceCfg.WakeWordEnabled = parsed.WakeWordEnabled
			voiceCfg.TTSEnabled = parsed.TTSEnabled
		}
	}
	return voiceCfg
}

func SaveVoiceConfig(cfg VoiceConfig) VoiceConfig {
	voiceCfgMu.Lock()
	defer voiceCfgMu.Unlock()
	def := defaultVoiceConfig()
	if strings.TrimSpace(cfg.WakePhrase) == "" {
		cfg.WakePhrase = def.WakePhrase
	}
	if strings.TrimSpace(cfg.Language) == "" {
		cfg.Language = def.Language
	}
	if cfg.TTSRate < 0.5 || cfg.TTSRate > 2.0 {
		cfg.TTSRate = def.TTSRate
	}
	if strings.TrimSpace(cfg.Hotkey) == "" {
		cfg.Hotkey = def.Hotkey
	}
	voiceCfg = cfg
	voiceCfgLoaded = true
	if raw, err := json.MarshalIndent(cfg, "", "  "); err == nil {
		_ = os.WriteFile(voiceConfigPath(), raw, 0o600)
	}
	return cfg
}

func containsAny(s string, terms ...string) bool {
	for _, t := range terms {
		if strings.Contains(s, t) {
			return true
		}
	}
	return false
}

func executeVoiceCommand(rawText string, kernel *LumaKernel) map[string]interface{} {
	text := strings.TrimSpace(rawText)
	low := strings.ToLower(text)
	// Strip wake phrase prefix if present
	for _, wake := range []string{"привет лума", "слушай лума", "окей лума", "hey luma", "ok luma"} {
		if strings.HasPrefix(low, wake) {
			low = strings.TrimSpace(strings.TrimLeft(strings.TrimPrefix(low, wake), ",.! "))
			text = strings.TrimSpace(text)
		}
	}

	if low == "" {
		return map[string]interface{}{
			"ok":     true,
			"intent": "greeting",
			"reply":  "Я слушаю! Скажите команду, например: «открой браузер», «громкость 50» или задайте любой вопрос.",
			"action": VoiceAction{Type: "none"},
		}
	}

	// 1. Taskbar emergency restore
	if containsAny(low, "восстанови панель", "верни панель", "панель задач пропала", "restore taskbar") {
		restoreWindowsShell()
		return map[string]interface{}{
			"ok":     true,
			"intent": "restore_taskbar",
			"reply":  "Панель задач Windows восстановлена и отображена.",
			"action": VoiceAction{Type: "restore_taskbar", Label: "Панель задач восстановлена"},
		}
	}

	// 2. CircleX Search / Screen Search
	if containsAny(low, "circle to search", "circlex", "обведи экран", "поиск по экрану", "лупа экрана", "что на экране") {
		return map[string]interface{}{
			"ok":     true,
			"intent": "open_circlex",
			"reply":  "Открываю CircleX Search — обведите нужную область на экране.",
			"action": VoiceAction{Type: "open_circlex", Label: "CircleX Search"},
		}
	}

	// 3. Volume controls
	if containsAny(low, "выключи звук", "без звука", "заглуши", "mute") {
		_ = kernel.probe.SetAudioVolume(0, true)
		return map[string]interface{}{
			"ok":     true,
			"intent": "volume_mute",
			"reply":  "Звук выключен.",
			"action": VoiceAction{Type: "set_volume", Value: 0, Label: "Без звука"},
		}
	}
	if containsAny(low, "громкость", "звук на", "volume") {
		if m := reVoiceNumber.FindString(low); m != "" {
			pct, _ := strconv.Atoi(m)
			if pct > 100 {
				pct = 100
			}
			_ = kernel.probe.SetAudioVolume(pct, pct == 0)
			return map[string]interface{}{
				"ok":     true,
				"intent": "volume_set",
				"reply":  fmt.Sprintf("Громкость установлена на %d%%.", pct),
				"action": VoiceAction{Type: "set_volume", Value: pct, Label: fmt.Sprintf("Громкость %d%%", pct)},
			}
		}
	}
	if containsAny(low, "громче", "прибавь звук", "volume up") {
		return map[string]interface{}{
			"ok":     true,
			"intent": "volume_up",
			"reply":  "Делаю громче на 10%.",
			"action": VoiceAction{Type: "volume_delta", Value: 10, Label: "+10% громкости"},
		}
	}
	if containsAny(low, "тише", "убавь звук", "volume down") {
		return map[string]interface{}{
			"ok":     true,
			"intent": "volume_down",
			"reply":  "Делаю тише на 10%.",
			"action": VoiceAction{Type: "volume_delta", Value: -10, Label: "-10% громкости"},
		}
	}

	// 4. Media controls
	if containsAny(low, "следующий трек", "дальше песню", "next track", "skip") {
		_, _ = kernel.probe.ControlMedia("next")
		return map[string]interface{}{
			"ok":     true,
			"intent": "media_next",
			"reply":  "Переключаю на следующий трек.",
			"action": VoiceAction{Type: "media", Value: "next", Label: "Следующий трек"},
		}
	}
	if containsAny(low, "предыдущий трек", "прошлый трек", "previous track") {
		_, _ = kernel.probe.ControlMedia("prev")
		return map[string]interface{}{
			"ok":     true,
			"intent": "media_prev",
			"reply":  "Возвращаю предыдущий трек.",
			"action": VoiceAction{Type: "media", Value: "prev", Label: "Предыдущий трек"},
		}
	}
	if containsAny(low, "пауза", "поставь на паузу", "продолжи музыку", "включи музыку", "play", "pause") {
		_, _ = kernel.probe.ControlMedia("play_pause")
		return map[string]interface{}{
			"ok":     true,
			"intent": "media_toggle",
			"reply":  "Переключаю воспроизведение музыки.",
			"action": VoiceAction{Type: "media", Value: "play_pause", Label: "Пауза / Плей"},
		}
	}

	// 5. Timers
	if containsAny(low, "таймер", "timer") {
		mins := 5
		if m := reVoiceNumber.FindString(low); m != "" {
			if n, err := strconv.Atoi(m); err == nil && n > 0 && n <= 180 {
				mins = n
			}
		}
		return map[string]interface{}{
			"ok":     true,
			"intent": "start_timer",
			"reply":  fmt.Sprintf("Запускаю таймер на %d мин.", mins),
			"action": VoiceAction{Type: "start_timer", Value: mins * 60, Label: fmt.Sprintf("Таймер %d мин", mins)},
		}
	}

	// 6. Web sites & search
	siteMap := []struct {
		keys  []string
		label string
		url   string
	}{
		{[]string{"youtube", "ютуб", "ютюб"}, "YouTube", "https://www.youtube.com"},
		{[]string{"github", "гитхаб"}, "GitHub", "https://github.com/Tveexty/L_H-3.0"},
		{[]string{"википеди", "wikipedia"}, "Википедия", "https://ru.wikipedia.org"},
		{[]string{"telegram", "телеграм"}, "Telegram Web", "https://web.telegram.org"},
		{[]string{"яндекс", "yandex"}, "Яндекс", "https://ya.ru"},
		{[]string{"google", "гугл"}, "Google", "https://www.google.com"},
	}
	if containsAny(low, "открой", "запусти", "перейди", "open") {
		for _, s := range siteMap {
			if containsAny(low, s.keys...) {
				return map[string]interface{}{
					"ok":     true,
					"intent": "open_url",
					"reply":  fmt.Sprintf("Открываю %s в Luma Browser.", s.label),
					"action": VoiceAction{Type: "open_url", Value: s.url, Label: s.label},
				}
			}
		}
	}

	for _, prefix := range []string{"найди в интернете ", "поищи в интернете ", "погугли ", "найди ", "search for ", "google "} {
		if idx := strings.Index(low, prefix); idx != -1 {
			q := strings.TrimSpace(text[idx+len(prefix):])
			if q == "" {
				q = strings.TrimSpace(strings.TrimPrefix(low, prefix))
			}
			if q != "" {
				searchURL := "https://html.duckduckgo.com/html/?q=" + url.QueryEscape(q)
				return map[string]interface{}{
					"ok":     true,
					"intent": "web_search",
					"reply":  fmt.Sprintf("Ищу «%s» в Luma Browser.", q),
					"action": VoiceAction{Type: "open_url", Value: searchURL, Label: "Поиск: " + q},
				}
			}
		}
	}

	// 7. Launch Luma OS apps
	appMap := []struct {
		keys  []string
		winID string
		label string
	}{
		{[]string{"браузер", "browser", "интернет"}, "luma_browser", "Luma Browser"},
		{[]string{"настройк", "параметр", "settings"}, "settings", "Настройки"},
		{[]string{"магазин", "store", "app store"}, "app_store", "Магазин приложений Luma"},
		{[]string{"проводник", "файлы", "explorer", "files"}, "explorer", "Проводник"},
		{[]string{"терминал", "консоль", "terminal"}, "terminal", "Терминал"},
		{[]string{"калькулятор", "calculator"}, "calculator", "Калькулятор"},
		{[]string{"заметк", "блокнот", "notes"}, "notes", "Заметки"},
		{[]string{"календар", "calendar"}, "calendar", "Календарь"},
		{[]string{"диспетчер задач", "процесс", "task manager"}, "taskmgr", "Диспетчер задач"},
		{[]string{"broadcast", "бродкаст", "обс", "obs", "стрим"}, "broadcast_studio", "Luma Broadcast Studio"},
		{[]string{"cut studio", "видеоредактор", "монтаж"}, "cut_studio", "Luma Cut Studio"},
		{[]string{"code studio", "редактор кода", "ide"}, "code_studio", "Luma Code Studio"},
		{[]string{"connect", "коннект", "телефон"}, "superdevice", "Luma Connect"},
		{[]string{"vpn", "впн"}, "settings_vpn", "Luma VPN"},
		{[]string{"корзин", "trash"}, "trash", "Корзина"},
	}
	if containsAny(low, "открой", "запусти", "включи", "покажи", "open", "launch") {
		for _, a := range appMap {
			if containsAny(low, a.keys...) {
				return map[string]interface{}{
					"ok":     true,
					"intent": "open_window",
					"reply":  fmt.Sprintf("Открываю %s.", a.label),
					"action": VoiceAction{Type: "open_window", Value: a.winID, Label: a.label},
				}
			}
		}
	}

	// 8. Time & System status
	if containsAny(low, "который час", "сколько времени", "текущее время", "what time") {
		now := time.Now().Format("15:04")
		return map[string]interface{}{
			"ok":     true,
			"intent": "time",
			"reply":  fmt.Sprintf("Сейчас %s.", now),
			"action": VoiceAction{Type: "none"},
		}
	}
	if containsAny(low, "состояние пк", "статус систем", "сколько оперативк", "загрузка cpu", "заряд батаре", "system status") {
		snap := kernel.SystemSnapshot()
		bat := ""
		if snap.BatteryPresent {
			bat = fmt.Sprintf(" Заряд батареи: %d%%.", snap.BatteryPercent)
		}
		reply := fmt.Sprintf("CPU: %d%%. Память RAM: %.1f из %.1f ГБ (%d%%).%s", snap.CPUPercent, snap.RAMUsedGB, snap.RAMTotalGB, snap.RAMPercent, bat)
		return map[string]interface{}{
			"ok":     true,
			"intent": "system_status",
			"reply":  reply,
			"action": VoiceAction{Type: "none"},
		}
	}

	// 9. Fallback: Ask Luma AI 2.0 (2,100+ parameters, instant answer)
	aiResp := ai.RunAI20Chat(ai.AI20ChatRequest{
		Message: text,
		Mode:    "assistant",
	}, getCachedCurrencyRates)
	reply := strings.TrimSpace(aiResp.Reply)
	if reply == "" {
		reply = "Команда получена, но я не нашёл подходящего действия. Попробуйте спросить иначе или открыть Luma AI."
	}
	return map[string]interface{}{
		"ok":     true,
		"intent": "ai_answer",
		"reply":  reply,
		"action": VoiceAction{Type: "none"},
	}
}

func registerLumaVoiceRoutes(mux *http.ServeMux, kernel *LumaKernel) {
	mux.HandleFunc("/api/kernel/voice/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req VoiceConfig
			if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			saved := SaveVoiceConfig(req)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "config": saved})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "config": LoadVoiceConfig()})
	})

	mux.HandleFunc("/api/kernel/voice/command", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Text string `json:"text"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(executeVoiceCommand(req.Text, kernel))
	})

	mux.HandleFunc("/api/kernel/voice/speak", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Text string `json:"text"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		ok := speakNativeTextAsync(req.Text)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "native_tts": ok})
	})
}
