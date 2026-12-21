package core

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS BETA H26.12.8: CIRCLEX SEARCH ENGINE ====================
// Complete, unbreakable desktop Circle to Search backend inspired by CircleX Search:
//  - Privacy-first temporary crop storage under %TEMP%/LumaCircleX with immediate auto-deletion
//    on new selection, overlay close, AND startup crash-recovery sweep
//  - Direct Google Lens upload (https://lens.google.com/v3/upload with SOCS cookie) + WinRT OCR
//  - Real server-side web search results (DuckDuckGo HTML + Wikipedia API) so the results panel
//    ALWAYS renders rich clickable results (NEVER a blank broken SPA iframe!)
//  - Native Windows WebView2 integrated browser panel (/api/kernel/circlex/native-panel) so
//    Google Lens & any website render at their TRUE HTTPS origin with ZERO CORS/X-Frame-Options errors
//  - Capture-behind-Luma endpoint (/api/kernel/circlex/capture-behind) to freeze Windows apps behind Luma
//  - Customizable global hotkey & theme configuration persisted under %APPDATA%/LumaOS/circlex_config.json

type CircleXConfig struct {
	Hotkey              string `json:"hotkey"`                 // default: "Ctrl+Shift+C"
	Theme               string `json:"theme"`                  // "auto" | "dark" | "light"
	AutoQR              bool   `json:"auto_qr"`                // automatically detect single/multiple QR codes
	DefaultEngine       string `json:"default_engine"`         // "google_lens" | "yandex" | "luma_ai"
	SoundEnabled        bool   `json:"sound_enabled"`
	Language            string `json:"language"`               // "ru" | "en" | "auto"
	AutoOpenNativePanel bool   `json:"auto_open_native_panel"` // open real Google Lens WebView2 window automatically
}

type CircleXLensRequest struct {
	ImageBase64 string `json:"image_base64"`
	Query       string `json:"query"`
	Language    string `json:"language"`
	GestureKind string `json:"gesture_kind"` // circle | scribble | underline | box
}

type CircleXSearchBarRequest struct {
	Input  string `json:"input"`
	Engine string `json:"engine"` // google | duckduckgo | yandex
}

type CircleXWebResult struct {
	Title   string `json:"title"`
	URL     string `json:"url"`
	Snippet string `json:"snippet"`
	Domain  string `json:"domain"`
	Source  string `json:"source"`
}

var (
	circleXCfgMu     sync.RWMutex
	circleXCfgLoaded bool
	circleXCfg       CircleXConfig

	circleXProxyOnce   sync.Once
	circleXProxyClient *http.Client

	reCircleXHeadOpen   = regexp.MustCompile(`(?i)<head(\s[^>]*)?>`)
	reCircleXBodyEnd    = regexp.MustCompile(`(?i)</body>`)
	reCircleXMetaCSP    = regexp.MustCompile(`(?i)<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>`)
	reDDGResultLink     = regexp.MustCompile(`(?is)<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>(.*?)</a>`)
	reDDGResultSnippet  = regexp.MustCompile(`(?is)class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</(?:a|div|span)>`)
	reHTMLTagsStrip      = regexp.MustCompile(`(?s)<[^>]+>`)
	reWhitespaceCollapse = regexp.MustCompile(`\s+`)
	reLensLink           = regexp.MustCompile(`https://lens\.google\.com/search\?[^"'<>\s]+`)
)

func circleXTempDir() string {
	dir := filepath.Join(os.TempDir(), "LumaCircleX")
	_ = os.MkdirAll(dir, 0o700)
	return dir
}

// SweepCircleXTempCaptures permanently deletes all temporary screen captures (privacy + crash recovery).
func SweepCircleXTempCaptures() int {
	dir := circleXTempDir()
	entries, err := os.ReadDir(dir)
	if err != nil {
		return 0
	}
	removed := 0
	for _, e := range entries {
		if err := os.RemoveAll(filepath.Join(dir, e.Name())); err == nil {
			removed++
		}
	}
	return removed
}

func circleXConfigPath() string {
	return filepath.Join(resolveEternalLumaDir(), "circlex_config.json")
}

func defaultCircleXConfig() CircleXConfig {
	return CircleXConfig{
		Hotkey:              "Ctrl+Shift+C",
		Theme:               "auto",
		AutoQR:              true,
		DefaultEngine:       "google_lens",
		SoundEnabled:        true,
		Language:            "ru",
		AutoOpenNativePanel: false,
	}
}

