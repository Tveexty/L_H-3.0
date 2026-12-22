package core

import (
	"encoding/binary"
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
	"unicode/utf16"
)

// ==================== LUMA OS 2.1.2: CHROME & YANDEX BROWSER DATA IMPORTER ====================
// Pure-Go cross-platform importer for Google Chrome, Yandex Browser, Chrome Beta & Chromium profiles:
// discovers profiles via Local State, parses SNSS session/open tabs, Bookmarks JSON & Preferences
// search engine, updates Luma Browser Companion state and syncs bookmarks into standalone LumaBrowser profile.
// NOTE: Never decrypts other browsers' os_crypt DPAPI/ABE password or cookie blobs.

type ChromeProfileSummary struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Path           string `json:"path"`
	BrowserName    string `json:"browser_name"`
	HasBookmarks   bool   `json:"has_bookmarks"`
	HasHistory     bool   `json:"has_history"`
	HasTopSites    bool   `json:"has_top_sites"`
	HasPreferences bool   `json:"has_preferences"`
	HasSessions    bool   `json:"has_sessions"`
	HasAutofill    bool   `json:"has_autofill"`
	HasLogins      bool   `json:"has_logins"`
}

type chromeBookmarkParsed struct {
	Title   string
	URL     string
	FromBar bool
}

type chromeTabParsed struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}

