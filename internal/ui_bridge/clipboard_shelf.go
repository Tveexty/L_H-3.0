package uibridge

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 1.9: PERSISTENT 30-ITEM SMART CLIPBOARD & BATCH LUMA SHELF ====================

const MaxClipboardHistoryItems = 30

type ClipboardItem19 struct {
	ID        string `json:"id"`
	Text      string `json:"text"`
	Kind      string `json:"kind"` // text | link | color | image | code | file
	Time      string `json:"time"`
	Source    string `json:"source,omitempty"`
	Pinned    bool   `json:"pinned,omitempty"`
	ImageData string `json:"imageData,omitempty"`
	OCRText   string `json:"ocrText,omitempty"`
}

var (
	clipMu      sync.RWMutex
	clipLoaded  bool
	clipEntries []ClipboardItem19

	reHexColor = regexp.MustCompile(`(?i)^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$`)
	reRGBColor = regexp.MustCompile(`(?i)^(rgba?|hsla?)\(\s*\d+`)
)

func clipboardHistoryFilePath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "clipboard_history_v19.json")
}

func classifyClipboardItem(text, imageData string) string {
	if strings.TrimSpace(imageData) != "" || strings.HasPrefix(strings.TrimSpace(text), "data:image/") {
		return "image"
	}
	t := strings.TrimSpace(text)
	if reHexColor.MatchString(t) || reRGBColor.MatchString(t) {
		return "color"
	}
	if strings.HasPrefix(strings.ToLower(t), "http://") || strings.HasPrefix(strings.ToLower(t), "https://") {
		if !strings.ContainsAny(t, " \n\r\t") {
			return "link"
		}
	}
	if len(t) > 3 && ((t[1] == ':' && (t[2] == '\\' || t[2] == '/')) || strings.HasPrefix(t, "/home/") || strings.HasPrefix(t, "/Users/")) && !strings.Contains(t, "\n") {
		return "file"
	}
	if strings.ContainsAny(t, "{};") && strings.Contains(t, "\n") {
		return "code"
	}
	return "text"
}

func ensureClipLoadedLocked() {
	if clipLoaded {
		return
	}
	clipLoaded = true
	if raw, err := os.ReadFile(clipboardHistoryFilePath()); err == nil {
		var list []ClipboardItem19
		if json.Unmarshal(raw, &list) == nil {
			clipEntries = list
		}
	}
	if clipEntries == nil {
		clipEntries = []ClipboardItem19{}
	}
}

func saveClipLocked() {
	if raw, err := json.MarshalIndent(clipEntries, "", "  "); err == nil {
		_ = os.WriteFile(clipboardHistoryFilePath(), raw, 0o600)
	}
}

// PushClipboardEntry inserts a new entry at the top (deduplicated) while preserving pinned entries & capping unpinned at 30.
func PushClipboardEntry(item ClipboardItem19) []ClipboardItem19 {
	clipMu.Lock()
	defer clipMu.Unlock()
	ensureClipLoadedLocked()

	item.Text = strings.TrimSpace(item.Text)
	if item.Text == "" && strings.TrimSpace(item.ImageData) == "" {
		return append([]ClipboardItem19{}, clipEntries...)
	}
	if item.ID == "" {
		item.ID = fmt.Sprintf("clip_%d", time.Now().UnixNano())
	}
	if item.Time == "" {
		item.Time = time.Now().Format("15:04")
	}
	if item.Kind == "" {
		item.Kind = classifyClipboardItem(item.Text, item.ImageData)
	}

	// Deduplicate against existing entries (if already pinned, keep its pin state and bump timestamp)
	for i, ex := range clipEntries {
		sameText := item.Text != "" && ex.Text == item.Text && item.ImageData == ""
		sameImg := item.ImageData != "" && ex.ImageData == item.ImageData
		if sameText || sameImg {
			item.Pinned = ex.Pinned || item.Pinned
			if ex.OCRText != "" && item.OCRText == "" {
				item.OCRText = ex.OCRText
			}
			clipEntries = append(clipEntries[:i], clipEntries[i+1:]...)
			break
		}
	}

	clipEntries = append([]ClipboardItem19{item}, clipEntries...)

	// Enforce cap: keep all pinned items + last 30 unpinned items
	pinned := make([]ClipboardItem19, 0, len(clipEntries))
	unpinned := make([]ClipboardItem19, 0, len(clipEntries))
	for _, e := range clipEntries {
		if e.Pinned {
			pinned = append(pinned, e)
		} else {
			unpinned = append(unpinned, e)
		}
	}
	if len(unpinned) > MaxClipboardHistoryItems {
		unpinned = unpinned[:MaxClipboardHistoryItems]
	}
	clipEntries = append(pinned, unpinned...)
	saveClipLocked()
	return append([]ClipboardItem19{}, clipEntries...)
}

