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
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	Content       string   `json:"content"`
	Pinned        bool     `json:"pinned"`
	Color         string   `json:"color"`
	Images        []string `json:"images"`          // data:image/... embedded screenshots
	CanvasDataURL string   `json:"canvas_data_url"` // PNG data URL of freehand drawing layer
	CanvasBgImage string   `json:"canvas_bg_image"` // optional screenshot background under drawing
	UpdatedAt     string   `json:"updated_at"`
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

func loadNotesLocked() error {
	if notesReady {
		return nil
	}
	data, err := os.ReadFile(notesFilePath())
	if err == nil {
		var list []NoteCanvasItem
		if err := json.Unmarshal(data, &list); err != nil {
			return err
		}
		notesCache, notesReady = list, true
		return nil
	}
	if !os.IsNotExist(err) {
		return err
	}
	notesReady = true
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
	return nil
}

// Commit in the same directory so a failed write never truncates the previous file.
func writeModuleFile(path string, data []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".luma-save-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

func notesFailure(w http.ResponseWriter) {
	w.WriteHeader(http.StatusInternalServerError)
	_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "Проверьте файл заметок и свободное место на диске"})
}

// RegisterNotesRoutes exposes persistent Luma Notes & Canvas storage APIs.
func RegisterNotesRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/notes", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			notesMu.Lock()
			if loadNotesLocked() != nil {
				notesMu.Unlock()
				notesFailure(w)
				return
			}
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
			if loadNotesLocked() != nil {
				notesMu.Unlock()
				notesFailure(w)
				return
			}
			before := notesCache
			notesCache = append([]NoteCanvasItem{}, before...)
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
			data, err := json.Marshal(notesCache)
			if err != nil || writeModuleFile(notesFilePath(), data) != nil {
				notesCache = before
				notesMu.Unlock()
				notesFailure(w)
				return
			}
			cp := append([]NoteCanvasItem{}, notesCache...)
			notesMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "notes": cp})
			return
		}
		w.WriteHeader(http.StatusMethodNotAllowed)
	})
}