func LoadCircleXConfig() CircleXConfig {
	circleXCfgMu.Lock()
	defer circleXCfgMu.Unlock()
	if circleXCfgLoaded {
		return circleXCfg
	}
	circleXCfgLoaded = true
	circleXCfg = defaultCircleXConfig()
	if raw, err := os.ReadFile(circleXConfigPath()); err == nil && len(raw) > 2 {
		var parsed CircleXConfig
		if json.Unmarshal(raw, &parsed) == nil {
			if strings.TrimSpace(parsed.Hotkey) != "" {
				circleXCfg.Hotkey = strings.TrimSpace(parsed.Hotkey)
			}
			if parsed.Theme == "auto" || parsed.Theme == "dark" || parsed.Theme == "light" {
				circleXCfg.Theme = parsed.Theme
			}
			if parsed.DefaultEngine == "google_lens" || parsed.DefaultEngine == "yandex" || parsed.DefaultEngine == "luma_ai" {
				circleXCfg.DefaultEngine = parsed.DefaultEngine
			}
			if parsed.Language != "" {
				circleXCfg.Language = parsed.Language
			}
			circleXCfg.AutoQR = parsed.AutoQR
			circleXCfg.SoundEnabled = parsed.SoundEnabled
			circleXCfg.AutoOpenNativePanel = parsed.AutoOpenNativePanel
		}
	}
	updateCircleXHookCombo(circleXCfg.Hotkey)
	return circleXCfg
}

func SaveCircleXConfig(cfg CircleXConfig) CircleXConfig {
	circleXCfgMu.Lock()
	defer circleXCfgMu.Unlock()
	def := defaultCircleXConfig()
	if strings.TrimSpace(cfg.Hotkey) == "" {
		cfg.Hotkey = def.Hotkey
	}
	if cfg.Theme != "auto" && cfg.Theme != "dark" && cfg.Theme != "light" {
		cfg.Theme = def.Theme
	}
	if cfg.DefaultEngine != "google_lens" && cfg.DefaultEngine != "yandex" && cfg.DefaultEngine != "luma_ai" {
		cfg.DefaultEngine = def.DefaultEngine
	}
	if strings.TrimSpace(cfg.Language) == "" {
		cfg.Language = def.Language
	}
	circleXCfg = cfg
	circleXCfgLoaded = true
	if raw, err := json.MarshalIndent(cfg, "", "  "); err == nil {
		_ = os.WriteFile(circleXConfigPath(), raw, 0o600)
	}
	updateCircleXHookCombo(cfg.Hotkey)
	return cfg
}

func getCircleXHTTPClient() *http.Client {
	circleXProxyOnce.Do(func() {
		jar, _ := cookiejar.New(nil)
		// Seed standard EU/EEA non-personalized preference cookie so Google Lens redirects cleanly
		if gURL, err := url.Parse("https://google.com"); err == nil && jar != nil {
			jar.SetCookies(gURL, []*http.Cookie{
				{Name: "SOCS", Value: "CAESHAgBEhJnd3NfMjAyNDA4MTUtMF9SQzIaAnJ1IAEaBgiA_b22Bg", Domain: ".google.com", Path: "/"},
				{Name: "CONSENT", Value: "YES+cb.20240815-07-p0.ru+FX+410", Domain: ".google.com", Path: "/"},
			})
		}
		if lURL, err := url.Parse("https://lens.google.com"); err == nil && jar != nil {
			jar.SetCookies(lURL, []*http.Cookie{
				{Name: "SOCS", Value: "CAESHAgBEhJnd3NfMjAyNDA4MTUtMF9SQzIaAnJ1IAEaBgiA_b22Bg", Domain: ".google.com", Path: "/"},
			})
		}
		circleXProxyClient = &http.Client{
			Timeout: 16 * time.Second,
			Jar:     jar,
		}
	})
	return circleXProxyClient
}

// isBlockedProxyTarget blocks localhost, private LAN, and link-local addresses to prevent SSRF.
func isBlockedProxyTarget(rawURL string) (*url.URL, error) {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return nil, fmt.Errorf("invalid url")
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "http" && scheme != "https" {
		return nil, fmt.Errorf("unsupported scheme")
	}
	host := strings.ToLower(strings.TrimSpace(u.Hostname()))
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return nil, fmt.Errorf("blocked local host")
	}
	if ip := net.ParseIP(host); ip != nil {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
			return nil, fmt.Errorf("blocked private IP")
		}
	}
	return u, nil
}