func GetClipboardHistorySnapshot() []ClipboardItem19 {
	clipMu.Lock()
	defer clipMu.Unlock()
	ensureClipLoadedLocked()
	return append([]ClipboardItem19{}, clipEntries...)
}

// RegisterClipboardShelfRoutes mounts persistent 30-item Smart Clipboard API + native OS watcher + batch Shelf copy.
func RegisterClipboardShelfRoutes(mux *http.ServeMux) {
	// Start zero-CPU native OS clipboard sequence monitor on Windows
	startNativeClipboardWatcherOnce()

	mux.HandleFunc("/api/kernel/clipboard/history", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
			items := GetClipboardHistorySnapshot()
			if q != "" {
				filtered := make([]ClipboardItem19, 0, len(items))
				for _, it := range items {
					if strings.Contains(strings.ToLower(it.Text), q) ||
						strings.Contains(strings.ToLower(it.OCRText), q) ||
						strings.Contains(strings.ToLower(it.Source), q) {
						filtered = append(filtered, it)
					}
				}
				items = filtered
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":        true,
				"max_items": MaxClipboardHistoryItems,
				"items":     items,
			})
			return
		}

		if r.Method == http.MethodPost {
			var req struct {
				Action  string          `json:"action"` // add | pin | delete | clear_unpinned | ocr_update | copy_text
				ID      string          `json:"id"`
				Text    string          `json:"text"`
				OCRText string          `json:"ocr_text"`
				Item    ClipboardItem19 `json:"item"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}

			switch req.Action {
			case "add":
				if req.Item.Text == "" && req.Text != "" {
					req.Item.Text = req.Text
				}
				items := PushClipboardEntry(req.Item)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "items": items})
				return
			case "pin":
				clipMu.Lock()
				ensureClipLoadedLocked()
				for i := range clipEntries {
					if clipEntries[i].ID == req.ID {
						clipEntries[i].Pinned = !clipEntries[i].Pinned
						break
					}
				}
				saveClipLocked()
				cp := append([]ClipboardItem19{}, clipEntries...)
				clipMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "items": cp})
				return
			case "delete":
				clipMu.Lock()
				ensureClipLoadedLocked()
				next := make([]ClipboardItem19, 0, len(clipEntries))
				for _, it := range clipEntries {
					if it.ID != req.ID {
						next = append(next, it)
					}
				}
				clipEntries = next
				saveClipLocked()
				cp := append([]ClipboardItem19{}, clipEntries...)
				clipMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "items": cp})
				return
			case "clear_unpinned":
				clipMu.Lock()
				ensureClipLoadedLocked()
				next := make([]ClipboardItem19, 0, len(clipEntries))
				for _, it := range clipEntries {
					if it.Pinned {
						next = append(next, it)
					}
				}
				clipEntries = next
				saveClipLocked()
				cp := append([]ClipboardItem19{}, clipEntries...)
				clipMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "items": cp})
				return
			case "ocr_update":
				clipMu.Lock()
				ensureClipLoadedLocked()
				for i := range clipEntries {
					if clipEntries[i].ID == req.ID {
						clipEntries[i].OCRText = req.OCRText
						break
					}
				}
				saveClipLocked()
				cp := append([]ClipboardItem19{}, clipEntries...)
				clipMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "items": cp})
				return
			case "copy_text":
				txt := req.Text
				if txt == "" {
					txt = req.Item.Text
				}
				if txt != "" {
					_ = setNativeClipboardText(txt)
				}
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
				return
			}
		}
		w.WriteHeader(http.StatusMethodNotAllowed)
	})

	// Luma Shelf 1.9: Copy multiple shelf files onto native OS clipboard (CF_HDROP on Windows) for 1-move paste anywhere!
	mux.HandleFunc("/api/kernel/shelf/batch-copy", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Paths []string `json:"paths"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		valid := make([]string, 0, len(req.Paths))
		for _, p := range req.Paths {
			p = strings.TrimSpace(p)
			if p == "" {
				continue
			}
			if _, err := os.Stat(p); err == nil {
				valid = append(valid, p)
			}
		}
		if len(valid) == 0 {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":    false,
				"error": "На полке нет локальных файлов с путями на диске для пакетного копирования",
			})
			return
		}
		err := copyFileBatchToClipboardNative(valid)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"count":   len(valid),
			"message": fmt.Sprintf("Скопировано файлов пачкой в буфер Windows: %d (нажмите Ctrl+V в любом окне)", len(valid)),
		})
	})
}
