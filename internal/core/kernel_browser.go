package core

import (
	"crypto/sha256"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.1.0: LUMA BROWSER BACKEND ====================
// Persistent state for Luma Browser (bookmarks, history, settings, omnibox suggestions)
// plus native Chromium WebView2 viewport orchestration (ZERO iframe/CORS blocking on Windows!).

type LumaBrowserBookmark struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	URL     string `json:"url"`
	Icon    string `json:"icon,omitempty"`
	Color   string `json:"color,omitempty"`
	AddedAt int64  `json:"added_at"`
}

type LumaBrowserHistoryItem struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	URL       string `json:"url"`
	VisitedAt int64  `json:"visited_at"`
}

type LumaBrowserSettings struct {
	HomeURL              string `json:"home_url"`
	SearchEngine         string `json:"search_engine"` // google | yandex | duckduckgo | bing
	AdShield             bool   `json:"ad_shield"`
	BlockTrackers        bool   `json:"block_trackers"`
	PreferNativeChromium bool   `json:"prefer_native_chromium"`
	DefaultForLinks      bool   `json:"default_for_links"`
}

type LumaBrowserState struct {
	Settings  LumaBrowserSettings      `json:"settings"`
	Bookmarks []LumaBrowserBookmark    `json:"bookmarks"`
	History   []LumaBrowserHistoryItem `json:"history"`
}

var (
	lumaBrowserMu     sync.RWMutex
	lumaBrowserLoaded bool
	lumaBrowserState  LumaBrowserState
)

func lumaBrowserStatePath() string {
	return filepath.Join(resolveEternalLumaDir(), "luma_browser_state.json")
}

func defaultLumaBrowserState() LumaBrowserState {
	now := time.Now().UnixMilli()
	return LumaBrowserState{
		Settings: LumaBrowserSettings{
			HomeURL:              "luma://home",
			SearchEngine:         "duckduckgo",
			AdShield:             true,
			BlockTrackers:        true,
			PreferNativeChromium: true,
			DefaultForLinks:      true,
		},
		Bookmarks: []LumaBrowserBookmark{
			{ID: "bm_google", Title: "Google", URL: "https://www.google.com", Color: "from-blue-500 to-cyan-500", AddedAt: now},
			{ID: "bm_yt", Title: "YouTube", URL: "https://www.youtube.com", Color: "from-red-500 to-rose-600", AddedAt: now},
			{ID: "bm_gh", Title: "GitHub", URL: "https://github.com/Tveexty/L_H-3.0", Color: "from-zinc-700 to-slate-900", AddedAt: now},
			{ID: "bm_wiki", Title: "Википедия", URL: "https://ru.wikipedia.org", Color: "from-slate-500 to-zinc-700", AddedAt: now},
			{ID: "bm_ddg", Title: "DuckDuckGo", URL: "https://html.duckduckgo.com/html/", Color: "from-orange-500 to-amber-500", AddedAt: now},
			{ID: "bm_ya", Title: "Яндекс", URL: "https://ya.ru", Color: "from-amber-500 to-red-500", AddedAt: now},
		},
		History: []LumaBrowserHistoryItem{},
	}
}

func loadLumaBrowserStateLocked() LumaBrowserState {
	if lumaBrowserLoaded {
		return lumaBrowserState
	}
	lumaBrowserLoaded = true
	lumaBrowserState = defaultLumaBrowserState()
	if raw, err := os.ReadFile(lumaBrowserStatePath()); err == nil && len(raw) > 2 {
		var parsed LumaBrowserState
		if json.Unmarshal(raw, &parsed) == nil {
			if parsed.Settings.SearchEngine != "" {
				lumaBrowserState.Settings = parsed.Settings
			}
			if parsed.Bookmarks != nil {
				lumaBrowserState.Bookmarks = parsed.Bookmarks
			}
			if parsed.History != nil {
				lumaBrowserState.History = parsed.History
			}
		}
	}
	if lumaBrowserState.Bookmarks == nil {
		lumaBrowserState.Bookmarks = []LumaBrowserBookmark{}
	}
	if lumaBrowserState.History == nil {
		lumaBrowserState.History = []LumaBrowserHistoryItem{}
	}
	return lumaBrowserState
}

