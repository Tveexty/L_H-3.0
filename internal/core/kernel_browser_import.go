package core

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

// ==================== LUMA OS 2.1.1: GOOGLE CHROME DATA IMPORTER ====================
// Pure-Go cross-platform importer for Google Chrome / Chromium profiles:
// discovers profiles via Local State, parses Bookmarks JSON & Preferences search engine,
// updates Luma Browser Companion state and syncs bookmarks into standalone LumaBrowser profile if present.

type ChromeProfileSummary struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Path           string `json:"path"`
	BrowserName    string `json:"browser_name"`
	HasBookmarks   bool   `json:"has_bookmarks"`
	HasHistory     bool   `json:"has_history"`
	HasTopSites    bool   `json:"has_top_sites"`
	HasPreferences bool   `json:"has_preferences"`
}

type chromeBookmarkParsed struct {
	Title   string
	URL     string
	FromBar bool
}

func chromeCandidateRoots(customDir string) []struct {
	label string
	root  string
} {
	if strings.TrimSpace(customDir) != "" {
		clean := filepath.Clean(strings.TrimSpace(customDir))
		return []struct {
			label string
			root  string
		}{{label: "Google Chrome", root: clean}}
	}
	if runtime.GOOS == "windows" {
		local := os.Getenv("LOCALAPPDATA")
		if local == "" {
			if dir, err := os.UserCacheDir(); err == nil {
				local = dir
			}
		}
		return []struct {
			label string
			root  string
		}{
			{label: "Google Chrome", root: filepath.Join(local, "Google", "Chrome", "User Data")},
			{label: "Chrome Beta", root: filepath.Join(local, "Google", "Chrome Beta", "User Data")},
			{label: "Chromium", root: filepath.Join(local, "Chromium", "User Data")},
		}
	}
	home, _ := os.UserHomeDir()
	return []struct {
		label string
		root  string
	}{
		{label: "Google Chrome", root: filepath.Join(home, ".config", "google-chrome")},
		{label: "Chromium", root: filepath.Join(home, ".config", "chromium")},
	}
}

func readChromeLocalStateNames(userDataRoot string) map[string]string {
	out := map[string]string{}
	raw, err := os.ReadFile(filepath.Join(userDataRoot, "Local State"))
	if err != nil {
		return out
	}
	var doc struct {
		Profile struct {
			InfoCache map[string]struct {
				Name     string `json:"name"`
				GaiaName string `json:"gaia_name"`
				UserName string `json:"user_name"`
			} `json:"info_cache"`
		} `json:"profile"`
	}
	if json.Unmarshal(raw, &doc) != nil {
		return out
	}
	for folder, info := range doc.Profile.InfoCache {
		label := strings.TrimSpace(info.Name)
		if label == "" {
			label = strings.TrimSpace(info.GaiaName)
		}
		if label == "" {
			label = strings.TrimSpace(info.UserName)
		}
		if label != "" {
			out[strings.ToLower(folder)] = label
		}
	}
	return out
}

func fileExistsNonDir(path string) bool {
	st, err := os.Stat(path)
	return err == nil && !st.IsDir()
}

func discoverChromeProfiles(customDir string) []ChromeProfileSummary {
	out := []ChromeProfileSummary{}
	for _, cand := range chromeCandidateRoots(customDir) {
		st, err := os.Stat(cand.root)
		if err != nil || !st.IsDir() {
			continue
		}
		names := readChromeLocalStateNames(cand.root)
		entries, err := os.ReadDir(cand.root)
		if err != nil {
			continue
		}
		sort.Slice(entries, func(i, j int) bool {
			return strings.ToLower(entries[i].Name()) < strings.ToLower(entries[j].Name())
		})
		for _, ent := range entries {
			if !ent.IsDir() {
				continue
			}
			folder := ent.Name()
			low := strings.ToLower(folder)
			if low != "default" && !strings.HasPrefix(low, "profile ") {
				continue
			}
			dir := filepath.Join(cand.root, folder)
			hasBm := fileExistsNonDir(filepath.Join(dir, "Bookmarks"))
			hasHist := fileExistsNonDir(filepath.Join(dir, "History"))
			hasTop := fileExistsNonDir(filepath.Join(dir, "Top Sites"))
			hasPrefs := fileExistsNonDir(filepath.Join(dir, "Preferences"))
			if !hasBm && !hasHist && !hasTop && !hasPrefs {
				continue
			}
			label := names[low]
			if label == "" {
				if low == "default" {
					label = "Основной профиль"
				} else {
					label = folder
				}
			}
			out = append(out, ChromeProfileSummary{
				ID:             cand.label + ":" + folder,
				Name:           label,
				Path:           dir,
				BrowserName:    cand.label,
				HasBookmarks:   hasBm,
				HasHistory:     hasHist,
				HasTopSites:    hasTop,
				HasPreferences: hasPrefs,
			})
		}
	}
	return out
}

