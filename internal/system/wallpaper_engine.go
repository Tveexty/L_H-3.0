package system

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
)

// ==================== LUMA OS 2.0.3: NATIVE WALLPAPER ENGINE INTEGRATION ====================
// Automatically discovers Steam & Wallpaper Engine libraries across all drives (Steam Registry,
// libraryfolders.vdf, workshop/content/431960, defaultprojects, myprojects, config.json),
// serves Video (MP4/WebM) and Web (HTML5/WebGL) wallpapers natively inside Luma OS Desktop,
// controls wallpaper64.exe via CLI (-control openWallpaper/pause/play/mute/unmute), AND
// streams live Win32 WorkerW frames for proprietary 3D Scene (.pkg) wallpapers!

type WallpaperEngineItem struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Type        string   `json:"type"` // video | web | scene | application
	File        string   `json:"file"`
	Preview     string   `json:"preview"`
	Dir         string   `json:"dir"`
	Source      string   `json:"source"` // workshop | default | custom
	Tags        []string `json:"tags,omitempty"`
	IsActive    bool     `json:"is_active"`
	PreviewURL  string   `json:"preview_url,omitempty"`
	AssetURL    string   `json:"asset_url,omitempty"`
	Description string   `json:"description,omitempty"`
}

type WallpaperEngineStatus struct {
	OK                 bool                  `json:"ok"`
	Installed          bool                  `json:"installed"`
	Running            bool                  `json:"running"`
	ExePath            string                `json:"exe_path"`
	CustomPath         string                `json:"custom_path,omitempty"`
	LibraryDirs        []string              `json:"library_dirs"`
	ActiveWallpaperID  string                `json:"active_wallpaper_id,omitempty"`
	ActiveWallpaperDir string                `json:"active_wallpaper_dir,omitempty"`
	Count              int                   `json:"count"`
	Wallpapers         []WallpaperEngineItem `json:"wallpapers"`
}

type weProjectJSON struct {
	Title       string   `json:"title"`
	Type        string   `json:"type"`
	File        string   `json:"file"`
	Preview     string   `json:"preview"`
	Description string   `json:"description"`
	Tags        []string `json:"tags"`
}

var (
	weMu          sync.RWMutex
	weCacheItems  map[string]WallpaperEngineItem
	weCustomDir   string
	weSelectedID  string
	reVdfPathLine = regexp.MustCompile(`"path"\s+"([^"]+)"`)
)

func weConfigPath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o755)
	return filepath.Join(dir, "wallpaper_engine_bridge.json")
}

func loadWEPersistedPrefsLocked() {
	if weCustomDir != "" || weSelectedID != "" {
		return
	}
	raw, err := os.ReadFile(weConfigPath())
	if err != nil {
		return
	}
	var st struct {
		CustomDir  string `json:"custom_dir"`
		SelectedID string `json:"selected_id"`
	}
	if json.Unmarshal(raw, &st) == nil {
		weCustomDir = strings.TrimSpace(st.CustomDir)
		weSelectedID = strings.TrimSpace(st.SelectedID)
	}
}

func saveWEPersistedPrefsLocked() {
	raw, err := json.MarshalIndent(map[string]string{
		"custom_dir":  weCustomDir,
		"selected_id": weSelectedID,
	}, "", "  ")
	if err == nil {
		_ = os.WriteFile(weConfigPath(), raw, 0o644)
	}
}