// uploadCropToGoogleLens uploads a cropped JPEG image directly to Google Lens (lens.google.com/v3/upload)
// and resolves the live Lens search results URL!
func uploadCropToGoogleLens(jpegBytes []byte, hl string) (lensURL string, err error) {
	if len(jpegBytes) == 0 {
		return "", fmt.Errorf("empty image")
	}
	if hl == "" || hl == "auto" {
		hl = "ru"
	}

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, err := mw.CreateFormFile("encoded_image", "circlex_crop.jpg")
	if err != nil {
		return "", err
	}
	if _, err := part.Write(jpegBytes); err != nil {
		return "", err
	}
	_ = mw.Close()

	st := time.Now().UnixMilli()
	endpoint := fmt.Sprintf("https://lens.google.com/v3/upload?hl=%s&re=df&st=%d&ep=subb", url.QueryEscape(hl), st)
	req, err := http.NewRequest(http.MethodPost, endpoint, &body)
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
	req.Header.Set("Accept-Language", hl+",en-US;q=0.9,en;q=0.8")
	req.Header.Set("Origin", "https://lens.google.com")
	req.Header.Set("Referer", "https://lens.google.com/")
	req.Header.Set("Cookie", "SOCS=CAESHAgBEhJnd3NfMjAyNDA4MTUtMF9SQzIaAnJ1IAEaBgiA_b22Bg")

	noRedirectClient := &http.Client{
		Timeout: 10 * time.Second,
		Jar:     getCircleXHTTPClient().Jar,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	resp, err := noRedirectClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if loc := strings.TrimSpace(resp.Header.Get("Location")); loc != "" {
		if strings.HasPrefix(loc, "/") {
			loc = "https://lens.google.com" + loc
		}
		// Unwrap EU consent.google.com?continue=<actual_lens_url> cleanly if returned
		if strings.Contains(loc, "consent.google.com") {
			if u, perr := url.Parse(loc); perr == nil {
				if cont := u.Query().Get("continue"); strings.HasPrefix(cont, "https://lens.google.com") {
					return cont, nil
				}
			}
		}
		return loc, nil
	}

	snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 128*1024))
	bodyText := string(snippet)
	if match := reLensLink.FindString(bodyText); match != "" {
		return strings.ReplaceAll(match, "&amp;", "&"), nil
	}
	return "", fmt.Errorf("google lens upload returned status %d", resp.StatusCode)
}

func cleanHTMLText(s string) string {
	s = reHTMLTagsStrip.ReplaceAllString(s, " ")
	s = html.UnescapeString(s)
	s = reWhitespaceCollapse.ReplaceAllString(s, " ")
	return strings.TrimSpace(s)
}

func unwrapDDGRedirectURL(rawHref string) string {
	h := strings.TrimSpace(html.UnescapeString(rawHref))
	if strings.HasPrefix(h, "//") {
		h = "https:" + h
	}
	if u, err := url.Parse(h); err == nil {
		if uddg := u.Query().Get("uddg"); uddg != "" {
			return uddg
		}
	}
	return h
}