func isValidHttpURL(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	s := strings.ToLower(u.Scheme)
	return (s == "http" || s == "https") && u.Hostname() != ""
}

func shortHostLabel(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" {
		return raw
	}
	return strings.TrimPrefix(u.Hostname(), "www.")
}

func parseChromeBookmarksFile(path string) ([]chromeBookmarkParsed, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var doc struct {
		Roots map[string]json.RawMessage `json:"roots"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}
	out := []chromeBookmarkParsed{}
	seen := map[string]bool{}
	var walk func(nodeRaw json.RawMessage, fromBar bool)
	walk = func(nodeRaw json.RawMessage, fromBar bool) {
		if len(nodeRaw) == 0 {
			return
		}
		var node struct {
			Type     string            `json:"type"`
			Name     string            `json:"name"`
			URL      string            `json:"url"`
			Children []json.RawMessage `json:"children"`
		}
		if json.Unmarshal(nodeRaw, &node) != nil {
			return
		}
		if node.Type == "url" {
			clean := strings.TrimSpace(node.URL)
			low := strings.ToLower(clean)
			if isValidHttpURL(clean) && !seen[low] {
				seen[low] = true
				title := strings.TrimSpace(node.Name)
				if title == "" {
					title = shortHostLabel(clean)
				}
				if len([]rune(title)) > 120 {
					title = string([]rune(title)[:120])
				}
				out = append(out, chromeBookmarkParsed{Title: title, URL: clean, FromBar: fromBar})
			}
		}
		for _, child := range node.Children {
			walk(child, fromBar)
		}
	}
	if bar, ok := doc.Roots["bookmark_bar"]; ok {
		walk(bar, true)
	}
	if other, ok := doc.Roots["other"]; ok {
		walk(other, false)
	}
	if synced, ok := doc.Roots["synced"]; ok {
		walk(synced, false)
	}
	return out, nil
}

func detectChromeSearchEngine(prefsPath string) string {
	raw, err := os.ReadFile(prefsPath)
	if err != nil {
		return ""
	}
	var doc struct {
		DefaultSearchProviderData struct {
			TemplateURLData struct {
				ShortName string `json:"short_name"`
				URL       string `json:"url"`
			} `json:"template_url_data"`
		} `json:"default_search_provider_data"`
	}
	if json.Unmarshal(raw, &doc) != nil {
		return ""
	}
	probe := strings.ToLower(doc.DefaultSearchProviderData.TemplateURLData.ShortName + " " + doc.DefaultSearchProviderData.TemplateURLData.URL)
	switch {
	case strings.Contains(probe, "yandex") || strings.Contains(probe, "яндекс") || strings.Contains(probe, "ya.ru"):
		return "yandex"
	case strings.Contains(probe, "duckduckgo"):
		return "duckduckgo"
	case strings.Contains(probe, "google"):
		return "google"
	default:
		return ""
	}
}

func syncBookmarksToStandaloneProfile(bookmarks []chromeBookmarkParsed, engine string) int {
	if runtime.GOOS != "windows" {
		return 0
	}
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return 0
	}
	profileFile := filepath.Join(local, "LumaBrowser", "Profile", "browser.json")
	raw, err := os.ReadFile(profileFile)
	if err != nil {
		return 0
	}
	var doc map[string]interface{}
	if json.Unmarshal(raw, &doc) != nil {
		return 0
	}
	opts, ok := doc["options"].(map[string]interface{})
	if !ok || opts == nil {
		opts = map[string]interface{}{}
	}
	existingArr, _ := opts["bookmarks"].([]interface{})
	seen := map[string]bool{}
	for _, it := range existingArr {
		if m, ok := it.(map[string]interface{}); ok {
			if u, ok := m["url"].(string); ok {
				seen[strings.ToLower(strings.TrimRight(u, "/"))] = true
			}
		}
	}
	added := 0
	for _, bm := range bookmarks {
		key := strings.ToLower(strings.TrimRight(bm.URL, "/"))
		if seen[key] {
			continue
		}
		seen[key] = true
		existingArr = append(existingArr, map[string]interface{}{
			"title": bm.Title,
			"url":   bm.URL,
		})
		added++
	}
	opts["bookmarks"] = existingArr
	if engine != "" {
		switch engine {
		case "yandex":
			opts["engine"] = "Яндекс"
		case "duckduckgo":
			opts["engine"] = "DuckDuckGo"
		case "google":
			opts["engine"] = "Google"
		}
	}
	doc["options"] = opts
	if encoded, err := json.Marshal(doc); err == nil {
		tmp := profileFile + ".tmp"
		if os.WriteFile(tmp, encoded, 0o600) == nil {
			_ = os.Rename(tmp, profileFile)
		}
	}
	return added
}

func registerLumaBrowserImportRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/browser/chrome-profiles", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		customDir := strings.TrimSpace(r.URL.Query().Get("custom_dir"))
		profiles := discoverChromeProfiles(customDir)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":       true,
			"profiles": profiles,
		})
	})

	mux.HandleFunc("/api/kernel/browser/import-chrome", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ProfilePath        string `json:"profile_path"`
			CustomDir          string `json:"custom_dir"`
			Bookmarks          *bool  `json:"bookmarks"`
			SearchEngine       *bool  `json:"search_engine"`
			LaunchFullImporter bool   `json:"launch_full_importer"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}

		if req.LaunchFullImporter {
			pid, exePath, supported, err := launchStandaloneLumaBrowser("", true)
			if err == nil && supported {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"ok":                    true,
					"launched_full_browser": true,
					"pid":                   pid,
					"path":                  exePath,
				})
				return
			}
		}

		profileDir := strings.TrimSpace(req.ProfilePath)
		if profileDir == "" {
			profiles := discoverChromeProfiles(req.CustomDir)
			if len(profiles) == 0 {
				w.WriteHeader(http.StatusNotFound)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"ok":    false,
					"error": "Профили Google Chrome не найдены на этом ПК",
				})
				return
			}
			profileDir = profiles[0].Path
		}
		// Ensure selected directory exists and is a directory (basic path safety: must match discovered profile when no custom_dir provided).
		cleanDir := filepath.Clean(profileDir)
		allowed := false
		for _, p := range discoverChromeProfiles(req.CustomDir) {
			if filepath.Clean(p.Path) == cleanDir {
				allowed = true
				break
			}
		}
		if !allowed {
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":    false,
				"error": "Указанный путь не является обнаруженным профилем Chrome",
			})
			return
		}

		importBm := req.Bookmarks == nil || *req.Bookmarks
		importEngine := req.SearchEngine == nil || *req.SearchEngine

		var parsed []chromeBookmarkParsed
		if importBm {
			bmPath := filepath.Join(cleanDir, "Bookmarks")
			if fileExistsNonDir(bmPath) {
				if list, err := parseChromeBookmarksFile(bmPath); err == nil {
					parsed = list
				}
			}
		}
		detectedEngine := ""
		if importEngine {
			detectedEngine = detectChromeSearchEngine(filepath.Join(cleanDir, "Preferences"))
		}

		added := 0
		lumaBrowserMu.Lock()
		_ = loadLumaBrowserStateLocked()
		seen := map[string]bool{}
		for _, bm := range lumaBrowserState.Bookmarks {
			seen[strings.ToLower(strings.TrimRight(bm.URL, "/"))] = true
		}
		now := time.Now().UnixMilli()
		for i, bm := range parsed {
			key := strings.ToLower(strings.TrimRight(bm.URL, "/"))
			if seen[key] {
				continue
			}
			seen[key] = true
			lumaBrowserState.Bookmarks = append(lumaBrowserState.Bookmarks, LumaBrowserBookmark{
				ID:      fmt.Sprintf("bm_chr_%d_%d", now, i),
				Title:   bm.Title,
				URL:     bm.URL,
				Color:   "from-sky-500 to-indigo-600",
				AddedAt: now,
			})
			added++
		}
		if detectedEngine != "" {
			lumaBrowserState.Settings.SearchEngine = detectedEngine
		}
		saveLumaBrowserStateLocked()
		bookmarksCopy := append([]LumaBrowserBookmark{}, lumaBrowserState.Bookmarks...)
		settingsCopy := lumaBrowserState.Settings
		lumaBrowserMu.Unlock()

		syncedStandalone := syncBookmarksToStandaloneProfile(parsed, detectedEngine)

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                true,
			"profile_path":      cleanDir,
			"bookmarks_added":   added,
			"bookmarks_found":   len(parsed),
			"synced_standalone": syncedStandalone,
			"detected_engine":   detectedEngine,
			"bookmarks":         bookmarksCopy,
			"settings":          settingsCopy,
			"history_note":      "Полный импорт SQLite-истории и Top Sites доступен в отдельном приложении Luma Browser",
		})
	})
}
