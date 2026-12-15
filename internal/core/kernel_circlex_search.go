package core

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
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

// ==================== LUMA OS BETA H26.12.7: CIRCLEX SEARCH ENGINE ====================
// Full 1:1 desktop Circle to Search backend inspired by CircleX Search:
//  - Privacy-first temporary crop storage under %TEMP%/LumaCircleX with immediate auto-deletion
//    on new selection, overlay close, AND startup crash-recovery sweep
//  - Direct Google Lens visual search upload (https://lens.google.com/v3/upload) + WinRT OCR
//  - SSRF-hardened integrated browser panel proxy (/api/kernel/circlex/proxy) with persistent
//    local cookie jar (preserves Google Lens language preference) and X-Frame-Options stripping
//  - Customizable global hotkey & theme configuration persisted under %APPDATA%/LumaOS/circlex_config.json

type CircleXConfig struct {
	Hotkey        string `json:"hotkey"`         // default: "Ctrl+Shift+C"
	Theme         string `json:"theme"`          // "auto" | "dark" | "light"
	AutoQR        bool   `json:"auto_qr"`        // automatically detect single/multiple QR codes
	DefaultEngine string `json:"default_engine"` // "google_lens" | "yandex" | "luma_ai"
	SoundEnabled  bool   `json:"sound_enabled"`
	Language      string `json:"language"`       // "ru" | "en" | "auto"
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

var (
	circleXCfgMu     sync.RWMutex
	circleXCfgLoaded bool
	circleXCfg       CircleXConfig

	circleXProxyOnce   sync.Once
	circleXProxyClient *http.Client

	reCircleXHeadOpen = regexp.MustCompile(`(?i)<head(\s[^>]*)?>`)
	reCircleXBodyEnd  = regexp.MustCompile(`(?i)</body>`)
	reCircleXMetaCSP  = regexp.MustCompile(`(?i)<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>`)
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
		Hotkey:        "Ctrl+Shift+C",
		Theme:         "auto",
		AutoQR:        true,
		DefaultEngine: "google_lens",
		SoundEnabled:  true,
		Language:      "ru",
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
		}
	}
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
	return cfg
}