func saveLumaBrowserStateLocked() {
	if len(lumaBrowserState.History) > 300 {
		lumaBrowserState.History = lumaBrowserState.History[:300]
	}
	if raw, err := json.MarshalIndent(lumaBrowserState, "", "  "); err == nil {
		_ = os.WriteFile(lumaBrowserStatePath(), raw, 0o600)
	}
}

func isLumaBrowserAdShieldEnabled() bool {
	lumaBrowserMu.RLock()
	if lumaBrowserLoaded {
		v := lumaBrowserState.Settings.AdShield
		lumaBrowserMu.RUnlock()
		return v
	}
	lumaBrowserMu.RUnlock()
	lumaBrowserMu.Lock()
	st := loadLumaBrowserStateLocked()
	lumaBrowserMu.Unlock()
	return st.Settings.AdShield
}

func fetchBrowserSuggestions(query string) []string {
	q := strings.TrimSpace(query)
	if q == "" {
		return []string{}
	}
	client := &http.Client{Timeout: 2500 * time.Millisecond}
	// DuckDuckGo AC endpoint returns JSON array: [query, [suggestions...]] or [{phrase: "..."}, ...]
	endpoint := "https://duckduckgo.com/ac/?q=" + url.QueryEscape(q) + "&kl=ru-ru&type=list"
	req, err := http.NewRequest(http.MethodGet, endpoint, nil)
	if err != nil {
		return []string{}
	}
	req.Header.Set("User-Agent", "LumaBrowser/3.5.0")
	resp, err := client.Do(req)
	if err != nil {
		return []string{}
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return []string{}
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 128*1024))
	if err != nil {
		return []string{}
	}
	var listResp []interface{}
	if json.Unmarshal(raw, &listResp) == nil && len(listResp) >= 2 {
		if arr, ok := listResp[1].([]interface{}); ok {
			out := make([]string, 0, len(arr))
			for _, item := range arr {
				if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
					out = append(out, s)
					if len(out) >= 7 {
						break
					}
				}
			}
			if len(out) > 0 {
				return out
			}
		}
	}
	return []string{}
}

func registerLumaBrowserRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/browser/state", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Settings  *LumaBrowserSettings  `json:"settings"`
				Bookmarks []LumaBrowserBookmark `json:"bookmarks"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 256*1024)).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			lumaBrowserMu.Lock()
			st := loadLumaBrowserStateLocked()
			if req.Settings != nil {
				s := *req.Settings
				switch strings.ToLower(strings.TrimSpace(s.SearchEngine)) {
				case "google", "yandex", "duckduckgo", "bing":
					s.SearchEngine = strings.ToLower(strings.TrimSpace(s.SearchEngine))
				default:
					s.SearchEngine = "duckduckgo"
				}
				if strings.TrimSpace(s.HomeURL) == "" {
					s.HomeURL = "luma://home"
				}
				lumaBrowserState.Settings = s
			}
			if req.Bookmarks != nil {
				lumaBrowserState.Bookmarks = req.Bookmarks
			}
			saveLumaBrowserStateLocked()
			st = lumaBrowserState
			lumaBrowserMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":               true,
				"state":            st,
				"native_supported": isLumaBrowserNativeSupported(),
			})
			return
		}
		lumaBrowserMu.Lock()
		st := loadLumaBrowserStateLocked()
		lumaBrowserMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"state":            st,
			"native_supported": isLumaBrowserNativeSupported(),
		})
	})

	mux.HandleFunc("/api/kernel/browser/bookmarks/toggle", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Title string `json:"title"`
			URL   string `json:"url"`
			Color string `json:"color"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		cleanURL := strings.TrimSpace(req.URL)
		if cleanURL == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "empty url"})
			return
		}
		lumaBrowserMu.Lock()
		_ = loadLumaBrowserStateLocked()
		removed := false
		next := make([]LumaBrowserBookmark, 0, len(lumaBrowserState.Bookmarks)+1)
		for _, bm := range lumaBrowserState.Bookmarks {
			if strings.EqualFold(strings.TrimRight(bm.URL, "/"), strings.TrimRight(cleanURL, "/")) {
				removed = true
				continue
			}
			next = append(next, bm)
		}
		if !removed {
			title := strings.TrimSpace(req.Title)
			if title == "" {
				if u, err := url.Parse(cleanURL); err == nil && u.Hostname() != "" {
					title = u.Hostname()
				} else {
					title = cleanURL
				}
			}
			color := strings.TrimSpace(req.Color)
			if color == "" {
				color = "from-blue-500 to-indigo-600"
			}
			next = append(next, LumaBrowserBookmark{
				ID:      fmt.Sprintf("bm_%d", time.Now().UnixNano()),
				Title:   title,
				URL:     cleanURL,
				Color:   color,
				AddedAt: time.Now().UnixMilli(),
			})
		}
		lumaBrowserState.Bookmarks = next
		saveLumaBrowserStateLocked()
		bookmarks := lumaBrowserState.Bookmarks
		lumaBrowserMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"bookmarked": !removed,
			"bookmarks":  bookmarks,
		})
	})

	mux.HandleFunc("/api/kernel/browser/history/add", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Title string `json:"title"`
			URL   string `json:"url"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		cleanURL := strings.TrimSpace(req.URL)
		if cleanURL == "" || strings.HasPrefix(cleanURL, "luma://") {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
			return
		}
		title := strings.TrimSpace(req.Title)
		if title == "" {
			title = cleanURL
		}
		entry := LumaBrowserHistoryItem{
			ID:        fmt.Sprintf("h_%d", time.Now().UnixNano()),
			Title:     title,
			URL:       cleanURL,
			VisitedAt: time.Now().UnixMilli(),
		}
		lumaBrowserMu.Lock()
		_ = loadLumaBrowserStateLocked()
		filtered := make([]LumaBrowserHistoryItem, 0, len(lumaBrowserState.History)+1)
		filtered = append(filtered, entry)
		for _, h := range lumaBrowserState.History {
			if len(filtered) >= 1 && h.URL == cleanURL && (entry.VisitedAt-h.VisitedAt) < 10_000 {
				continue
			}
			filtered = append(filtered, h)
			if len(filtered) >= 250 {
				break
			}
		}
		lumaBrowserState.History = filtered
		saveLumaBrowserStateLocked()
		hist := lumaBrowserState.History
		lumaBrowserMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"history": hist,
		})
	})

	mux.HandleFunc("/api/kernel/browser/history/clear", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		lumaBrowserMu.Lock()
		_ = loadLumaBrowserStateLocked()
		lumaBrowserState.History = []LumaBrowserHistoryItem{}
		saveLumaBrowserStateLocked()
		lumaBrowserMu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":      true,
			"history": []LumaBrowserHistoryItem{},
		})
	})

	mux.HandleFunc("/api/kernel/browser/suggest", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":          true,
			"query":       q,
			"suggestions": fetchBrowserSuggestions(q),
		})
	})

	mux.HandleFunc("/api/kernel/browser/native", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			_ = json.NewEncoder(w).Encode(handleLumaBrowserNativeAction("status", "", false, 0, 0, 0, 0))
			return
		}
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action   string `json:"action"`
			URL      string `json:"url"`
			AdShield *bool  `json:"ad_shield"`
			X        int    `json:"x"`
			Y        int    `json:"y"`
			W        int    `json:"w"`
			H        int    `json:"h"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		shield := isLumaBrowserAdShieldEnabled()
		if req.AdShield != nil {
			shield = *req.AdShield
		}
		_ = json.NewEncoder(w).Encode(handleLumaBrowserNativeAction(req.Action, req.URL, shield, req.X, req.Y, req.W, req.H))
	})

	mux.HandleFunc("/api/kernel/browser/standalone", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			_ = json.NewEncoder(w).Encode(getStandaloneLumaBrowserStatus())
			return
		}
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action     string `json:"action"`
			URL        string `json:"url"`
			OpenImport bool   `json:"open_import"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		switch strings.ToLower(strings.TrimSpace(req.Action)) {
		case "", "status":
			_ = json.NewEncoder(w).Encode(getStandaloneLumaBrowserStatus())
		case "launch", "open", "incognito":
			exe := findStandaloneLumaBrowserExe()
			if exe == "" {
				st := getStandaloneLumaBrowserStatus()
				st["ok"] = false
				st["launched"] = false
				st["error"] = "LumaBrowser.exe ещё не скачан"
				_ = json.NewEncoder(w).Encode(st)
				return
			}
			pid, exePath, supported, err := launchStandaloneLumaBrowser(req.URL, req.OpenImport, strings.EqualFold(strings.TrimSpace(req.Action), "incognito"))
			st := getStandaloneLumaBrowserStatus()
			st["supported"] = supported
			st["path"] = exePath
			if err != nil {
				st["ok"] = false
				st["launched"] = false
				st["error"] = err.Error()
			} else {
				st["ok"] = true
				st["launched"] = true
				st["pid"] = pid
			}
			_ = json.NewEncoder(w).Encode(st)
		case "import_chrome":
			exe := findStandaloneLumaBrowserExe()
			if exe == "" {
				st := getStandaloneLumaBrowserStatus()
				st["ok"] = false
				st["launched"] = false
				st["error"] = "LumaBrowser.exe ещё не скачан"
				_ = json.NewEncoder(w).Encode(st)
				return
			}
			pid, exePath, supported, err := launchStandaloneLumaBrowser("", true)
			st := getStandaloneLumaBrowserStatus()
			st["supported"] = supported
			st["path"] = exePath
			if err != nil {
				st["ok"] = false
				st["launched"] = false
				st["error"] = err.Error()
			} else {
				st["ok"] = true
				st["launched"] = true
				st["pid"] = pid
			}
			_ = json.NewEncoder(w).Encode(st)
		case "uninstall":
			target := standaloneLumaBrowserInstallTarget()
			lbInstallMu.Lock()
			if lbInstallDownloading || !strings.EqualFold(target, findStandaloneLumaBrowserExe()) || !matchesBrowserRelease(target) {
				lbInstallMu.Unlock()
				_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "Удалять можно только установленную Luma Store копию"})
				return
			}
			err := os.Remove(target)
			lbInstallMu.Unlock()
			if err != nil {
				_ = json.NewEncoder(w).Encode(map[string]any{"ok": false, "error": "Закройте браузер и повторите попытку"})
				return
			}
			_ = json.NewEncoder(w).Encode(getStandaloneLumaBrowserStatus())
		case "install", "download":
			started := startStandaloneLumaBrowserDownload()
			st := getStandaloneLumaBrowserStatus()
			st["ok"] = true
			st["started"] = started
			_ = json.NewEncoder(w).Encode(st)
		default:
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "unknown standalone action"})
		}
	})

	registerLumaBrowserImportRoutes(mux)
}

//go:embed browser_release.sha256
var browserReleaseHash string

//go:embed browser_35.sha256
var browser35Hash string

// The optional companion built with the shell has a separate pin from the public download.
var browserCompanionHash string

// Older browsers silently ignore --incognito. Never pass private requests to them.
func matchesBrowserRelease(exe string) bool {
	return browserFileVersion(exe) != ""
}

func browserFileVersion(exe string) string {
	f, err := os.Open(exe)
	if err != nil {
		return ""
	}
	defer f.Close()
	h := sha256.New()
	if _, err = io.Copy(h, f); err != nil {
		return ""
	}
	sum := fmt.Sprintf("%x", h.Sum(nil))
	if sum == browserCompanionHash || sum == strings.TrimSpace(browser35Hash) {
		return "3.5.0"
	}
	if sum == strings.TrimSpace(browserReleaseHash) {
		return "3.4.0"
	}
	return ""
}

const betaBrowserName = "LumaBrowser_H26.12.10.exe"

func browserDownloadURL() string {
	const base = "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/"
	if isBetaChannel() {
		return base + "beta/" + betaBrowserName
	}
	return base + "builds/browser-3.5.0/LumaBrowser.exe"
}

var (
	lbInstallMu          sync.Mutex
	lbInstallDownloading bool
	lbInstallDownloaded  int64
	lbInstallTotal       int64
	lbInstallError       string
)

func getStandaloneLumaBrowserStatus() map[string]interface{} {
	exe := findStandaloneLumaBrowserExe()
	version := ""
	if filepath.Base(exe) == betaBrowserName {
		version = "2.2.1-beta"
	} else if exe != "" {
		version = browserFileVersion(exe)
	}
	lbInstallMu.Lock()
	downloading := lbInstallDownloading
	dlBytes := lbInstallDownloaded
	totalBytes := lbInstallTotal
	dlErr := lbInstallError
	lbInstallMu.Unlock()

	pct := 0
	if totalBytes > 0 {
		pct = int(dlBytes * 100 / totalBytes)
		if pct > 100 {
			pct = 100
		}
	}
	return map[string]interface{}{
		"ok":               true,
		"installed":        exe != "",
		"managed":          (version == "3.4.0" || version == "3.5.0") && strings.EqualFold(exe, standaloneLumaBrowserInstallTarget()),
		"path":             exe,
		"supported":        isLumaBrowserNativeSupported(),
		"version":          version,
		"download_url":     browserDownloadURL(),
		"downloading":      downloading,
		"bytes_downloaded": dlBytes,
		"total_bytes":      totalBytes,
		"progress_pct":     pct,
		"error":            dlErr,
	}
}

func startStandaloneLumaBrowserDownload() bool {
	lbInstallMu.Lock()
	if lbInstallDownloading {
		lbInstallMu.Unlock()
		return false
	}
	lbInstallDownloading = true
	lbInstallDownloaded = 0
	lbInstallTotal = 0
	lbInstallError = ""
	lbInstallMu.Unlock()

	go func() {
		defer func() {
			lbInstallMu.Lock()
			lbInstallDownloading = false
			lbInstallMu.Unlock()
		}()
		target := standaloneLumaBrowserInstallTarget()
		if err := os.MkdirAll(filepath.Dir(target), 0o700); err != nil {
			lbInstallMu.Lock()
			lbInstallError = err.Error()
			lbInstallMu.Unlock()
			return
		}
		client := &http.Client{Timeout: 5 * time.Minute}
		resp, err := client.Get(browserDownloadURL())
		if err != nil {
			lbInstallMu.Lock()
			lbInstallError = err.Error()
			lbInstallMu.Unlock()
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			lbInstallMu.Lock()
			lbInstallError = fmt.Sprintf("Ошибка загрузки: HTTP %d", resp.StatusCode)
			lbInstallMu.Unlock()
			return
		}
		lbInstallMu.Lock()
		lbInstallTotal = resp.ContentLength
		lbInstallMu.Unlock()

		tmpPath := target + ".tmp"
		out, err := os.OpenFile(tmpPath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
		if err != nil {
			lbInstallMu.Lock()
			lbInstallError = err.Error()
			lbInstallMu.Unlock()
			return
		}
		buf := make([]byte, 64*1024)
		var written int64
		for {
			n, rerr := resp.Body.Read(buf)
			if n > 0 {
				if _, werr := out.Write(buf[:n]); werr != nil {
					_ = out.Close()
					_ = os.Remove(tmpPath)
					lbInstallMu.Lock()
					lbInstallError = werr.Error()
					lbInstallMu.Unlock()
					return
				}
				written += int64(n)
				lbInstallMu.Lock()
				lbInstallDownloaded = written
				lbInstallMu.Unlock()
			}
			if rerr == io.EOF {
				break
			}
			if rerr != nil {
				_ = out.Close()
				_ = os.Remove(tmpPath)
				lbInstallMu.Lock()
				lbInstallError = rerr.Error()
				lbInstallMu.Unlock()
				return
			}
		}
		if err := out.Close(); err != nil || written < 1024*1024 || (resp.ContentLength > 0 && resp.ContentLength != written) {
			_ = os.Remove(tmpPath)
			lbInstallMu.Lock()
			lbInstallError = "Загруженный файл LumaBrowser.exe повреждён или слишком мал"
			lbInstallMu.Unlock()
			return
		}
		if !isBetaChannel() && browserFileVersion(tmpPath) != "3.5.0" {
			_ = os.Remove(tmpPath)
			lbInstallMu.Lock()
			lbInstallError = "SHA-256 Luma Browser не совпадает с ожидаемой версией"
			lbInstallMu.Unlock()
			return
		}
		if err := os.Rename(tmpPath, target); err != nil {
			_ = os.Remove(tmpPath)
			lbInstallMu.Lock()
			lbInstallError = err.Error()
			lbInstallMu.Unlock()
			return
		}
	}()
	return true
}
