package system

import (
	"crypto/sha1"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0.2: FULL WINDOWS DESKTOP MIRROR ENGINE ====================
// Live two-way integration between the real Windows Desktop (%USERPROFILE%\Desktop + %PUBLIC%\Desktop)
// and the Luma OS Desktop Canvas: lists files, folders, .lnk/.url shortcuts with real icons & image
// thumbnails, auto-detects external changes via fast signature check, and supports native Open,
// Reveal in Explorer, Create File/Folder, Rename, and Safe Recycle-Bin Delete!

type WinDesktopItem struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	DisplayName string `json:"display_name"`
	Path        string `json:"path"`
	IsDir       bool   `json:"is_dir"`
	IsShortcut  bool   `json:"is_shortcut"`
	Ext         string `json:"ext"`
	Size        int64  `json:"size"`
	ModTime     int64  `json:"mod_time"`
	Source      string `json:"source"` // "user" | "public"
	Target      string `json:"target,omitempty"`
	IconData    string `json:"icon_data,omitempty"`
	Category    string `json:"category"` // folder | app | image | doc | video | audio | archive | code | url | file
}

type WinDesktopSnapshot struct {
	OK           bool             `json:"ok"`
	DesktopDirs  []string         `json:"desktop_dirs"`
	UserDesktop  string           `json:"user_desktop"`
	Signature    string           `json:"signature"`
	Count        int              `json:"count"`
	Items        []WinDesktopItem `json:"items"`
	LastSyncedMs int64            `json:"last_synced_ms"`
}

var (
	winDeskMu       sync.RWMutex
	winDeskCacheSig string
	winDeskCache    []WinDesktopItem
	winDeskIconMu   sync.RWMutex
	winDeskIconMap  = map[string]string{} // path|mtime -> data:image/png;base64,...
)

func desktopItemID(fullPath string) string {
	h := sha1.Sum([]byte(strings.ToLower(filepath.Clean(fullPath))))
	return "windesk_" + hex.EncodeToString(h[:8])
}

func classifyDesktopExt(isDir bool, ext string) string {
	if isDir {
		return "folder"
	}
	switch strings.ToLower(ext) {
	case ".lnk", ".exe", ".msi", ".bat", ".cmd", ".ps1", ".appref-ms":
		return "app"
	case ".url", ".webloc":
		return "url"
	case ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".ico", ".svg":
		return "image"
	case ".mp4", ".mkv", ".mov", ".avi", ".webm", ".flv", ".wmv":
		return "video"
	case ".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac":
		return "audio"
	case ".zip", ".rar", ".7z", ".tar", ".gz":
		return "archive"
	case ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".rtf", ".csv":
		return "doc"
	case ".go", ".ts", ".tsx", ".js", ".jsx", ".py", ".rs", ".c", ".cpp", ".h", ".java", ".json", ".yaml", ".yml", ".html", ".css":
		return "code"
	default:
		return "file"
	}
}

