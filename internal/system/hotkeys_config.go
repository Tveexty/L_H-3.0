package system

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sync"
)

// ==================== LUMA OS 2.0: CUSTOM HOTKEYS EDITOR BACKEND ====================
// Persists user-rebound shortcuts under %AppData%\LumaOS\hotkeys.json with conflict checks & reset.

type HotkeyBinding struct {
	ID           string `json:"id"`
	Label        string `json:"label"`
	Description  string `json:"description"`
	Combo        string `json:"combo"`
	DefaultCombo string `json:"default_combo"`
	Category     string `json:"category"`
}

var (
	hkMu      sync.RWMutex
	hkLoaded  bool
	hkList    []HotkeyBinding
)

func defaultHotkeys20() []HotkeyBinding {
	return []HotkeyBinding{
		{ID: "luma_ai", Label: "Открыть Luma AI 2.0", Description: "Выдвижная панель системного ИИ справа", Combo: "Alt+A", DefaultCombo: "Alt+A", Category: "Ассистент и поиск"},
		{ID: "quick_search", Label: "Luma Quick Search", Description: "Глобальный поиск программ, файлов, калькулятор", Combo: "Alt+Space", DefaultCombo: "Alt+Space", Category: "Ассистент и поиск"},
		{ID: "screen_search", Label: "Обвести для поиска (Luma Screen Search)", Description: "Выделение области экрана для анализа и перевода", Combo: "Ctrl+Shift+Space", DefaultCombo: "Ctrl+Shift+Space", Category: "Ассистент и поиск"},
		{ID: "screenshot", Label: "Быстрый скриншот", Description: "Снимок экрана с сохранением и вставкой в заметки", Combo: "Ctrl+Shift+S", DefaultCombo: "Ctrl+Shift+S", Category: "Инструменты"},
		{ID: "smart_clipboard", Label: "Умный буфер обмена", Description: "История буфера до 30 элементов и скриншоты", Combo: "Win+V", DefaultCombo: "Win+V", Category: "Инструменты"},
		{ID: "control_center", Label: "Панель управления Luma", Description: "Быстрые переключатели, сеть, яркость и звук", Combo: "Alt+C", DefaultCombo: "Alt+C", Category: "Оболочка"},
		{ID: "switch_desktop", Label: "Обзор и смена рабочих столов", Description: "Переключение между виртуальными столами", Combo: "Alt+W", DefaultCombo: "Alt+W", Category: "Рабочие столы"},
		{ID: "private_desktop", Label: "Приватный рабочий стол", Description: "Мгновенный запуск изолированного приватного контура", Combo: "Ctrl+Alt+P", DefaultCombo: "Ctrl+Alt+P", Category: "Рабочие столы"},
		{ID: "lock_screen", Label: "Блокировка ПК (Luma Face ID / Win+L)", Description: "Экран блокировки с биометрией", Combo: "Win+L", DefaultCombo: "Win+L", Category: "Безопасность"},
		{ID: "safe_recovery", Label: "Аварийный выход в Windows LogonUI", Description: "Неизменяемая страховка экрана блокировки", Combo: "Ctrl+Alt+Shift+Backspace", DefaultCombo: "Ctrl+Alt+Shift+Backspace", Category: "Безопасность"},
	}
}

func hotkeysFilePath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "hotkeys.json")
}

func loadHotkeysLocked() {
	if hkLoaded {
		return
	}
	hkLoaded = true
	hkList = defaultHotkeys20()
	if b, err := os.ReadFile(hotkeysFilePath()); err == nil {
		var saved []HotkeyBinding
		if json.Unmarshal(b, &saved) == nil && len(saved) > 0 {
			byID := map[string]string{}
			for _, s := range saved {
				if s.Combo != "" {
					byID[s.ID] = s.Combo
				}
			}
			for i := range hkList {
				if hkList[i].ID == "safe_recovery" {
					continue
				}
				if c, ok := byID[hkList[i].ID]; ok {
					hkList[i].Combo = c
				}
			}
		}
	}
}

func saveHotkeysLocked() {
	if b, err := json.MarshalIndent(hkList, "", "  "); err == nil {
		_ = os.WriteFile(hotkeysFilePath(), b, 0o600)
	}
}

// RegisterCustomHotkeysRoutes mounts GET/POST /api/kernel/hotkeys/custom.
func RegisterCustomHotkeysRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/hotkeys/custom", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			hkMu.Lock()
			loadHotkeysLocked()
			cp := append([]HotkeyBinding{}, hkList...)
			hkMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "bindings": cp})
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				Action string `json:"action"` // set | reset
				ID     string `json:"id"`
				Combo  string `json:"combo"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			hkMu.Lock()
			loadHotkeysLocked()
			if req.Action == "reset" {
				hkList = defaultHotkeys20()
				saveHotkeysLocked()
				cp := append([]HotkeyBinding{}, hkList...)
				hkMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "bindings": cp})
				return
			}
			if req.ID == "safe_recovery" {
				hkMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Аварийную комбинацию Safe Recovery нельзя переопределить"})
				return
			}
			for _, b := range hkList {
				if b.ID != req.ID && b.Combo == req.Combo {
					hkMu.Unlock()
					_ = json.NewEncoder(w).Encode(map[string]interface{}{
						"ok":       false,
						"conflict": b.Label,
						"error":    "Конфликт: комбинация " + req.Combo + " уже назначена на «" + b.Label + "»",
					})
					return
				}
			}
			for i := range hkList {
				if hkList[i].ID == req.ID {
					hkList[i].Combo = req.Combo
					break
				}
			}
			saveHotkeysLocked()
			cp := append([]HotkeyBinding{}, hkList...)
			hkMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "bindings": cp})
			return
		}
		w.WriteHeader(http.StatusMethodNotAllowed)
	})
}