// fetchCircleXWebResults fetches real, structured, clickable search cards (Wikipedia + DuckDuckGo HTML)
// so CircleX Search ALWAYS displays live web matches immediately without ever relying on a broken SPA iframe!
func fetchCircleXWebResults(query string, lang string) []CircleXWebResult {
	q := strings.TrimSpace(query)
	if q == "" {
		return []CircleXWebResult{}
	}
	if len([]rune(q)) > 220 {
		q = string([]rune(q)[:220])
	}
	if lang == "" || lang == "auto" {
		lang = "ru"
	}

	var (
		mu      sync.Mutex
		results []CircleXWebResult
		wg      sync.WaitGroup
	)
	seen := make(map[string]bool)
	addResult := func(item CircleXWebResult) {
		if item.URL == "" || item.Title == "" {
			return
		}
		mu.Lock()
		defer mu.Unlock()
		if seen[item.URL] {
			return
		}
		seen[item.URL] = true
		if item.Domain == "" {
			if u, err := url.Parse(item.URL); err == nil {
				item.Domain = strings.TrimPrefix(u.Hostname(), "www.")
			}
		}
		results = append(results, item)
	}

	client := &http.Client{Timeout: 4500 * time.Millisecond}

	// 1. DuckDuckGo HTML Search (clean server-rendered results)
	wg.Add(1)
	go func() {
		defer wg.Done()
		ddgURL := "https://html.duckduckgo.com/html/?q=" + url.QueryEscape(q)
		req, err := http.NewRequest(http.MethodGet, ddgURL, nil)
		if err != nil {
			return
		}
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
		req.Header.Set("Accept-Language", lang+",en;q=0.8")
		resp, err := client.Do(req)
		if err != nil {
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			return
		}
		raw, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
		if err != nil {
			return
		}
		page := string(raw)
		links := reDDGResultLink.FindAllStringSubmatch(page, 10)
		snips := reDDGResultSnippet.FindAllStringSubmatch(page, 10)
		for i, m := range links {
			if len(m) < 3 {
				continue
			}
			href := unwrapDDGRedirectURL(m[1])
			if !strings.HasPrefix(href, "http://") && !strings.HasPrefix(href, "https://") {
				continue
			}
			title := cleanHTMLText(m[2])
			snip := ""
			if i < len(snips) && len(snips[i]) >= 2 {
				snip = cleanHTMLText(snips[i][1])
			}
			addResult(CircleXWebResult{
				Title:   title,
				URL:     href,
				Snippet: snip,
				Source:  "Web",
			})
		}
	}()

	// 2. Wikipedia OpenSearch / Query API (instant encyclopedia cards!)
	wg.Add(1)
	go func() {
		defer wg.Done()
		wikiLang := "ru"
		if strings.HasPrefix(strings.ToLower(lang), "en") {
			wikiLang = "en"
		}
		wikiURL := fmt.Sprintf("https://%s.wikipedia.org/w/api.php?action=query&list=search&srsearch=%s&srlimit=3&utf8=1&format=json", wikiLang, url.QueryEscape(q))
		req, err := http.NewRequest(http.MethodGet, wikiURL, nil)
		if err != nil {
			return
		}
		req.Header.Set("User-Agent", "LumaOS-CircleX/4.0 (https://github.com/Tveexty/L_H-3.0)")
		resp, err := client.Do(req)
		if err != nil {
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			return
		}
		var parsed struct {
			Query struct {
				Search []struct {
					Title   string `json:"title"`
					Snippet string `json:"snippet"`
				} `json:"search"`
			} `json:"query"`
		}
		if json.NewDecoder(io.LimitReader(resp.Body, 128*1024)).Decode(&parsed) == nil {
			for _, item := range parsed.Query.Search {
				pageURL := fmt.Sprintf("https://%s.wikipedia.org/wiki/%s", wikiLang, url.PathEscape(strings.ReplaceAll(item.Title, " ", "_")))
				addResult(CircleXWebResult{
					Title:   item.Title + " — Википедия",
					URL:     pageURL,
					Snippet: cleanHTMLText(item.Snippet),
					Domain:  wikiLang + ".wikipedia.org",
					Source:  "Wikipedia",
				})
			}
		}
	}()

	wg.Wait()
	if results == nil {
		return []CircleXWebResult{}
	}
	if len(results) > 10 {
		results = results[:10]
	}
	return results
}

func resolveCircleXSearchBarURL(rawInput, engine string) (targetURL string, isDirectURL bool, query string) {
	in := strings.TrimSpace(rawInput)
	if in == "" {
		return "https://www.google.com", false, ""
	}
	low := strings.ToLower(in)
	if strings.HasPrefix(low, "http://") || strings.HasPrefix(low, "https://") {
		return in, true, in
	}
	// Detect bare domain (e.g. github.com, youtube.com/watch?v=..., ya.ru)
	if !strings.ContainsAny(in, " \t\n") && strings.Contains(in, ".") {
		parts := strings.Split(in, "/")
		hostPart := parts[0]
		dotParts := strings.Split(hostPart, ".")
		tld := dotParts[len(dotParts)-1]
		if len(tld) >= 2 && len(tld) <= 10 && !strings.ContainsAny(tld, "0123456789") {
			return "https://" + in, true, in
		}
	}
	q := url.QueryEscape(in)
	switch strings.ToLower(strings.TrimSpace(engine)) {
	case "duckduckgo":
		return "https://html.duckduckgo.com/html/?q=" + q, false, in
	case "yandex":
		return "https://yandex.ru/search/?text=" + q, false, in
	default:
		return "https://www.google.com/search?q=" + q, false, in
	}
}

