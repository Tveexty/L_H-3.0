package system

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Preserve optional UI fields when storing and restoring the calendar.
type calendarEvents []json.RawMessage

func (events calendarEvents) valid() bool {
	if events == nil {
		return false
	}
	ids := map[string]bool{}
	for _, raw := range events {
		var ev struct{ ID, Date, Title string }
		if json.Unmarshal(raw, &ev) != nil || ev.ID == "" || ids[ev.ID] || ev.Title == "" {
			return false
		}
		if _, err := time.Parse("2006-01-02", ev.Date); err != nil {
			return false
		}
		ids[ev.ID] = true
	}
	return true
}

func RegisterCalendarRoutes(mux *http.ServeMux) {
	var mu sync.Mutex
	mux.HandleFunc("/api/kernel/calendar/events", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		fail := func(status int, message string) {
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": message})
		}
		var req struct {
			SyncAll bool           `json:"sync_all"`
			Events  calendarEvents `json:"events"`
		}
		switch r.Method {
		case http.MethodGet:
		case http.MethodPost:
			if json.NewDecoder(r.Body).Decode(&req) != nil || !req.SyncAll || !req.Events.valid() {
				fail(400, "Некорректный список событий")
				return
			}
		default:
			fail(405, "Метод не поддерживается")
			return
		}
		mu.Lock()
		defer mu.Unlock()
		path := filepath.Join(filepath.Dir(notesFilePath()), "calendar_events.json")
		events := calendarEvents{}
		data, err := os.ReadFile(path)
		exists := err == nil
		if (err != nil && !os.IsNotExist(err)) || (exists && (json.Unmarshal(data, &events) != nil || !events.valid())) {
			fail(500, "Проверьте файл calendar_events.json")
			return
		}
		if r.Method == http.MethodPost {
			events = req.Events
			data, err = json.Marshal(events)
			if err != nil || writeModuleFile(path, data) != nil {
				fail(500, "Не удалось сохранить календарь")
				return
			}
			exists = true
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": true, "events": events, "saved": exists})
	})
}