func chromeCandidateRoots(customDir string) []struct {
	label string
	root  string
} {
	if strings.TrimSpace(customDir) != "" {
		clean := filepath.Clean(strings.TrimSpace(customDir))
		label := "Google Chrome"
		low := strings.ToLower(clean)
		if strings.Contains(low, "yandex") {
			label = "Яндекс Браузер"
		}
		return []struct {
			label string
			root  string
		}{{label: label, root: clean}}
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
			{label: "Яндекс Браузер", root: filepath.Join(local, "Yandex", "YandexBrowser", "User Data")},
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
		{label: "Яндекс Браузер", root: filepath.Join(home, ".config", "yandex-browser")},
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

func hasChromiumSessionFiles(profileDir string) bool {
	sessionsDir := filepath.Join(profileDir, "Sessions")
	if entries, err := os.ReadDir(sessionsDir); err == nil {
		for _, ent := range entries {
			if ent.IsDir() {
				continue
			}
			low := strings.ToLower(ent.Name())
			if strings.HasPrefix(low, "session_") || strings.HasPrefix(low, "tabs_") {
				return true
			}
		}
	}
	for _, legacy := range []string{"Current Tabs", "Last Tabs", "Current Session", "Last Session"} {
		if fileExistsNonDir(filepath.Join(profileDir, legacy)) {
			return true
		}
	}
	return false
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
			hasSessions := hasChromiumSessionFiles(dir)
			hasAutofill := fileExistsNonDir(filepath.Join(dir, "Web Data"))
			hasLogins := fileExistsNonDir(filepath.Join(dir, "Login Data")) || fileExistsNonDir(filepath.Join(dir, "Ya Passman Data"))
			if !hasBm && !hasHist && !hasTop && !hasPrefs && !hasSessions && !hasAutofill && !hasLogins {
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
				HasSessions:    hasSessions,
				HasAutofill:    hasAutofill,
				HasLogins:      hasLogins,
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

func alignPickle4(n int) int {
	return (n + 3) &^ 3
}

func decodeSNSSUTF16LE(b []byte) string {
	if len(b) < 2 {
		return ""
	}
	units := make([]uint16, len(b)/2)
	for i := range units {
		units[i] = binary.LittleEndian.Uint16(b[i*2 : i*2+2])
	}
	return strings.TrimSpace(string(utf16.Decode(units)))
}

func parseSNSSBytes(buf []byte, navByTab map[int32]struct {
	index int32
	tab   chromeTabParsed
}, order *[]int32) {
	if len(buf) < 8 || string(buf[:4]) != "SNSS" {
		return
	}
	ver := int32(binary.LittleEndian.Uint32(buf[4:8]))
	if ver != 1 && ver != 3 {
		return
	}
	pos := 8
	for pos+2 <= len(buf) {
		recLen := int(binary.LittleEndian.Uint16(buf[pos : pos+2]))
		pos += 2
		if recLen < 1 || pos+recLen > len(buf) {
			break
		}
		cmdID := buf[pos]
		payloadStart := pos + 1
		payloadLen := recLen - 1
		pos += recLen

		if cmdID != 6 && cmdID != 1 {
			continue
		}
		if payloadLen < 16 {
			continue
		}
		pickleSize := int(binary.LittleEndian.Uint32(buf[payloadStart : payloadStart+4]))
		pStart := payloadStart + 4
		pEnd := payloadStart + payloadLen
		if pickleSize > 0 && pStart+pickleSize < pEnd {
			pEnd = pStart + pickleSize
		}
		if pStart+12 > pEnd {
			continue
		}
		tabID := int32(binary.LittleEndian.Uint32(buf[pStart : pStart+4]))
		navIdx := int32(binary.LittleEndian.Uint32(buf[pStart+4 : pStart+8]))
		urlLen := int(int32(binary.LittleEndian.Uint32(buf[pStart+8 : pStart+12])))
		cursor := pStart + 12
		if urlLen <= 0 || urlLen > 8192 || cursor+urlLen > pEnd {
			continue
		}
		rawURL := strings.TrimSpace(string(buf[cursor : cursor+urlLen]))
		cursor += alignPickle4(urlLen)
		if !isValidHttpURL(rawURL) {
			continue
		}
		title := ""
		if cursor+4 <= pEnd {
			titleChars := int(int32(binary.LittleEndian.Uint32(buf[cursor : cursor+4])))
			cursor += 4
			if titleChars > 0 && titleChars <= 1024 && cursor+titleChars*2 <= pEnd {
				title = decodeSNSSUTF16LE(buf[cursor : cursor+titleChars*2])
			}
		}
		if title == "" {
			title = shortHostLabel(rawURL)
		}
		runes := []rune(title)
		if len(runes) > 140 {
			title = string(runes[:140])
		}
		if prev, ok := navByTab[tabID]; !ok {
			navByTab[tabID] = struct {
				index int32
				tab   chromeTabParsed
			}{index: navIdx, tab: chromeTabParsed{Title: title, URL: rawURL}}
			*order = append(*order, tabID)
		} else if navIdx >= prev.index {
			navByTab[tabID] = struct {
				index int32
				tab   chromeTabParsed
			}{index: navIdx, tab: chromeTabParsed{Title: title, URL: rawURL}}
		}
	}
}

func parseChromiumSessionTabs(profileDir string) []chromeTabParsed {
	const maxBytes = 16 * 1024 * 1024
	const maxTabs = 35
	var candidates []string

	sessionsDir := filepath.Join(profileDir, "Sessions")
	if entries, err := os.ReadDir(sessionsDir); err == nil {
		type fileEntry struct {
			path string
			mod  time.Time
		}
		var sessFiles, tabFiles []fileEntry
		for _, ent := range entries {
			if ent.IsDir() {
				continue
			}
			info, err := ent.Info()
			if err != nil {
				continue
			}
			low := strings.ToLower(ent.Name())
			full := filepath.Join(sessionsDir, ent.Name())
			if strings.HasPrefix(low, "session_") {
				sessFiles = append(sessFiles, fileEntry{path: full, mod: info.ModTime()})
			} else if strings.HasPrefix(low, "tabs_") {
				tabFiles = append(tabFiles, fileEntry{path: full, mod: info.ModTime()})
			}
		}
		sort.Slice(sessFiles, func(i, j int) bool { return sessFiles[i].mod.After(sessFiles[j].mod) })
		sort.Slice(tabFiles, func(i, j int) bool { return tabFiles[i].mod.After(tabFiles[j].mod) })
		for i := 0; i < len(sessFiles) && i < 2; i++ {
			candidates = append(candidates, sessFiles[i].path)
		}
		for i := 0; i < len(tabFiles) && i < 2; i++ {
			candidates = append(candidates, tabFiles[i].path)
		}
	}
	for _, legacy := range []string{"Current Tabs", "Last Tabs", "Current Session", "Last Session"} {
		full := filepath.Join(profileDir, legacy)
		if fileExistsNonDir(full) {
			candidates = append(candidates, full)
		}
	}

	out := []chromeTabParsed{}
	seenURLs := map[string]bool{}
	for _, path := range candidates {
		if len(out) >= maxTabs {
			break
		}
		f, err := os.Open(path)
		if err != nil {
			continue
		}
		buf, err := io.ReadAll(io.LimitReader(f, maxBytes))
		_ = f.Close()
		if err != nil || len(buf) < 8 {
			continue
		}
		navByTab := map[int32]struct {
			index int32
			tab   chromeTabParsed
		}{}
		var order []int32
		parseSNSSBytes(buf, navByTab, &order)
		for _, id := range order {
			if len(out) >= maxTabs {
				break
			}
			item := navByTab[id].tab
			key := strings.ToLower(strings.TrimRight(item.URL, "/"))
			if !seenURLs[key] {
				seenURLs[key] = true
				out = append(out, item)
			}
		}
	}
	return out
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

func syncBookmarksToStandaloneProfile(bookmarks []chromeBookmarkParsed, tabs []chromeTabParsed, engine string) int {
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
	if len(tabs) > 0 {
		sessArr, _ := doc["session"].([]interface{})
		seenSess := map[string]bool{}
		for _, s := range sessArr {
			if u, ok := s.(string); ok {
				seenSess[strings.ToLower(strings.TrimRight(u, "/"))] = true
			}
		}
		for _, t := range tabs {
			key := strings.ToLower(strings.TrimRight(t.URL, "/"))
			if seenSess[key] {
				continue
			}
			seenSess[key] = true
			sessArr = append(sessArr, t.URL)
		}
		doc["session"] = sessArr
	}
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
			Tabs               *bool  `json:"tabs"`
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
					"error": "Профили Google Chrome и Яндекс Браузер не найдены на этом ПК",
				})
				return
			}
			profileDir = profiles[0].Path
		}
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
				"error": "Указанный путь не является обнаруженным профилем браузера",
			})
			return
		}

		importBm := req.Bookmarks == nil || *req.Bookmarks
		importTabs := req.Tabs == nil || *req.Tabs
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
		var importedTabs []chromeTabParsed
		if importTabs {
			importedTabs = parseChromiumSessionTabs(cleanDir)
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

		syncedStandalone := syncBookmarksToStandaloneProfile(parsed, importedTabs, detectedEngine)

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                true,
			"profile_path":      cleanDir,
			"bookmarks_added":   added,
			"bookmarks_found":   len(parsed),
			"tabs_found":        len(importedTabs),
			"imported_tabs":     importedTabs,
			"synced_standalone": syncedStandalone,
			"detected_engine":   detectedEngine,
			"bookmarks":         bookmarksCopy,
			"settings":          settingsCopy,
			"history_note":      "Полный импорт истории, автозаполнения, сайтов аккаунтов и CSV-паролей (DPAPI) доступен в отдельном приложении Luma Browser",
		})
	})
}