func handleCircleXWebProxy(w http.ResponseWriter, r *http.Request) {
	rawTarget := strings.TrimSpace(r.URL.Query().Get("url"))
	targetURL, err := isBlockedProxyTarget(rawTarget)
	if err != nil {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusBadRequest)
		_, _ = io.WriteString(w, `<!doctype html><html><body style="background:#0f172a;color:#e2e8f0;font-family:system-ui;padding:24px;"><h3>Недопустимый адрес для встроенного просмотра</h3></body></html>`)
		return
	}

	var bodyReader io.Reader
	if r.Method == http.MethodPost {
		bodyReader = io.LimitReader(r.Body, 4<<20)
	}
	upReq, err := http.NewRequest(r.Method, targetURL.String(), bodyReader)
	if err != nil {
		w.WriteHeader(http.StatusBadGateway)
		return
	}
	upReq.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
	upReq.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8")
	upReq.Header.Set("Accept-Language", "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7")
	upReq.Header.Set("Sec-Ch-Ua", `"Chromium";v="131", "Not_A Brand";v="24"`)
	upReq.Header.Set("Sec-Ch-Ua-Mobile", "?0")
	upReq.Header.Set("Sec-Ch-Ua-Platform", `"Windows"`)
	upReq.Header.Set("Sec-Fetch-Dest", "document")
	upReq.Header.Set("Sec-Fetch-Mode", "navigate")
	upReq.Header.Set("Sec-Fetch-Site", "none")
	upReq.Header.Set("Sec-Fetch-User", "?1")
	upReq.Header.Set("Upgrade-Insecure-Requests", "1")
	if ct := r.Header.Get("Content-Type"); ct != "" {
		upReq.Header.Set("Content-Type", ct)
	}

	resp, err := getCircleXHTTPClient().Do(upReq)
	if err != nil {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusBadGateway)
		_, _ = fmt.Fprintf(w, `<!doctype html><html><body style="background:#0f172a;color:#f8fafc;font-family:system-ui;padding:28px;line-height:1.5;">
<h3 style="margin:0 0 8px;">Не удалось загрузить страницу внутри панели</h3>
<p style="opacity:.75;font-size:13px;">%s</p>
<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;">
<button data-url="%s" onclick="window.parent.postMessage({type:'circlex-open-luma-browser',url:this.dataset.url},window.location.origin)" style="padding:9px 14px;border-radius:10px;background:#2563eb;color:#fff;border:none;font-weight:700;font-size:13px;cursor:pointer;">Открыть в Luma Browser (Chromium)</button>
<button data-url="%s" onclick="window.parent.postMessage({type:'circlex-open-external',url:this.dataset.url},window.location.origin)" style="padding:9px 14px;border-radius:10px;background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.22);font-weight:700;font-size:13px;cursor:pointer;">Открыть в выбранном браузере ↗</button>
</div></body></html>`, htmlEscapeSimple(err.Error()), htmlEscapeSimple(targetURL.String()), htmlEscapeSimple(targetURL.String()))
		return
	}
	defer resp.Body.Close()

	finalURL := targetURL
	if resp.Request != nil && resp.Request.URL != nil {
		finalURL = resp.Request.URL
	}

	ct := resp.Header.Get("Content-Type")
	if ct == "" {
		ct = "text/html; charset=utf-8"
	}

	if !strings.Contains(strings.ToLower(ct), "text/html") {
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "private, max-age=120")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, io.LimitReader(resp.Body, 12<<20))
		return
	}

	rawHTML, _ := io.ReadAll(io.LimitReader(resp.Body, 5<<20))
	htmlStr := string(rawHTML)
	lowHTML := strings.ToLower(htmlStr)
	lowFinal := strings.ToLower(finalURL.String())

	// Honest detection of browser-session / anti-bot / frame-protection walls (NEVER bypass challenges!)
	challengeMarkers := []string{
		"cf-browser-verification",
		"challenge-platform",
		"attention required",
		"access denied",
		"/sorry/index",
		"recaptcha",
		"hcaptcha",
		"turnstile",
		"smartcaptcha",
		"captcha-page",
	}
	isBlockedOrChallenge := resp.StatusCode == http.StatusForbidden ||
		resp.StatusCode == http.StatusTooManyRequests ||
		resp.StatusCode == http.StatusServiceUnavailable ||
		strings.Contains(lowFinal, "/sorry/")
	if !isBlockedOrChallenge {
		for _, marker := range challengeMarkers {
			if strings.Contains(lowHTML, marker) && len(htmlStr) < 120000 {
				isBlockedOrChallenge = true
				break
			}
		}
	}
	if isBlockedOrChallenge {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-CircleX-Final-URL", finalURL.String())
		w.Header().Set("X-CircleX-Requires-Browser", "1")
		w.WriteHeader(http.StatusOK)
		_, _ = fmt.Fprintf(w, `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at top,#1e293b,#090d16);color:#f8fafc;font-family:Inter,system-ui,sans-serif;padding:20px;box-sizing:border-box}
.card{max-width:460px;width:100%%;background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.25);border-radius:20px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
.badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(56,189,248,.16);color:#7dd3fc;border:1px solid rgba(56,189,248,.3)}
h3{margin:12px 0 6px;font-size:16px}
p{margin:0 0 14px;font-size:13px;line-height:1.5;color:#cbd5e1}
.url{font-family:ui-monospace,monospace;font-size:11px;color:#94a3b8;background:rgba(2,6,23,.5);padding:8px 10px;border-radius:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:16px}
.actions{display:flex;gap:10px;flex-wrap:wrap}
button{flex:1;min-width:170px;padding:10px 14px;border-radius:12px;border:none;font-size:12.5px;font-weight:700;cursor:pointer;transition:transform .12s ease,opacity .12s ease}
button:hover{opacity:.92;transform:translateY(-1px)}
.primary{background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff}
.secondary{background:rgba(255,255,255,.09);color:#e2e8f0;border:1px solid rgba(255,255,255,.18)}
</style></head><body><div class="card">
<span class="badge">Защищённый сайт · HTTP %d</span>
<h3>Сайт требует полноценную сессию браузера</h3>
<p>Этот ресурс ограничивает встроенный просмотр или запрашивает подтверждение в интерактивном браузере. Откройте его напрямую в Luma Browser (Chromium WebView2) или вашем выбранном браузере.</p>
<div class="url">%s</div>
<div class="actions">
<button class="primary" data-url="%s" onclick="window.parent.postMessage({type:'circlex-open-luma-browser',url:this.dataset.url},window.location.origin)">Открыть в Luma Browser (Chromium)</button>
<button class="secondary" data-url="%s" onclick="window.parent.postMessage({type:'circlex-open-external',url:this.dataset.url},window.location.origin)">Открыть в выбранном браузере ↗</button>
</div></div></body></html>`, resp.StatusCode, htmlEscapeSimple(finalURL.String()), htmlEscapeSimple(finalURL.String()), htmlEscapeSimple(finalURL.String()))
		return
	}

	htmlStr = reCircleXMetaCSP.ReplaceAllString(htmlStr, "")

	baseTag := fmt.Sprintf(`<base href="%s" target="_self" />`, htmlEscapeSimple(finalURL.String()))
	if reCircleXHeadOpen.MatchString(htmlStr) {
		htmlStr = reCircleXHeadOpen.ReplaceAllString(htmlStr, "${0}\n"+baseTag)
	} else {
		htmlStr = baseTag + "\n" + htmlStr
	}

	bridgeScript := fmt.Sprintf(`<script>
(function(){
  try {
    window.parent.postMessage({ type: 'circlex-loaded', url: %q, title: document.title || '' }, window.location.origin);
    document.addEventListener('click', function(ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a) return;
      var href = a.href || '';
      if (!href || href.startsWith('javascript:') || href.startsWith('#')) return;
      if (href.startsWith('http://') || href.startsWith('https://')) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'circlex-nav', url: href }, window.location.origin);
      }
    }, true);
    document.addEventListener('submit', function(ev) {
      var f = ev.target;
      if (!f || !f.action) return;
      if ((f.method || 'get').toLowerCase() === 'get') {
        try {
          var u = new URL(f.action, %q);
          var fd = new FormData(f);
          fd.forEach(function(v, k){ if (typeof v === 'string') u.searchParams.set(k, v); });
          ev.preventDefault();
          window.parent.postMessage({ type: 'circlex-nav', url: u.toString() }, window.location.origin);
        } catch(e){}
      }
    }, true);
  } catch(e){}
})();
</script>`, finalURL.String(), finalURL.String())

	if reCircleXBodyEnd.MatchString(htmlStr) {
		htmlStr = reCircleXBodyEnd.ReplaceAllString(htmlStr, bridgeScript+"\n</body>")
	} else {
		htmlStr += bridgeScript
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-CircleX-Final-URL", finalURL.String())
	w.WriteHeader(resp.StatusCode)
	_, _ = io.WriteString(w, htmlStr)
}