func readSmallImageThumbnailDataURL(fullPath string, ext string, size int64) string {
	low := strings.ToLower(ext)
	if size <= 0 || size > 450*1024 {
		return ""
	}
	mime := ""
	switch low {
	case ".png":
		mime = "image/png"
	case ".jpg", ".jpeg":
		mime = "image/jpeg"
	case ".webp":
		mime = "image/webp"
	case ".gif":
		mime = "image/gif"
	case ".ico":
		mime = "image/x-icon"
	default:
		return ""
	}
	raw, err := os.ReadFile(fullPath)
	if err != nil || len(raw) == 0 {
		return ""
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(raw)
}

func parseDotURLTarget(fullPath string) string {
	raw, err := os.ReadFile(fullPath)
	if err != nil {
		return ""
	}
	for _, line := range strings.Split(string(raw), "\n") {
		trim := strings.TrimSpace(line)
		if strings.HasPrefix(strings.ToLower(trim), "url=") {
			return strings.TrimSpace(trim[4:])
		}
	}
	return ""
}

func ScanWindowsDesktop() WinDesktopSnapshot {
	userDir, dirs := getWindowsDesktopDirs()
	sigParts := make([]string, 0, 64)
	type rawEntry struct {
		source   string
		fullPath string
		name     string
		info     os.FileInfo
	}
	seenName := map[string]bool{}
	entries := make([]rawEntry, 0, 64)

	for idx, dir := range dirs {
		source := "user"
		if idx > 0 {
			source = "public"
		}
		list, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, de := range list {
			name := de.Name()
			low := strings.ToLower(name)
			// Skip Windows hidden desktop metadata files
			if low == "desktop.ini" || low == "thumbs.db" || strings.HasPrefix(name, ".") || strings.HasPrefix(name, "~$") {
				continue
			}
			// Deduplicate identical shortcut names between User & Public desktop (user desktop wins)
			if seenName[low] {
				continue
			}
			full := filepath.Join(dir, name)
			info, err := de.Info()
			if err != nil {
				continue
			}
			seenName[low] = true
			entries = append(entries, rawEntry{
				source:   source,
				fullPath: full,
				name:     name,
				info:     info,
			})
			sigParts = append(sigParts, fmt.Sprintf("%s|%d|%d", low, info.Size(), info.ModTime().Unix()))
		}
	}

	sort.Strings(sigParts)
	sigHash := sha1.Sum([]byte(strings.Join(sigParts, "\n")))
	sig := hex.EncodeToString(sigHash[:10])

	winDeskMu.RLock()
	if sig == winDeskCacheSig && winDeskCache != nil {
		cached := make([]WinDesktopItem, len(winDeskCache))
		copy(cached, winDeskCache)
		winDeskMu.RUnlock()
		return WinDesktopSnapshot{
			OK:           true,
			DesktopDirs:  dirs,
			UserDesktop:  userDir,
			Signature:    sig,
			Count:        len(cached),
			Items:        cached,
			LastSyncedMs: time.Now().UnixMilli(),
		}
	}
	winDeskMu.RUnlock()

	items := make([]WinDesktopItem, 0, len(entries))
	needIcons := make([]string, 0, 24)

	for _, e := range entries {
		isDir := e.info.IsDir()
		ext := ""
		if !isDir {
			ext = filepath.Ext(e.name)
		}
		lowExt := strings.ToLower(ext)
		isShortcut := lowExt == ".lnk" || lowExt == ".url"
		displayName := e.name
		if isShortcut && len(ext) > 0 {
			displayName = strings.TrimSuffix(e.name, ext)
		}
		cat := classifyDesktopExt(isDir, ext)
		target := ""
		if lowExt == ".url" {
			target = parseDotURLTarget(e.fullPath)
		}

		cacheKey := fmt.Sprintf("%s|%d", strings.ToLower(e.fullPath), e.info.ModTime().Unix())
		winDeskIconMu.RLock()
		iconData := winDeskIconMap[cacheKey]
		winDeskIconMu.RUnlock()

		if iconData == "" && cat == "image" {
			iconData = readSmallImageThumbnailDataURL(e.fullPath, ext, e.info.Size())
			if iconData != "" {
				winDeskIconMu.Lock()
				winDeskIconMap[cacheKey] = iconData
				winDeskIconMu.Unlock()
			}
		} else if iconData == "" && !isDir && (lowExt == ".lnk" || lowExt == ".exe" || lowExt == ".msi") {
			needIcons = append(needIcons, e.fullPath)
		}

		items = append(items, WinDesktopItem{
			ID:          desktopItemID(e.fullPath),
			Name:        e.name,
			DisplayName: displayName,
			Path:        e.fullPath,
			IsDir:       isDir,
			IsShortcut:  isShortcut,
			Ext:         lowExt,
			Size:        e.info.Size(),
			ModTime:     e.info.ModTime().Unix(),
			Source:      e.source,
			Target:      target,
			IconData:    iconData,
			Category:    cat,
		})
	}

	// Extract real Windows shell icons in batch asynchronously/fast on first encounter
	if len(needIcons) > 0 {
		extracted := extractWindowsDesktopIconsBatch(needIcons)
		if len(extracted) > 0 {
			winDeskIconMu.Lock()
			for i := range items {
				if dataURL, ok := extracted[strings.ToLower(items[i].Path)]; ok && dataURL != "" {
					items[i].IconData = dataURL
					ck := fmt.Sprintf("%s|%d", strings.ToLower(items[i].Path), items[i].ModTime)
					winDeskIconMap[ck] = dataURL
				}
			}
			winDeskIconMu.Unlock()
		}
	}

	sort.SliceStable(items, func(i, j int) bool {
		if items[i].IsDir != items[j].IsDir {
			return items[i].IsDir
		}
		return strings.ToLower(items[i].DisplayName) < strings.ToLower(items[j].DisplayName)
	})

	winDeskMu.Lock()
	winDeskCacheSig = sig
	winDeskCache = make([]WinDesktopItem, len(items))
	copy(winDeskCache, items)
	winDeskMu.Unlock()

	return WinDesktopSnapshot{
		OK:           true,
		DesktopDirs:  dirs,
		UserDesktop:  userDir,
		Signature:    sig,
		Count:        len(items),
		Items:        items,
		LastSyncedMs: time.Now().UnixMilli(),
	}
}

func invalidateWindowsDesktopCache() {
	winDeskMu.Lock()
	winDeskCacheSig = ""
	winDeskCache = nil
	winDeskMu.Unlock()
}

func isPathInsideDesktop(p string) bool {
	if strings.TrimSpace(p) == "" {
		return false
	}
	clean := strings.ToLower(filepath.Clean(p))
	_, dirs := getWindowsDesktopDirs()
	for _, d := range dirs {
		dc := strings.ToLower(filepath.Clean(d))
		if clean == dc || strings.HasPrefix(clean, dc+string(filepath.Separator)) {
			return true
		}
	}
	return false
}

// RegisterDesktopSyncRoutes mounts full Windows Desktop <-> Luma Desktop two-way sync routes.
func RegisterDesktopSyncRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/desktop-sync/list", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.URL.Query().Get("refresh") == "1" {
			invalidateWindowsDesktopCache()
		}
		snap := ScanWindowsDesktop()
		_ = json.NewEncoder(w).Encode(snap)
	})

	mux.HandleFunc("/api/kernel/desktop-sync/open", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Path string `json:"path"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil || strings.TrimSpace(req.Path) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не указан путь"})
			return
		}
		if err := openDesktopPathNative(req.Path); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": req.Path})
	})

	mux.HandleFunc("/api/kernel/desktop-sync/reveal", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Path string `json:"path"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil || strings.TrimSpace(req.Path) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Не указан путь"})
			return
		}
		if err := revealDesktopPathNative(req.Path); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
	})

	mux.HandleFunc("/api/kernel/desktop-sync/create", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Kind    string `json:"kind"` // "folder" | "file"
			Name    string `json:"name"`
			Content string `json:"content"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 2*1024*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		userDir, _ := getWindowsDesktopDirs()
		if userDir == "" {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Папка рабочего стола не найдена"})
			return
		}
		_ = os.MkdirAll(userDir, 0o755)
		cleanName := strings.TrimSpace(filepath.Base(req.Name))
		cleanName = strings.NewReplacer(`<`, "", `>`, "", `:`, "", `"`, "", `/`, "", `\`, "", `|`, "", `?`, "", `*`, "").Replace(cleanName)
		if cleanName == "" || cleanName == "." || cleanName == ".." {
			if req.Kind == "folder" {
				cleanName = "Новая папка"
			} else {
				cleanName = "Новый документ.txt"
			}
		}
		target := filepath.Join(userDir, cleanName)
		// Auto-increment if name already exists
		if _, err := os.Stat(target); err == nil {
			ext := ""
			stem := cleanName
			if req.Kind != "folder" {
				ext = filepath.Ext(cleanName)
				stem = strings.TrimSuffix(cleanName, ext)
			}
			for n := 2; n < 100; n++ {
				cand := filepath.Join(userDir, fmt.Sprintf("%s (%d)%s", stem, n, ext))
				if _, err2 := os.Stat(cand); os.IsNotExist(err2) {
					target = cand
					break
				}
			}
		}
		var opErr error
		if req.Kind == "folder" {
			opErr = os.MkdirAll(target, 0o755)
		} else {
			opErr = os.WriteFile(target, []byte(req.Content), 0o644)
		}
		if opErr != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": opErr.Error()})
			return
		}
		invalidateWindowsDesktopCache()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": target, "snapshot": ScanWindowsDesktop()})
	})

	mux.HandleFunc("/api/kernel/desktop-sync/rename", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Path    string `json:"path"`
			NewName string `json:"new_name"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if !isPathInsideDesktop(req.Path) {
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Переименование разрешено только на рабочем столе"})
			return
		}
		cleanNew := strings.TrimSpace(filepath.Base(req.NewName))
		cleanNew = strings.NewReplacer(`<`, "", `>`, "", `:`, "", `"`, "", `/`, "", `\`, "", `|`, "", `?`, "", `*`, "").Replace(cleanNew)
		if cleanNew == "" || cleanNew == "." || cleanNew == ".." {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Некорректное имя"})
			return
		}
		// Preserve .lnk/.url extension if user renamed shortcut display title
		origExt := strings.ToLower(filepath.Ext(req.Path))
		if (origExt == ".lnk" || origExt == ".url") && !strings.HasSuffix(strings.ToLower(cleanNew), origExt) {
			cleanNew += origExt
		}
		newPath := filepath.Join(filepath.Dir(req.Path), cleanNew)
		if err := os.Rename(req.Path, newPath); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		invalidateWindowsDesktopCache()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": newPath, "snapshot": ScanWindowsDesktop()})
	})

	mux.HandleFunc("/api/kernel/desktop-sync/delete", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Path string `json:"path"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if !isPathInsideDesktop(req.Path) {
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Удаление разрешено только на рабочем столе"})
			return
		}
		if err := recycleDesktopPathNative(req.Path); err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		invalidateWindowsDesktopCache()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "snapshot": ScanWindowsDesktop()})
	})
}