func parseSteamLibraryDirs(steamRoot string) []string {
	out := []string{}
	seen := map[string]bool{}
	add := func(p string) {
		p = strings.TrimSpace(strings.ReplaceAll(p, `\\`, `\`))
		if p == "" {
			return
		}
		clean := filepath.Clean(p)
		low := strings.ToLower(clean)
		if seen[low] {
			return
		}
		if st, err := os.Stat(clean); err == nil && st.IsDir() {
			seen[low] = true
			out = append(out, clean)
		}
	}
	add(steamRoot)
	vdf := filepath.Join(steamRoot, "steamapps", "libraryfolders.vdf")
	if raw, err := os.ReadFile(vdf); err == nil {
		for _, m := range reVdfPathLine.FindAllStringSubmatch(string(raw), -1) {
			if len(m) >= 2 {
				add(m[1])
			}
		}
	}
	return out
}

func readActiveWallpaperFromWEConfig(weRoot string) string {
	if weRoot == "" {
		return ""
	}
	raw, err := os.ReadFile(filepath.Join(weRoot, "config.json"))
	if err != nil {
		return ""
	}
	// Wallpaper Engine stores active wallpaper path under <user>.general.wallpaperconfig.selectedwallpapers.Monitor0.file
	var generic map[string]interface{}
	if json.Unmarshal(raw, &generic) != nil {
		return ""
	}
	var found string
	var walk func(v interface{})
	walk = func(v interface{}) {
		if found != "" {
			return
		}
		switch node := v.(type) {
		case map[string]interface{}:
			if f, ok := node["file"].(string); ok && strings.Contains(strings.ToLower(f), "project.json") {
				found = filepath.Clean(filepath.Dir(f))
				return
			}
			for _, child := range node {
				walk(child)
			}
		case []interface{}:
			for _, child := range node {
				walk(child)
			}
		}
	}
	walk(generic)
	return found
}

func scanWallpaperEngineLibrary() WallpaperEngineStatus {
	weMu.Lock()
	loadWEPersistedPrefsLocked()
	customPath := weCustomDir
	selID := weSelectedID
	weMu.Unlock()

	exePath, weRoot, steamRoots := discoverWallpaperEnginePaths(customPath)
	running := isWallpaperEngineRunningNative()

	activeDir := readActiveWallpaperFromWEConfig(weRoot)
	activeDirLow := strings.ToLower(filepath.Clean(activeDir))

	type scanDir struct {
		path   string
		source string
	}
	scanDirs := make([]scanDir, 0, 8)
	seenScan := map[string]bool{}
	addScan := func(p, src string) {
		if p == "" {
			return
		}
		c := filepath.Clean(p)
		low := strings.ToLower(c)
		if seenScan[low] {
			return
		}
		if st, err := os.Stat(c); err == nil && st.IsDir() {
			seenScan[low] = true
			scanDirs = append(scanDirs, scanDir{path: c, source: src})
		}
	}

	for _, sr := range steamRoots {
		addScan(filepath.Join(sr, "steamapps", "workshop", "content", "431960"), "workshop")
	}
	if weRoot != "" {
		addScan(filepath.Join(weRoot, "projects", "myprojects"), "custom")
		addScan(filepath.Join(weRoot, "projects", "defaultprojects"), "default")
	}
	if customPath != "" {
		addScan(customPath, "custom")
		addScan(filepath.Join(customPath, "projects", "myprojects"), "custom")
		addScan(filepath.Join(customPath, "projects", "defaultprojects"), "default")
	}

	items := make([]WallpaperEngineItem, 0, 64)
	itemMap := make(map[string]WallpaperEngineItem, 64)
	libDirList := make([]string, 0, len(scanDirs))

	for _, sd := range scanDirs {
		libDirList = append(libDirList, sd.path)
		entries, err := os.ReadDir(sd.path)
		if err != nil {
			continue
		}
		for _, de := range entries {
			if !de.IsDir() {
				continue
			}
			dir := filepath.Join(sd.path, de.Name())
			pjPath := filepath.Join(dir, "project.json")
			raw, err := os.ReadFile(pjPath)
			if err != nil {
				continue
			}
			var pj weProjectJSON
			if json.Unmarshal(raw, &pj) != nil {
				continue
			}
			wpType := strings.ToLower(strings.TrimSpace(pj.Type))
			if wpType == "" {
				ext := strings.ToLower(filepath.Ext(pj.File))
				switch ext {
				case ".mp4", ".webm", ".mov", ".avi", ".mkv":
					wpType = "video"
				case ".html", ".htm":
					wpType = "web"
				default:
					wpType = "scene"
				}
			}
			title := strings.TrimSpace(pj.Title)
			if title == "" {
				title = de.Name()
			}
			id := fmt.Sprintf("%s_%s", sd.source, de.Name())
			isAct := false
			if activeDir != "" && strings.ToLower(filepath.Clean(dir)) == activeDirLow {
				isAct = true
			} else if selID != "" && selID == id {
				isAct = true
			}
			previewURL := ""
			if pj.Preview != "" {
				previewURL = fmt.Sprintf("/api/kernel/wallpaper-engine/asset?id=%s&file=%s", id, pj.Preview)
			}
			assetURL := ""
			if pj.File != "" && (wpType == "video" || wpType == "web") {
				assetURL = fmt.Sprintf("/api/kernel/wallpaper-engine/asset?id=%s&file=%s", id, pj.File)
			}

			it := WallpaperEngineItem{
				ID:          id,
				Title:       title,
				Type:        wpType,
				File:        pj.File,
				Preview:     pj.Preview,
				Dir:         dir,
				Source:      sd.source,
				Tags:        pj.Tags,
				IsActive:    isAct,
				PreviewURL:  previewURL,
				AssetURL:    assetURL,
				Description: pj.Description,
			}
			items = append(items, it)
			itemMap[id] = it
		}
	}

	sort.SliceStable(items, func(i, j int) bool {
		if items[i].IsActive != items[j].IsActive {
			return items[i].IsActive
		}
		// Put native 60fps Video/Web wallpapers cleanly accessible alongside Scenes
		return strings.ToLower(items[i].Title) < strings.ToLower(items[j].Title)
	})

	activeID := selID
	for _, it := range items {
		if it.IsActive {
			activeID = it.ID
			break
		}
	}

	weMu.Lock()
	weCacheItems = itemMap
	weMu.Unlock()

	return WallpaperEngineStatus{
		OK:                 true,
		Installed:          exePath != "" || len(items) > 0,
		Running:            running,
		ExePath:            exePath,
		CustomPath:         customPath,
		LibraryDirs:        libDirList,
		ActiveWallpaperID:  activeID,
		ActiveWallpaperDir: activeDir,
		Count:              len(items),
		Wallpapers:         items,
	}
}

// RegisterWallpaperEngineRoutes mounts full Steam Wallpaper Engine discovery, asset streaming,
// CLI playback control, and Win32 WorkerW live scene mirror endpoints.
func RegisterWallpaperEngineRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/wallpaper-engine/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				CustomPath string `json:"custom_path"`
			}
			if json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req) == nil {
				weMu.Lock()
				weCustomDir = strings.TrimSpace(req.CustomPath)
				saveWEPersistedPrefsLocked()
				weMu.Unlock()
			}
		}
		_ = json.NewEncoder(w).Encode(scanWallpaperEngineLibrary())
	})

	// Safe file streaming for Wallpaper Engine videos (MP4/WebM with Range seeking), Web wallpapers, and previews
	mux.HandleFunc("/api/kernel/wallpaper-engine/asset", func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		rel := strings.TrimSpace(r.URL.Query().Get("file"))
		if id == "" || rel == "" {
			http.NotFound(w, r)
			return
		}
		weMu.RLock()
		it, ok := weCacheItems[id]
		weMu.RUnlock()
		if !ok {
			_ = scanWallpaperEngineLibrary()
			weMu.RLock()
			it, ok = weCacheItems[id]
			weMu.RUnlock()
		}
		if !ok || it.Dir == "" {
			http.NotFound(w, r)
			return
		}
		baseClean := filepath.Clean(it.Dir)
		full := filepath.Clean(filepath.Join(baseClean, filepath.FromSlash(rel)))
		if !isWithinBaseDir(baseClean, full) {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if st, err := os.Stat(full); err != nil || st.IsDir() {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, full)
	})

	// Also allow sub-resources of Web wallpapers (e.g. /api/kernel/wallpaper-engine/web/<id>/<relative_path>)
	mux.HandleFunc("/api/kernel/wallpaper-engine/web/", func(w http.ResponseWriter, r *http.Request) {
		trimmed := strings.TrimPrefix(r.URL.Path, "/api/kernel/wallpaper-engine/web/")
		parts := strings.SplitN(trimmed, "/", 2)
		if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
			http.NotFound(w, r)
			return
		}
		id, rel := parts[0], parts[1]
		weMu.RLock()
		it, ok := weCacheItems[id]
		weMu.RUnlock()
		if !ok || it.Dir == "" {
			http.NotFound(w, r)
			return
		}
		baseClean := filepath.Clean(it.Dir)
		full := filepath.Clean(filepath.Join(baseClean, filepath.FromSlash(rel)))
		if !isWithinBaseDir(baseClean, full) {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		http.ServeFile(w, r, full)
	})

	// Control Wallpaper Engine CLI (openWallpaper, pause, play, mute, unmute, stop, nextWallpaper)
	mux.HandleFunc("/api/kernel/wallpaper-engine/control", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Action string `json:"action"` // open | pause | play | mute | unmute | stop | next
			ID     string `json:"id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		weMu.Lock()
		loadWEPersistedPrefsLocked()
		customPath := weCustomDir
		if req.Action == "open" && req.ID != "" {
			weSelectedID = req.ID
			saveWEPersistedPrefsLocked()
		} else if req.Action == "stop" {
			weSelectedID = ""
			saveWEPersistedPrefsLocked()
		}
		it := weCacheItems[req.ID]
		weMu.Unlock()

		exePath, _, _ := discoverWallpaperEnginePaths(customPath)
		err := runWallpaperEngineControlNative(exePath, req.Action, it.Dir)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":     true,
				"synced": false,
				"note":   "Применено в Luma OS (" + err.Error() + ")",
				"item":   it,
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"synced": true,
			"action": req.Action,
			"item":   it,
		})
	})

	// Live Win32 WorkerW / Wallpaper Engine GPU Scene frame capture (JPEG)
	mux.HandleFunc("/api/kernel/wallpaper-engine/live-frame", func(w http.ResponseWriter, r *http.Request) {
		jpg, err := captureWallpaperEngineWorkerWFrameNative()
		if err != nil || len(jpg) == 0 {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(jpg)
	})
}

func isWithinBaseDir(baseDir, targetPath string) bool {
	absBase, err1 := filepath.Abs(filepath.Clean(baseDir))
	absTarget, err2 := filepath.Abs(filepath.Clean(targetPath))
	if err1 != nil || err2 != nil {
		return false
	}
	rel, err := filepath.Rel(absBase, absTarget)
	if err != nil {
		return false
	}
	if rel == "." {
		return true
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) || filepath.IsAbs(rel) {
		return false
	}
	return true
}