func getCircleXHTTPClient() *http.Client {
	circleXProxyOnce.Do(func() {
		jar, _ := cookiejar.New(nil)
		circleXProxyClient = &http.Client{
			Timeout: 18 * time.Second,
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

	// Inspect redirect Location directly first (Google Lens v3 returns 302 -> https://lens.google.com/search?ep=...&p=...)
	noRedirectClient := &http.Client{
		Timeout: 12 * time.Second,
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
		return loc, nil
	}

	// Sometimes Google responds 200 with a meta refresh or canonical URL containing /search?
	snippet, _ := io.ReadAll(io.LimitReader(resp.Body, 128*1024))
	bodyText := string(snippet)
	reLensLink := regexp.MustCompile(`https://lens\.google\.com/search\?[^"'<>\s]+`)
	if match := reLensLink.FindString(bodyText); match != "" {
		return strings.ReplaceAll(match, "&amp;", "&"), nil
	}
	return "", fmt.Errorf("google lens upload returned status %d", resp.StatusCode)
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
		return "https://duckduckgo.com/?q=" + q, false, in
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
<a href="%s" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:10px;padding:8px 14px;border-radius:10px;background:#2563eb;color:#fff;text-decoration:none;font-weight:700;font-size:13px;">Открыть в браузере ↗</a>
</body></html>`, htmlEscapeSimple(err.Error()), htmlEscapeSimple(targetURL.String()))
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

	// Non-HTML assets pass through directly without X-Frame-Options
	if !strings.Contains(strings.ToLower(ct), "text/html") {
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Cache-Control", "private, max-age=120")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, io.LimitReader(resp.Body, 12<<20))
		return
	}

	rawHTML, _ := io.ReadAll(io.LimitReader(resp.Body, 5<<20))
	htmlStr := string(rawHTML)
	// Strip meta CSP that could prevent embedded navigation
	htmlStr = reCircleXMetaCSP.ReplaceAllString(htmlStr, "")

	baseTag := fmt.Sprintf(`<base href="%s" target="_self" />`, htmlEscapeSimple(finalURL.String()))
	if reCircleXHeadOpen.MatchString(htmlStr) {
		htmlStr = reCircleXHeadOpen.ReplaceAllString(htmlStr, "${0}\n"+baseTag)
	} else {
		htmlStr = baseTag + "\n" + htmlStr
	}

	// Inject lightweight CircleX integrated panel link interceptor so clicks navigate smoothly INSIDE the panel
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

	// 2. Direct Google Lens Upload + Local WinRT OCR + Privacy Auto-Delete
	mux.HandleFunc("/api/kernel/circlex/lens", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req CircleXLensRequest
		if err := json.NewDecoder(io.LimitReader(r.Body, 16<<20)).Decode(&req); err != nil {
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

		var (
			ocrText      string
			lensURL      string
			lensUploaded bool
			lensErr      string
			wg           sync.WaitGroup
		)

		// Run local OS OCR + Direct Google Lens upload in parallel for ultra-fast results!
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
				hl := strings.TrimSpace(req.Language)
				if hl == "" {
					hl = LoadCircleXConfig().Language
				}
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

		fallbackURL := "https://lens.google.com/"
		if qEsc != "" {
			fallbackURL = "https://www.google.com/search?q=" + qEsc
		}
		finalURL := lensURL
		if finalURL == "" {
			finalURL = fallbackURL
		}

		// Translate quick snippet if OCR text exists
		translation := ""
		if ocrText != "" {
			if tr := quickTranslateSnippet(ocrText); tr != "" {
				translation = tr
			}
		}

		engines := []map[string]string{
			{"id": "google_lens", "name": "Google Lens", "url": finalURL},
			{"id": "google_web", "name": "Google Поиск", "url": "https://www.google.com/search?q=" + qEsc},
			{"id": "yandex_img", "name": "Яндекс Картинки", "url": "https://yandex.ru/images/search?text=" + qEsc},
			{"id": "duckduckgo", "name": "DuckDuckGo", "url": "https://duckduckgo.com/?q=" + qEsc},
		}

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":              true,
			"lens_url":        finalURL,
			"lens_uploaded":   lensUploaded,
			"lens_error":      lensErr,
			"proxy_url":       "/api/kernel/circlex/proxy?url=" + url.QueryEscape(finalURL),
			"ocr_text":        ocrText,
			"translation":     translation,
			"dominant_colors": colors,
			"width":           width,
			"height":          height,
			"gesture_kind":    req.GestureKind,
			"engines":         engines,
			"privacy_purged":  true,
			"elapsed_ms":      time.Since(t0).Milliseconds(),
		})
	})

	// 3. Instant Search Bar Resolver (Direct URL or Web Query without drawing!)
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
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"url":        targetURL,
			"proxy_url":  "/api/kernel/circlex/proxy?url=" + url.QueryEscape(targetURL),
			"is_direct":  isDirect,
			"query":      q,
		})
	})

	// 4. Privacy Auto-Delete Cleanup Endpoint (invoked whenever overlay closes or new circle begins)
	mux.HandleFunc("/api/kernel/circlex/cleanup", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		removed := SweepCircleXTempCaptures()
		// Also clear cached pre-captured screen frame in memory for privacy!
		_, _, _, _ = consumePreCapturedScreen()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"removed_files": removed,
		})
	})

	// 5. Integrated Browser Panel Proxy (strips X-Frame-Options so Google Lens & sites render inside panel!)
	mux.HandleFunc("/api/kernel/circlex/proxy", handleCircleXWebProxy)

	// 6. Global Hotkey Pre-Capture Endpoint (invoked by Rust RegisterHotKey thread BEFORE bringing Luma OS forward!)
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
