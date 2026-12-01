package system

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0: NOTES & DRAWING CANVAS PERSISTENT STORE ====================
// Stores rich notes with embedded screenshots and canvas drawing layers in %AppData%\LumaOS\notes_canvas.json.

type NoteCanvasItem struct {
	ID             string   `json:"id"`
	Title          string   `json:"title"`
	Content        string   `json:"content"`
	Pinned         bool     `json:"pinned"`
	Color          string   `json:"color"`
	Images         []string `json:"images"`          // data:image/... embedded screenshots
	CanvasDataURL  string   `json:"canvas_data_url"` // PNG data URL of freehand drawing layer
	CanvasBgImage  string   `json:"canvas_bg_image"` // optional screenshot background under drawing
	UpdatedAt      string   `json:"updated_at"`
}

var (
	notesMu    sync.RWMutex
	notesCache []NoteCanvasItem
	notesReady bool
)

func notesFilePath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "notes_canvas.json")
}

func loadNotesLocked() {
	if notesReady {
		return
	}
	notesReady = true
	if b, err := os.ReadFile(notesFilePath()); err == nil {
		var list []NoteCanvasItem
		if json.Unmarshal(b, &list) == nil {
			notesCache = list
			return
		}
	}
	notesCache = []NoteCanvasItem{
		{
			ID:        "note_welcome_20",
			Title:     "Добро пожаловать в Luma Notes & Canvas 2.0",
			Content:   "• Вставляйте скриншоты через Ctrl + V, Drag-and-Drop или кнопку захвата области экрана\n• Переключайтесь на встроенный холст рисования — перо, маркер, стрелки, фигуры и ластик\n• Все заметки и рисунки автоматически сохраняются в %AppData%\\LumaOS\\",
			Pinned:    true,
			Color:     "#3b82f6",
			Images:    []string{},
			UpdatedAt: time.Now().Format("02.01.2006 15:04"),
		},
	}
}

func saveNotesLocked() {
	if b, err := json.MarshalIndent(notesCache, "", "  "); err == nil {
		_ = os.WriteFile(notesFilePath(), b, 0o600)
	}
}

// RegisterNotesRoutes exposes persistent Luma Notes & Canvas storage APIs.
func RegisterNotesRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/notes", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			notesMu.Lock()
			loadNotesLocked()
			cp := append([]NoteCanvasItem{}, notesCache...)
			notesMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "notes": cp})
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				Action string         `json:"action"` // save | delete
				ID     string         `json:"id"`
				Note   NoteCanvasItem `json:"note"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			notesMu.Lock()
			loadNotesLocked()
			switch req.Action {
			case "delete":
				next := make([]NoteCanvasItem, 0, len(notesCache))
				for _, n := range notesCache {
					if n.ID != req.ID {
						next = append(next, n)
					}
				}
				notesCache = next
			default:
				note := req.Note
				if note.ID == "" {
					note.ID = fmt.Sprintf("note_%d", time.Now().UnixNano())
				}
				if note.Images == nil {
					note.Images = []string{}
				}
				note.UpdatedAt = time.Now().Format("02.01.2006 15:04")
				replaced := false
				for i := range notesCache {
					if notesCache[i].ID == note.ID {
						notesCache[i] = note
						replaced = true
						break
					}
				}
				if !replaced {
					notesCache = append([]NoteCanvasItem{note}, notesCache...)
				}
			}
			saveNotesLocked()
			cp := append([]NoteCanvasItem{}, notesCache...)
			notesMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "notes": cp})
			return
		}
		w.WriteHeader(http.StatusMethodNotAllowed)
	})
}