func htmlEscapeSimple(s string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&#39;")
	return r.Replace(s)
}

func registerCircleXSearchRoutes(mux *http.ServeMux, kernel *LumaKernel) {
	// Crash-protection privacy sweep on every kernel boot!
	SweepCircleXTempCaptures()
	_ = LoadCircleXConfig()

	// 1. CircleX Search Settings & Customizable Global Hotkey
	mux.HandleFunc("/api/kernel/circlex/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var incoming CircleXConfig
			if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&incoming); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			saved := SaveCircleXConfig(incoming)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":     true,
				"config": saved,
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":     true,
			"config": LoadCircleXConfig(),
		})
	})

	// 2. Direct Google Lens Upload + Local WinRT OCR + Live Web Cards + Privacy Auto-Delete
	mux.HandleFunc("/api/kernel/circlex/lens", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req CircleXLensRequest
		if err := json.NewDecoder(io.LimitReader(r.Body, 24<<20)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}

		// Immediately purge previous temporary crops (privacy-first auto-deletion!)
		SweepCircleXTempCaptures()

		t0 := time.Now()
		jpegB64, rawImg, width, height, colors, hasImg := prepareVisionJPEG(req.ImageBase64)
		if colors == nil {
			colors = []string{}
		}

		var jpegBytes []byte
		if jpegB64 != "" {
			jpegBytes, _ = base64.StdEncoding.DecodeString(jpegB64)
		} else {
			jpegBytes = rawImg
		}

		hl := strings.TrimSpace(req.Language)
		if hl == "" {
			hl = LoadCircleXConfig().Language
		}

		var (
			ocrText      string
			lensURL      string
			lensUploaded bool
			lensErr      string
			wg           sync.WaitGroup
		)

		// Run local OS OCR + Direct Google Lens upload in parallel
		if len(rawImg) > 0 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				tmpFile := filepath.Join(circleXTempDir(), fmt.Sprintf("crop_%d.png", time.Now().UnixNano()))
				if os.WriteFile(tmpFile, rawImg, 0o600) == nil {
					defer os.Remove(tmpFile)
					ocrText = strings.TrimSpace(runNativeImageOCR(tmpFile))
				}
			}()
		}

		if hasImg && len(jpegBytes) > 0 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				u, err := uploadCropToGoogleLens(jpegBytes, hl)
				if err == nil && u != "" {
					lensURL = u
					lensUploaded = true
				} else if err != nil {
					lensErr = err.Error()
				}
			}()
		}
		wg.Wait()

		q := strings.TrimSpace(req.Query)
		if q == "" {
			q = ocrText
		}
		qEsc := url.QueryEscape(q)

		// Fetch quick translation + real clickable web search cards in parallel
		var (
			translation string
			webResults  []CircleXWebResult
			wg2         sync.WaitGroup
		)
		if ocrText != "" {
			wg2.Add(1)
			go func() {
				defer wg2.Done()
				translation = quickTranslateSnippet(ocrText)
			}()
		}
		if q != "" {
			wg2.Add(1)
			go func() {
				defer wg2.Done()
				webResults = fetchCircleXWebResults(q, hl)
			}()
		}
		wg2.Wait()
		if webResults == nil {
			webResults = []CircleXWebResult{}
		}

		fallbackURL := "https://lens.google.com/"
		if qEsc != "" {
			fallbackURL = "https://www.google.com/search?q=" + qEsc
		}
		finalURL := lensURL
		if finalURL == "" {
			finalURL = fallbackURL
		}

		ddgURL := "https://html.duckduckgo.com/html/?q=" + qEsc
		if qEsc == "" {
			ddgURL = "https://duckduckgo.com/"
		}
		engines := []map[string]string{
			{"id": "google_lens", "name": "Google Lens", "url": finalURL},
			{"id": "google_web", "name": "Google Поиск", "url": "https://www.google.com/search?q=" + qEsc},
			{"id": "yandex_img", "name": "Яндекс Картинки", "url": "https://yandex.ru/images/search?text=" + qEsc},
			{"id": "duckduckgo", "name": "DuckDuckGo", "url": ddgURL},
		}

		lensRequiresBrowser := (!lensUploaded && hasImg && len(jpegBytes) > 0) ||
			strings.Contains(strings.ToLower(finalURL), "/sorry/") ||
			strings.Contains(strings.ToLower(finalURL), "consent.google.")

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                    true,
			"lens_url":              finalURL,
			"lens_uploaded":         lensUploaded,
			"lens_requires_browser": lensRequiresBrowser,
			"lens_error":            lensErr,
			"proxy_url":             "/api/kernel/circlex/proxy?url=" + url.QueryEscape(finalURL),
			"ocr_text":              ocrText,
			"translation":           translation,
			"dominant_colors":       colors,
			"width":                 width,
			"height":                height,
			"gesture_kind":          req.GestureKind,
			"engines":               engines,
			"web_results":           webResults,
			"privacy_purged":        true,
			"elapsed_ms":            time.Since(t0).Milliseconds(),
		})
	})

	// 3. Instant Search Bar Resolver (Direct URL or Web Query + Live Search Cards without drawing!)
	mux.HandleFunc("/api/kernel/circlex/search-bar", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req CircleXSearchBarRequest
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		targetURL, isDirect, q := resolveCircleXSearchBarURL(req.Input, req.Engine)
		var webResults []CircleXWebResult
		if !isDirect && q != "" {
			webResults = fetchCircleXWebResults(q, LoadCircleXConfig().Language)
		}
		if webResults == nil {
			webResults = []CircleXWebResult{}
		}
		embedURL := targetURL
		if !isDirect && q != "" && (req.Engine == "" || req.Engine == "google") {
			// Embed clean server-rendered DuckDuckGo HTML inside iframe while keeping real Google URL for Native WebView2 / Browser!
			embedURL = "https://html.duckduckgo.com/html/?q=" + url.QueryEscape(q)
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":          true,
			"url":         targetURL,
			"embed_url":   embedURL,
			"proxy_url":   "/api/kernel/circlex/proxy?url=" + url.QueryEscape(embedURL),
			"is_direct":   isDirect,
			"query":       q,
			"web_results": webResults,
		})
	})

	// 4. Native Integrated Windows WebView2 Results Panel (renders real Google Lens at true origin!)
	mux.HandleFunc("/api/kernel/circlex/native-panel", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			_ = json.NewEncoder(w).Encode(handleCircleXNativePanelAction("status", "", 0, 0, 0, 0))
			return
		}
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action string `json:"action"`
			URL    string `json:"url"`
			X      int    `json:"x"`
			Y      int    `json:"y"`
			W      int    `json:"w"`
			H      int    `json:"h"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(handleCircleXNativePanelAction(req.Action, req.URL, req.X, req.Y, req.W, req.H))
	})

	// 5. Capture Windows Desktop / Apps BEHIND Luma OS (hides Luma briefly -> captures -> restores Luma!)
	mux.HandleFunc("/api/kernel/circlex/capture-behind", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		b64, width, height, err := captureBehindLumaWindow()
		if err != nil || b64 == "" {
			msg := "capture failed"
			if err != nil {
				msg = err.Error()
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": msg})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":           true,
			"image_base64": b64,
			"width":        width,
			"height":       height,
		})
	})

	// 6. Privacy Auto-Delete Cleanup Endpoint (invoked whenever overlay closes or new circle begins)
	mux.HandleFunc("/api/kernel/circlex/cleanup", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		removed := SweepCircleXTempCaptures()
		_, _, _, _ = consumePreCapturedScreen()
		if r.URL.Query().Get("keep_panel") != "1" {
			closeCircleXNativePanel()
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"removed_files": removed,
		})
	})

	// 7. Integrated Browser Panel Proxy (SSRF-hardened, strips X-Frame-Options)
	mux.HandleFunc("/api/kernel/circlex/proxy", handleCircleXWebProxy)

	// 8. Global Hotkey Pre-Capture Endpoint
	mux.HandleFunc("/api/kernel/circlex/precapture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		ok := preCaptureScreenForCircleSearch()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":           ok,
			"pre_captured": ok,
		})
	})

	_ = kernel
}

func quickTranslateSnippet(text string) string {
	t := strings.TrimSpace(text)
	if t == "" || len([]rune(t)) > 1200 {
		return ""
	}
	hasCyrillic := false
	for _, r := range t {
		if r >= 0x0400 && r <= 0x04FF {
			hasCyrillic = true
			break
		}
	}
	targetLang := "ru"
	if hasCyrillic {
		targetLang = "en"
	}
	endpoint := fmt.Sprintf("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=%s&dt=t&q=%s", targetLang, url.QueryEscape(t))
	client := &http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get(endpoint)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return ""
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 128*1024))
	if err != nil {
		return ""
	}
	var outer []interface{}
	if json.Unmarshal(raw, &outer) != nil || len(outer) == 0 {
		return ""
	}
	segs, ok := outer[0].([]interface{})
	if !ok {
		return ""
	}
	var sb strings.Builder
	for _, seg := range segs {
		if pair, ok := seg.([]interface{}); ok && len(pair) > 0 {
			if s, ok := pair[0].(string); ok {
				sb.WriteString(s)
			}
		}
	}
	out := strings.TrimSpace(sb.String())
	if strings.EqualFold(out, t) {
		return ""
	}
	return out
}
