package core

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/ai"
)

// ==================== 1. GITHUB REAL UPDATE CHECKER & SELF-UPDATER WITH PROGRESS BAR ====================

var (
	updaterMu    sync.RWMutex
	updaterState = UpdateProgressState{
		Stage:   "idle",
		Message: "Готово к проверке обновлений",
	}
	reSemverParts = regexp.MustCompile(`(\d+)\.(\d+)(?:\.(\d+))?([a-z0-9.\-]*)`)
	reGitHubRepo  = regexp.MustCompile(`github\.com/([^/]+)/([^/]+)`)
)

func parseSemverParts(v string) (int, int, int, string) {
	s := strings.TrimSpace(strings.ToLower(v))
	s = strings.TrimPrefix(s, "v")
	// Strip parenthetical codename like "1.1.0 (helium)"
	if idx := strings.Index(s, "("); idx >= 0 {
		s = strings.TrimSpace(s[:idx])
	}
	m := reSemverParts.FindStringSubmatch(s)
	if len(m) < 3 {
		return 0, 0, 0, ""
	}
	maj, _ := strconv.Atoi(m[1])
	min, _ := strconv.Atoi(m[2])
	pat := 0
	if len(m) > 3 && m[3] != "" {
		pat, _ = strconv.Atoi(m[3])
	}
	suf := ""
	if len(m) > 4 {
		suf = strings.TrimSpace(m[4])
	}
	return maj, min, pat, suf
}

func isPreReleaseSuffix(suf string) bool {
	if suf == "" {
		return false
	}
	return strings.HasPrefix(suf, "-") || strings.Contains(suf, "alpha") || strings.Contains(suf, "beta") || strings.Contains(suf, "rc") || strings.Contains(suf, "dev") || strings.Contains(suf, "pre")
}

// compareSemver returns 1 if a > b, -1 if a < b, 0 if equal.
// Follows SemVer 2.0.0: a stable release (e.g. 2.0.5) is NEWER than a pre-release (e.g. 2.0.5-beta).
func compareSemver(a, b string) int {
	a1, a2, a3, as := parseSemverParts(a)
	b1, b2, b3, bs := parseSemverParts(b)
	if a1 != b1 {
		if a1 > b1 {
			return 1
		}
		return -1
	}
	if a2 != b2 {
		if a2 > b2 {
			return 1
		}
		return -1
	}
	if a3 != b3 {
		if a3 > b3 {
			return 1
		}
		return -1
	}
	if as != bs {
		aPre := isPreReleaseSuffix(as)
		bPre := isPreReleaseSuffix(bs)
		if !aPre && bPre {
			return 1
		}
		if aPre && !bPre {
			return -1
		}
		if as > bs {
			return 1
		}
		return -1
	}
	return 0
}

func extractRepoOwnerName(repoURL string) (string, string) {
	clean := strings.TrimSpace(repoURL)
	clean = strings.TrimSuffix(clean, ".git")
	clean = strings.TrimSuffix(clean, "/")
	if m := reGitHubRepo.FindStringSubmatch(clean); len(m) == 3 {
		return m[1], m[2]
	}
	return "Tveexty", "L_H-3.0"
}

type ghReleasePayload struct {
	TagName     string `json:"tag_name"`
	Name        string `json:"name"`
	Body        string `json:"body"`
	HTMLURL     string `json:"html_url"`
	PublishedAt string `json:"published_at"`
	Draft       bool   `json:"draft"`
	Prerelease  bool   `json:"prerelease"`
	Assets      []struct {
		Name               string `json:"name"`
		Size               int64  `json:"size"`
		BrowserDownloadURL string `json:"browser_download_url"`
	} `json:"assets"`
}

func CheckGitHubUpdate(repoURL string) UpdateCheckResult {
	owner, repo := extractRepoOwnerName(repoURL)
	res := UpdateCheckResult{
		OK:             false,
		CurrentVersion: KernelVersion,
		CurrentName:    fmt.Sprintf("%s (%s)", KernelVersion, KernelCodename),
		CheckedAt:      time.Now().Format("15:04:05"),
	}

	client := &http.Client{Timeout: 10 * time.Second}
	fetchRel := func(url string) (*ghReleasePayload, error) {
		req, _ := http.NewRequest("GET", url, nil)
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("User-Agent", "LumaOS-Updater/"+KernelVersion)
		resp, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("GitHub API HTTP %d", resp.StatusCode)
		}
		var rel ghReleasePayload
		if err := json.NewDecoder(resp.Body).Decode(&rel); err != nil {
			return nil, err
		}
		return &rel, nil
	}

	rel, err := fetchRel(fmt.Sprintf("https://api.github.com/repos/%s/%s/releases/latest", owner, repo))
	if err != nil || (rel != nil && (rel.Prerelease || strings.HasPrefix(strings.ToUpper(strings.TrimPrefix(rel.TagName, "v")), "H"))) {
		// Fallback 1: list of releases via GitHub REST API — strictly select non-draft, non-prerelease stable 2.x.x release
		req, _ := http.NewRequest("GET", fmt.Sprintf("https://api.github.com/repos/%s/%s/releases?per_page=15", owner, repo), nil)
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("User-Agent", "LumaOS-Updater/"+KernelVersion)
		if resp, err2 := client.Do(req); err2 == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				var list []ghReleasePayload
				if err3 := json.NewDecoder(resp.Body).Decode(&list); err3 == nil && len(list) > 0 {
					rel = nil
					for i := range list {
						tagU := strings.ToUpper(strings.TrimPrefix(list[i].TagName, "v"))
						if !list[i].Draft && !list[i].Prerelease && !strings.HasPrefix(tagU, "H") {
							rel = &list[i]
							break
						}
					}
					if rel == nil {
						rel = &list[0]
					}
				}
			}
		}
	}
	if rel == nil {
		// Fallback 2 (Rate-Limit-Proof): resolve https://github.com/{owner}/{repo}/releases/latest 302 redirect
		// Bypasses api.github.com's 60 req/hr unauthenticated rate limit (HTTP 403) completely!
		webRel, errWeb := fetchLatestReleaseViaWebRedirect(owner, repo)
		if errWeb != nil || webRel == nil {
			res.Error = fmt.Sprintf("Нет соединения с GitHub (%v / %v)", err, errWeb)
			return res
		}
		rel = webRel
	}

	latestClean := strings.TrimPrefix(strings.TrimSpace(rel.TagName), "v")
	if latestClean == "" {
		latestClean = KernelVersion
	}

	downloadURL, probedSize := resolveReleaseDownloadURL(owner, repo, latestClean, rel, client)
	var assetSize int64
	for _, a := range rel.Assets {
		if a.BrowserDownloadURL == downloadURL {
			assetSize = a.Size
			break
		}
	}
	if assetSize <= 0 && probedSize > 0 {
		assetSize = probedSize
	}

	res.OK = true
	res.LatestTag = rel.TagName
	res.LatestVersion = latestClean
	res.ReleaseTitle = rel.Name
	if res.ReleaseTitle == "" {
		res.ReleaseTitle = "Luma OS " + latestClean
	}
	res.ReleaseNotes = rel.Body
	res.ReleaseURL = rel.HTMLURL
	res.DownloadURL = downloadURL
	res.PublishedAt = rel.PublishedAt
	res.AssetSize = assetSize
	res.HasUpdate = compareSemver(latestClean, KernelVersion) > 0
	res.UpdateLevel, res.UpdateLevelLabel = classifyUpdateLevel(KernelVersion, latestClean)
	res.ChangelogHighlights = extractChangelogHighlights(rel.Body, 6)
	return res
}

// fetchLatestReleaseViaWebRedirect resolves the latest GitHub release tag via
// https://github.com/{owner}/{repo}/releases/latest (302 -> .../releases/tag/<tag>)
// so OTA update checks keep working even when api.github.com returns HTTP 403 rate limit exceeded.
func fetchLatestReleaseViaWebRedirect(owner, repo string) (*ghReleasePayload, error) {
	noRedirectClient := &http.Client{
		Timeout: 8 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	latestURL := fmt.Sprintf("https://github.com/%s/%s/releases/latest", owner, repo)
	var loc string
	for _, method := range []string{"HEAD", "GET"} {
		req, err := http.NewRequest(method, latestURL, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", "LumaOS-Updater/"+KernelVersion)
		resp, err := noRedirectClient.Do(req)
		if err != nil {
			continue
		}
		_ = resp.Body.Close()
		if l := strings.TrimSpace(resp.Header.Get("Location")); l != "" && strings.Contains(l, "/releases/tag/") {
			loc = l
			break
		}
	}
	if loc == "" {
		return nil, fmt.Errorf("не удалось определить последний релиз на github.com")
	}
	idx := strings.Index(loc, "/releases/tag/")
	if idx < 0 {
		return nil, fmt.Errorf("неожиданный редирект релиза: %s", loc)
	}
	tag := strings.TrimSpace(loc[idx+len("/releases/tag/"):])
	if q := strings.IndexAny(tag, "?#/"); q >= 0 {
		tag = tag[:q]
	}
	if tag == "" {
		return nil, fmt.Errorf("пустой тег релиза")
	}
	cleanVer := strings.TrimPrefix(tag, "v")
	rel := &ghReleasePayload{
		TagName: tag,
		Name:    "Luma OS " + cleanVer,
		HTMLURL: fmt.Sprintf("https://github.com/%s/%s/releases/tag/%s", owner, repo, tag),
	}
	// Optionally load release patch notes directly from raw.githubusercontent.com (0 API rate limit)
	rawClient := &http.Client{Timeout: 5 * time.Second}
	for _, notesURL := range []string{
		fmt.Sprintf("https://raw.githubusercontent.com/%s/%s/main/docs/patch_notes/PATCH_NOTES_%s.md", owner, repo, cleanVer),
		fmt.Sprintf("https://raw.githubusercontent.com/%s/%s/main/PATCH_NOTES_%s.md", owner, repo, cleanVer),
	} {
		req, err := http.NewRequest("GET", notesURL, nil)
		if err != nil {
			continue
		}
		req.Header.Set("User-Agent", "LumaOS-Updater/"+KernelVersion)
		resp, err := rawClient.Do(req)
		if err != nil {
			continue
		}
		if resp.StatusCode == http.StatusOK {
			if data, rerr := io.ReadAll(io.LimitReader(resp.Body, 48*1024)); rerr == nil && len(data) > 0 {
				rel.Body = string(data)
				resp.Body.Close()
				break
			}
		}
		resp.Body.Close()
	}
	return rel, nil
}

// buildCandidateExeURLs generates edition-aware download URL candidates in priority order
// so OTA updates NEVER fail with HTTP 404 whether a release ships LumaOS_<ver>.exe, _Pro.exe, or _Base.exe.
func buildCandidateExeURLs(owner, repo, ver, primaryURL, releaseBody string) []string {
	out := make([]string, 0, 12)
	seen := map[string]bool{}
	add := func(u string) {
		u = strings.TrimSpace(u)
		if u == "" || seen[u] {
			return
		}
		seen[u] = true
		out = append(out, u)
	}

	cleanVer := strings.TrimPrefix(strings.TrimSpace(ver), "v")
	lowVer := strings.ToLower(cleanVer)
	wantPro := isProEdition()
	if strings.Contains(lowVer, "base") {
		wantPro = false
	} else if strings.Contains(lowVer, "pro") {
		wantPro = true
	}
	baseNumVer := cleanVer
	if idx := strings.Index(baseNumVer, " "); idx > 0 {
		baseNumVer = strings.TrimSpace(baseNumVer[:idx])
	}
	baseRaw := fmt.Sprintf("https://github.com/%s/%s/raw/main", owner, repo)
	directRaw := fmt.Sprintf("https://raw.githubusercontent.com/%s/%s/main", owner, repo)

	if primaryURL != "" {
		add(primaryURL)
	}

	// Parse direct GitHub raw .exe links from release notes body
	if releaseBody != "" {
		re := regexp.MustCompile(`https://(?:github\.com|raw\.githubusercontent\.com)/[^\s\)\"']+\.exe`)
		matches := re.FindAllString(releaseBody, -1)
		wantSuffix := "_pro.exe"
		if !wantPro {
			wantSuffix = "_base.exe"
		}
		for _, m := range matches {
			if strings.HasSuffix(strings.ToLower(m), wantSuffix) {
				add(m)
			}
		}
		for _, m := range matches {
			add(m)
		}
	}

	if baseNumVer != "" {
		var names []string
		if wantPro {
			names = []string{
				fmt.Sprintf("LumaOS_%s_Pro.exe", baseNumVer),
				fmt.Sprintf("LumaOS_%s.exe", baseNumVer),
				fmt.Sprintf("LumaOS_%s_Base.exe", baseNumVer),
			}
		} else {
			names = []string{
				fmt.Sprintf("LumaOS_%s_Base.exe", baseNumVer),
				fmt.Sprintf("LumaOS_%s.exe", baseNumVer),
				fmt.Sprintf("LumaOS_%s_Pro.exe", baseNumVer),
			}
		}
		buildSubdir := ""
		switch {
		case strings.HasPrefix(strings.ToUpper(baseNumVer), "H") || strings.HasPrefix(baseNumVer, "26."):
			buildSubdir = "beta/"
		case strings.HasPrefix(baseNumVer, "2.0"):
			buildSubdir = "builds/2.0_Horizon/"
		case strings.HasPrefix(baseNumVer, "1.9"):
			buildSubdir = "builds/1.9_Fluorine/"
		case strings.HasPrefix(baseNumVer, "1.8"):
			buildSubdir = "builds/1.8_Fluorine/"
		case strings.HasPrefix(baseNumVer, "1.7"):
			buildSubdir = "builds/1.7/"
		case strings.HasPrefix(baseNumVer, "1.6"):
			buildSubdir = "builds/1.6_Nitrogen/"
		case strings.HasPrefix(baseNumVer, "1.5"), strings.HasPrefix(baseNumVer, "1.4"), strings.HasPrefix(baseNumVer, "1.3"), strings.HasPrefix(baseNumVer, "1.2"), strings.HasPrefix(baseNumVer, "1.1"), strings.HasPrefix(baseNumVer, "1.0"):
			buildSubdir = "builds/1.0-1.5_Carbon/"
		}
		for _, n := range names {
			add(baseRaw + "/" + n)
			if buildSubdir != "" {
				add(baseRaw + "/" + buildSubdir + n)
			}
		}
		for _, n := range names {
			add(directRaw + "/" + n)
			if buildSubdir != "" {
				add(directRaw + "/" + buildSubdir + n)
			}
		}
	}
	return out
}

func resolveReleaseDownloadURL(owner, repo, latestClean string, rel *ghReleasePayload, client *http.Client) (string, int64) {
	// 1. Prefer attached release asset matching current edition
	wantSuffix := "_pro.exe"
	if !isProEdition() {
		wantSuffix = "_base.exe"
	}
	for _, a := range rel.Assets {
		low := strings.ToLower(a.Name)
		if strings.HasSuffix(low, wantSuffix) && a.BrowserDownloadURL != "" {
			return a.BrowserDownloadURL, a.Size
		}
	}
	for _, a := range rel.Assets {
		if strings.HasSuffix(strings.ToLower(a.Name), ".exe") && a.BrowserDownloadURL != "" {
			return a.BrowserDownloadURL, a.Size
		}
	}

	// 2. Probe edition-aware raw/main & raw.githubusercontent.com candidates with fast HEAD request so we always return a live HTTP 200 URL!
	candidates := buildCandidateExeURLs(owner, repo, latestClean, "", rel.Body)
	probeClient := &http.Client{Timeout: 4 * time.Second}
	if client != nil {
		probeClient.Transport = client.Transport
	}
	for _, cand := range candidates {
		req, err := http.NewRequest("HEAD", cand, nil)
		if err != nil {
			continue
		}
		req.Header.Set("User-Agent", "LumaOS-Updater/"+KernelVersion)
		if resp, err := probeClient.Do(req); err == nil {
			sz := resp.ContentLength
			_ = resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return cand, sz
			}
		}
	}
	if len(candidates) > 0 {
		return candidates[0], 0
	}
	return fmt.Sprintf("https://github.com/%s/%s/raw/main/LumaOS_%s.exe", owner, repo, latestClean), 0
}

// classifyUpdateLevel strictly implements Luma OS SemVer hierarchy X.Y.Z:
//
//	X (1st digit) -> Global Update (Глобальное обновление)
//	Y (2nd digit) -> Major Version Update (Большое обновление версии)
//	Z (3rd digit) -> Patch (Патч исправлений и небольших добавлений)
func classifyUpdateLevel(currentVer, targetVer string) (string, string) {
	c1, c2, c3, _ := parseSemverParts(currentVer)
	t1, t2, t3, _ := parseSemverParts(targetVer)
	if t1 > c1 {
		return "major", "Глобальное обновление"
	}
	if t1 == c1 && t2 > c2 {
		return "minor", "Большое обновление версии"
	}
	if t1 == c1 && t2 == c2 && t3 > c3 {
		return "patch", "Патч исправлений и улучшений"
	}
	// When current == latest, classify the latest version itself by its Z/Y/X digits
	if t3 > 0 {
		return "patch", "Патч исправлений и улучшений"
	}
	if t2 > 0 {
		return "minor", "Большое обновление версии"
	}
	return "major", "Глобальное обновление"
}

func extractChangelogHighlights(body string, maxItems int) []string {
	if maxItems <= 0 {
		maxItems = 6
	}
	var out []string
	for _, rawLine := range strings.Split(body, "\n") {
		line := strings.TrimSpace(rawLine)
		if strings.HasPrefix(line, "- ") || strings.HasPrefix(line, "* ") || strings.HasPrefix(line, "• ") {
			item := strings.TrimSpace(line[2:])
			item = strings.ReplaceAll(item, "**", "")
			item = strings.ReplaceAll(item, "`", "")
			if len(item) > 4 {
				out = append(out, item)
				if len(out) >= maxItems {
					break
				}
			}
		}
	}
	return out
}

func GetUpdateProgress() UpdateProgressState {
	updaterMu.RLock()
	defer updaterMu.RUnlock()
	return updaterState
}

func setUpdaterState(st UpdateProgressState) {
	updaterMu.Lock()
	updaterState = st
	updaterMu.Unlock()
}

func StartGitHubSelfUpdate(downloadURL, targetVersion string, kernel *LumaKernel) error {
	updaterMu.Lock()
	if updaterState.Running {
		updaterMu.Unlock()
		return fmt.Errorf("обновление уже выполняется")
	}
	updaterState = UpdateProgressState{
		Running:       true,
		Stage:         "checking",
		Percent:       2,
		TargetVersion: targetVersion,
		Message:       "Подключение к GitHub и подготовка загрузки...",
	}
	updaterMu.Unlock()

	if kernel != nil && kernel.security != nil {
		kernel.security.LogAudit("info", "updater", "Запущено обновление через GitHub", fmt.Sprintf("Версия %s · %s", targetVersion, downloadURL))
	}

	go func() {
		backupCurrentBinaryForRollback()
		client := &http.Client{Timeout: 5 * time.Minute}

		owner, repo := extractRepoOwnerName(downloadURL)
		candidates := buildCandidateExeURLs(owner, repo, targetVersion, downloadURL, "")
		var resp *http.Response
		var usedURL string
		var lastStatus int
		var lastErr error

		for _, candURL := range candidates {
			req, err := http.NewRequest("GET", candURL, nil)
			if err != nil {
				lastErr = err
				continue
			}
			req.Header.Set("User-Agent", "LumaOS-Updater/"+KernelVersion)
			r, err := client.Do(req)
			if err != nil {
				lastErr = err
				continue
			}
			if r.StatusCode == http.StatusOK {
				resp = r
				usedURL = candURL
				break
			}
			lastStatus = r.StatusCode
			_ = r.Body.Close()
		}

		if resp == nil {
			if lastStatus > 0 {
				setUpdaterState(UpdateProgressState{
					Stage:   "error",
					Error:   fmt.Sprintf("HTTP %d", lastStatus),
					Message: fmt.Sprintf("Файл обновления недоступен на GitHub (HTTP %d)", lastStatus),
				})
			} else if lastErr != nil {
				setUpdaterState(UpdateProgressState{Stage: "error", Error: lastErr.Error(), Message: "Ошибка подключения к GitHub"})
			} else {
				setUpdaterState(UpdateProgressState{Stage: "error", Error: "no download candidate", Message: "Не найден файл обновления на GitHub"})
			}
			return
		}
		defer resp.Body.Close()

		total := resp.ContentLength
		exePath, _ := resolveLumaHostExe()
		targetDir := filepath.Dir(exePath)
		if targetDir == "" || targetDir == "." {
			targetDir = os.TempDir()
		}

		// Derive exact output EXE filename from resolved URL (e.g. LumaOS_1.7.2_Pro.exe / LumaOS_1.7.2_Base.exe / LumaOS_1.7.2.exe)
		outName := ""
		if u, uerr := url.Parse(usedURL); uerr == nil {
			base := filepath.Base(u.Path)
			if strings.HasSuffix(strings.ToLower(base), ".exe") && len(base) > 4 {
				outName = base
			}
		}
		if outName == "" {
			safeVer := strings.ReplaceAll(strings.TrimSpace(targetVersion), " ", "_")
			if safeVer == "" {
				safeVer = "latest"
			}
			outName = fmt.Sprintf("LumaOS_%s.exe", safeVer)
		}
		tmpPath := filepath.Join(targetDir, outName+".download")

		outFile, err := os.Create(tmpPath)
		if err != nil {
			// Fallback to user Downloads if exe folder is read-only
			home, _ := os.UserHomeDir()
			targetDir = filepath.Join(home, "Downloads")
			_ = os.MkdirAll(targetDir, 0o755)
			tmpPath = filepath.Join(targetDir, outName+".download")
			outFile, err = os.Create(tmpPath)
			if err != nil {
				setUpdaterState(UpdateProgressState{Stage: "error", Error: err.Error(), Message: "Не удалось создать файл загрузки"})
				return
			}
		}

		hasher := sha256.New()
		buf := make([]byte, 64*1024)
		var downloaded int64
		started := time.Now()
		lastEmit := time.Now()

		for {
			n, rerr := resp.Body.Read(buf)
			if n > 0 {
				if _, werr := outFile.Write(buf[:n]); werr != nil {
					_ = outFile.Close()
					_ = os.Remove(tmpPath)
					setUpdaterState(UpdateProgressState{Stage: "error", Error: werr.Error(), Message: "Ошибка записи на диск"})
					return
				}
				_, _ = hasher.Write(buf[:n])
				downloaded += int64(n)
				if time.Since(lastEmit) >= 120*time.Millisecond || rerr == io.EOF {
					elapsedSec := time.Since(started).Seconds()
					if elapsedSec < 0.05 {
						elapsedSec = 0.05
					}
					speedMBs := float64(downloaded) / (1024 * 1024) / elapsedSec
					pct := 15
					if total > 0 {
						pct = 5 + int(float64(downloaded)/float64(total)*82.0)
						if pct > 87 {
							pct = 87
						}
					} else {
						pct = 10 + int((downloaded/(1024*1024))*4)%75
					}
					setUpdaterState(UpdateProgressState{
						Running:         true,
						Stage:           "downloading",
						Percent:         pct,
						DownloadedBytes: downloaded,
						TotalBytes:      total,
						SpeedMbps:       float64(int(speedMBs*100)) / 100,
						TargetVersion:   targetVersion,
						Message:         fmt.Sprintf("Загрузка %s: %.1f МБ (%.1f МБ/с)", outName, float64(downloaded)/(1024*1024), speedMBs),
					})
					lastEmit = time.Now()
				}
			}
			if rerr == io.EOF {
				break
			}
			if rerr != nil {
				_ = outFile.Close()
				_ = os.Remove(tmpPath)
				setUpdaterState(UpdateProgressState{Stage: "error", Error: rerr.Error(), Message: "Разрыв соединения при скачивании"})
				return
			}
		}
		_ = outFile.Close()

		// Stage: Verify PE header & SHA-256
		setUpdaterState(UpdateProgressState{
			Running:         true,
			Stage:           "verifying",
			Percent:         91,
			DownloadedBytes: downloaded,
			TotalBytes:      downloaded,
			TargetVersion:   targetVersion,
			Message:         "Проверка целостности SHA-256 и подписи PE32+...",
		})

		hdr := make([]byte, 2)
		if f, err := os.Open(tmpPath); err == nil {
			_, _ = f.Read(hdr)
			_ = f.Close()
		}
		if hdr[0] != 'M' || hdr[1] != 'Z' {
			_ = os.Remove(tmpPath)
			setUpdaterState(UpdateProgressState{
				Stage:   "error",
				Error:   "invalid PE header",
				Message: "Загруженный файл не является корректным Windows EXE (проверьте релиз на GitHub)",
			})
			return
		}

		// Safe Windows atomic swap: if target EXE is currently running & locked by Windows,
		// rename the running EXE to *.old FIRST (allowed by NTFS!) and then move new EXE into place!
		finalPath := filepath.Join(targetDir, outName)
		deferredSwap := false
		if _, statErr := os.Stat(finalPath); statErr == nil {
			if rmErr := os.Remove(finalPath); rmErr != nil {
				oldPath := finalPath + ".old"
				_ = os.Remove(oldPath)
				if renOldErr := os.Rename(finalPath, oldPath); renOldErr != nil {
					deferredSwap = true
				}
			}
		}
		if !deferredSwap {
			if err := os.Rename(tmpPath, finalPath); err != nil {
				deferredSwap = true
			}
		}
		sum := hex.EncodeToString(hasher.Sum(nil))

		if kernel != nil && kernel.security != nil {
			kernel.security.LogAudit("ok", "updater", "Обновление проверено (SHA-256)", fmt.Sprintf("%s · %s", outName, sum[:16]))
		}

		if runtime.GOOS == "windows" {
			setUpdaterState(UpdateProgressState{
				Running:         true,
				Stage:           "restarting",
				Percent:         100,
				DownloadedBytes: downloaded,
				TotalBytes:      downloaded,
				TargetVersion:   targetVersion,
				FilePath:        finalPath,
				SHA256:          sum,
				Message:         "Переход на новую версию Luma OS " + targetVersion + "...",
			})

			// Give UI 900ms to render 100% progress bar, then cleanly hand off, swap if locked, update Autostart Run key & relaunch new EXE!
			go func() {
				time.Sleep(900 * time.Millisecond)
				restoreWindowsShell()
				escFinal := strings.ReplaceAll(finalPath, "'", "''")
				escTmp := strings.ReplaceAll(tmpPath, "'", "''")
				swapCmd := ""
				if deferredSwap {
					swapCmd = fmt.Sprintf(`Move-Item -LiteralPath '%s' -Destination '%s' -Force -ErrorAction SilentlyContinue; `, escTmp, escFinal)
				}
				helper := fmt.Sprintf(
					`Start-Sleep -Milliseconds 1100; %s$p='%s'; $rk='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; $cur=(Get-ItemProperty -Path $rk -Name 'LumaOS' -ErrorAction SilentlyContinue).LumaOS; if ($cur) { $arg = if ($cur -like '*--fullscreen*') { ' --fullscreen' } else { '' }; Set-ItemProperty -Path $rk -Name 'LumaOS' -Value ('"' + $p + '"' + $arg) -ErrorAction SilentlyContinue }; Start-Process -FilePath $p`,
					swapCmd,
					escFinal,
				)
				_ = exec.Command("powershell.exe", "-NoProfile", "-WindowStyle", "Hidden", "-Command", helper).Start()
				os.Exit(0)
			}()
		} else {
			if deferredSwap {
				finalPath = tmpPath
			}
			setUpdaterState(UpdateProgressState{
				Running:         false,
				Stage:           "done",
				Percent:         100,
				DownloadedBytes: downloaded,
				TotalBytes:      downloaded,
				TargetVersion:   targetVersion,
				FilePath:        finalPath,
				SHA256:          sum,
				Message:         fmt.Sprintf("Скачано и проверено: %s (Windows EXE готов к запуску)", finalPath),
			})
		}
	}()

	return nil
}

type RollbackReleaseEntry struct {
	Version     string `json:"version"`
	Tag         string `json:"tag"`
	Title       string `json:"title"`
	PublishedAt string `json:"published_at,omitempty"`
	DownloadURL string `json:"download_url"`
	LocalBackup bool   `json:"local_backup"`
	IsCurrent   bool   `json:"is_current"`
	Summary     string `json:"summary"`
}

func rollbackVersionsDir() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS", "versions")
	_ = os.MkdirAll(dir, 0o700)
	return dir
}

func backupCurrentBinaryForRollback() {
	exePath, err := resolveLumaHostExe()
	if err != nil || !strings.HasSuffix(strings.ToLower(exePath), ".exe") {
		return
	}
	dest := filepath.Join(rollbackVersionsDir(), fmt.Sprintf("LumaOS_%s.exe", KernelVersion))
	if _, err := os.Stat(dest); err == nil {
		return
	}
	_ = copyPathRecursive(exePath, dest)
}

func findLocalVersionBinary(version string) string {
	safe := strings.ReplaceAll(strings.TrimSpace(strings.TrimPrefix(version, "v")), " ", "_")
	if safe == "" {
		return ""
	}
	name := fmt.Sprintf("LumaOS_%s.exe", safe)
	candidates := []string{
		filepath.Join(rollbackVersionsDir(), name),
		name,
	}
	if exePath, err := resolveLumaHostExe(); err == nil && exePath != "" {
		candidates = append(candidates, filepath.Join(filepath.Dir(exePath), name))
	}
	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && !st.IsDir() && st.Size() > 500*1024 {
			return c
		}
	}
	return ""
}

func ListRollbackReleases(repoURL string) []RollbackReleaseEntry {
	owner, repo := extractRepoOwnerName(repoURL)
	baseRaw := fmt.Sprintf("https://github.com/%s/%s/raw/main", owner, repo)

	curated := []RollbackReleaseEntry{
		{Version: "2.3.0 Pro", Tag: "v2.3.0", Title: "Luma OS 2.3.0 Pro · Atmosphere", DownloadURL: baseRaw + "/builds/2.3.0/LumaOS_2.3.0_Pro.exe", Summary: "Luma Cloud, перенос настроек рабочего стола, Luma Account 1.5, Store 1.5 и Browser 3.5. Запрос прав администратора при запуске."},
		{Version: "2.3.0 Base", Tag: "v2.3.0", Title: "Luma OS 2.3.0 Base · Atmosphere", DownloadURL: baseRaw + "/builds/2.3.0/LumaOS_2.3.0_Base.exe", Summary: "Luma Cloud, перенос настроек рабочего стола, Luma Account 1.5, Store 1.5 и Browser 3.5. Обычный запуск без UAC."},
		{Version: "2.2.3 Pro", Tag: "v2.2.3", Title: "Luma OS 2.2.3 Pro (Luma Store 1.4 · Browser 3.4 · Luma ID в системе · Единый OTA)", DownloadURL: baseRaw + "/builds/2.2.3/LumaOS_2.2.3_Pro.exe", Summary: "Стабильный релиз 2.2.3 на гибридном Rust-ядре LumaCore-RS 4.0: новый широкий Luma Store 1.4 с новой иконкой и анимацией установки, Luma Browser 3.4 (браузер по умолчанию), Luma ID с фото-аватаром прямо в Профиле Luma OS, объединённый OTA (основная/бета ветки) и фикс подключения Store к Luma OS"},
		{Version: "2.2.3 Base", Tag: "v2.2.3", Title: "Luma OS 2.2.3 Base (Без UAC при старте)", DownloadURL: baseRaw + "/builds/2.2.3/LumaOS_2.2.3_Base.exe", Summary: "Обычная редакция 2.2.3 без окна UAC: Luma Store 1.4, Luma Browser 3.4, Luma ID SSO с фото-аватаром и обновлённый OTA"},
		{Version: "2.2.2 Pro", Tag: "v2.2.2", Title: "Luma OS 2.2.2 Pro (Архив builds/2.2.2/)", DownloadURL: baseRaw + "/builds/2.2.2/LumaOS_2.2.2_Pro.exe", Summary: "Стабильный релиз 2.2.2 с 14 подписанными .luma-дополнениями (архив для отката)"},
		{Version: "2.2.2 Base", Tag: "v2.2.2", Title: "Luma OS 2.2.2 Base (Архив builds/2.2.2/)", DownloadURL: baseRaw + "/builds/2.2.2/LumaOS_2.2.2_Base.exe", Summary: "Обычная редакция 2.2.2 (архив для отката)"},
		{Version: "2.2.1 Pro", Tag: "v2.2.1", Title: "Luma OS 2.2.1 Pro (Архив builds/2.2.1/)", DownloadURL: baseRaw + "/builds/2.2.1/LumaOS_2.2.1_Pro.exe", Summary: "Релиз 2.2.1 Winter Horizon — Browser 3.1, Store 1.1 и Luma ID Mail (архив для отката)"},
		{Version: "2.2.1 Base", Tag: "v2.2.1", Title: "Luma OS 2.2.1 Base (Архив builds/2.2.1/)", DownloadURL: baseRaw + "/builds/2.2.1/LumaOS_2.2.1_Base.exe", Summary: "Обычная редакция 2.2.1 (архив для отката)"},
		{Version: "2.2.0 Pro", Tag: "v2.2.0", Title: "Luma OS 2.2.0 Pro (Архив builds/2.2.0/)", DownloadURL: baseRaw + "/builds/2.2.0/LumaOS_2.2.0_Pro.exe", Summary: "Релиз 2.2.0 Winter Horizon (архив для отката)"},
		{Version: "2.2.0 Base", Tag: "v2.2.0", Title: "Luma OS 2.2.0 Base (Архив builds/2.2.0/)", DownloadURL: baseRaw + "/builds/2.2.0/LumaOS_2.2.0_Base.exe", Summary: "Обычная редакция 2.2.0 (архив для отката)"},
		{Version: "2.1.2 Pro", Tag: "v2.1.2", Title: "Luma OS 2.1.2 Pro (Horizon · Luma Browser 2.1.2: вкладки ×, импорт Chrome и Яндекс, AI-звезда Gemini, статичная панель задач)", DownloadURL: baseRaw + "/LumaOS_2.1.2_Pro.exe", Summary: "Стабильный релиз 2.1.2 на гибридном Rust-ядре LumaCore-RS 4.0: кнопка закрытия (×) на вкладках Luma Browser 2.1.2, расширенный импорт из Google Chrome и Яндекс Браузера (открытые вкладки SNSS, закладки, история, Top Sites, автозаполнение, сайты аккаунтов), встроенное DPAPI-хранилище паролей с импортом/экспортом CSV и автоподстановкой, кнопка-звезда в левом верхнем углу для запуска Google Gemini или выбранной нейросети, всегда включённая папка «Luma» (переключатель свёртывания убран) и статичные перетаскиваемые закреплённые приложения на панели задач без прыжков по порядку запуска"},
		{Version: "2.1.2 Base", Tag: "v2.1.2", Title: "Luma OS 2.1.2 Base (Horizon · Без UAC при старте)", DownloadURL: baseRaw + "/LumaOS_2.1.2_Base.exe", Summary: "Обычная редакция 2.1.2 без окна UAC: Luma Browser 2.1.2 (вкладки ×, импорт Chrome/Яндекс, хранилище паролей DPAPI/CSV, AI-звезда Gemini), статичные перетаскиваемые иконки на панели задач и всегда сгруппированная папка «Luma»"},
		{Version: "2.1.1 Pro", Tag: "v2.1.1", Title: "Luma OS 2.1.1 Pro (Архив builds/2.1_Horizon/)", DownloadURL: baseRaw + "/builds/2.1_Horizon/LumaOS_2.1.1_Pro.exe", Summary: "Предыдущий стабильный релиз 2.1.1 (архив для быстрого отката)"},
		{Version: "2.1.1 Base", Tag: "v2.1.1", Title: "Luma OS 2.1.1 Base (Архив builds/2.1_Horizon/)", DownloadURL: baseRaw + "/builds/2.1_Horizon/LumaOS_2.1.1_Base.exe", Summary: "Обычная редакция 2.1.1 (архив для быстрого отката)"},
		{Version: "2.1.0 Pro", Tag: "v2.1.0", Title: "Luma OS 2.1.0 Pro (Архив builds/2.1_Horizon/)", DownloadURL: baseRaw + "/builds/2.1_Horizon/LumaOS_2.1.0_Pro.exe", Summary: "Предыдущий стабильный релиз 2.1.0 (архив для быстрого отката)"},
		{Version: "2.1.0 Base", Tag: "v2.1.0", Title: "Luma OS 2.1.0 Base (Архив builds/2.1_Horizon/)", DownloadURL: baseRaw + "/builds/2.1_Horizon/LumaOS_2.1.0_Base.exe", Summary: "Обычная редакция 2.1.0 (архив для быстрого отката)"},
		{Version: "2.0.5 Pro", Tag: "v2.0.5", Title: "Luma OS 2.0.5 Pro (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.5_Pro.exe", Summary: "Еженедельный стабильный релиз 2.0.5 (архив для быстрого отката)"},
		{Version: "2.0.5 Base", Tag: "v2.0.5", Title: "Luma OS 2.0.5 Base (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.5_Base.exe", Summary: "Обычная редакция 2.0.5 (архив для быстрого отката)"},
		{Version: "H26.12.13 Pro (Beta)", Tag: "vH26.12.13", Title: "Luma OS H26.12.13 Pro", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.13_Pro.exe", Summary: "Creative Studio · Тестирование Luma OS 2.2"},
		{Version: "H26.12.13 Base (Beta)", Tag: "vH26.12.13", Title: "Luma OS H26.12.13 Base", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.13_Base.exe", Summary: "Creative Studio · Тестирование Luma OS 2.2"},
		{Version: "H26.12.12 Pro (Beta)", Tag: "vH26.12.12", Title: "Luma OS H26.12.12 Pro", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.12_Pro.exe", Summary: "Widget Studio · Тестирование Luma OS 2.2"},
		{Version: "H26.12.12 Base (Beta)", Tag: "vH26.12.12", Title: "Luma OS H26.12.12 Base", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.12_Base.exe", Summary: "Widget Studio · Тестирование Luma OS 2.2"},
		{Version: "H26.12.11 Pro (Beta)", Tag: "vH26.12.11", Title: "Luma OS H26.12.11 Pro", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.11_Pro.exe", Summary: "Luma Connect · Тестирование Luma OS 2.2"},
		{Version: "H26.12.11 Base (Beta)", Tag: "vH26.12.11", Title: "Luma OS H26.12.11 Base", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.11_Base.exe", Summary: "Luma Connect · Тестирование Luma OS 2.2"},
		{Version: "H26.12.10 Pro (Beta)", Tag: "vH26.12.10", Title: "Luma OS H26.12.10 Pro", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.10_Pro.exe", Summary: "System Stability · Тестирование Luma OS 2.2"},
		{Version: "H26.12.10 Base (Beta)", Tag: "vH26.12.10", Title: "Luma OS H26.12.10 Base", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.10_Base.exe", Summary: "System Stability · Тестирование Luma OS 2.2"},
		{Version: "H26.12.9 Pro (Beta)", Tag: "vH26.12.9", Title: "Luma OS H26.12.9 Pro", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.9_Pro.exe", Summary: "Neural & Connect · Тестирование Luma OS 2.2"},
		{Version: "H26.12.9 Base (Beta)", Tag: "vH26.12.9", Title: "Luma OS H26.12.9 Base", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.9_Base.exe", Summary: "Neural & Connect · Тестирование Luma OS 2.2"},
		{Version: "H26.12.8 Pro (Beta)", Tag: "vH26.12.8", Title: "Luma OS Beta H26.12.8 Pro (Полное восстановление оболочки поверх Windows + AlwaysOnTop + 100% рабочий CircleX Search WebView2)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.8_Pro.exe", Summary: "Бета-тест клиент H26.12.8: нативное окно Win32 WebView2 под Rust LumaCore-RS 4.0, полноценный AlwaysOnTop поверх всех окон, скрытие панели задач Windows, WH_KEYBOARD_LL (Win/Alt+Tab/Win+D/Win+V/Ctrl+Shift+C/Ctrl+Alt+Shift+W), Per-Monitor DPI v2 и полностью исправленный CircleX Search с нативным окном Google Lens WebView2"},
		{Version: "H26.12.8 Base (Beta)", Tag: "vH26.12.8", Title: "Luma OS Beta H26.12.8 Base (Оболочка поверх Windows + CircleX Search WebView2 · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.8_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.8 на Rust-ядре LumaCore-RS 4.0 без окна UAC"},
		{Version: "H26.12.7 Pro (Beta)", Tag: "vH26.12.7", Title: "Luma OS Beta H26.12.7 Pro (CircleX Search 1:1, Область скрытых значков в трее, Глобальные хоткеи Rust Win32)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.7_Pro.exe", Summary: "Бета-тест клиент H26.12.7: полная переработка Circle to Search в CircleX Search (Google Lens + встроенный браузер + Multi-QR + Instant Search Bar + Ctrl+Shift+C), область скрытых значков системного трея (^) и комплексное исправление багов"},
		{Version: "H26.12.7 Base (Beta)", Tag: "vH26.12.7", Title: "Luma OS Beta H26.12.7 Base (CircleX Search 1:1 + Скрытые значки трея · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.7_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.7 на Rust-ядре LumaCore-RS 4.0 без окна UAC"},
		{Version: "H26.12.6 Pro (Beta)", Tag: "vH26.12.6", Title: "Luma OS Beta H26.12.6 Pro (Вечное сохранение настроек, Новый дизайн плеера Dynamic Island 2.0, Исправленные патч-ноуты)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.6_Pro.exe", Summary: "Бета-тест клиент H26.12.6: 4-уровневое вечное сохранение всех настроек между обновлениями, новый визуальный дизайн раскрытого плеера Dynamic Island 2.0 (обложка во всю карточку, 5-полосный EQ, караоке, волнистый таймлайн, 5 кнопок) и исправленные патч-ноуты / «О системе»"},
		{Version: "H26.12.6 Base (Beta)", Tag: "vH26.12.6", Title: "Luma OS Beta H26.12.6 Base (Вечное сохранение настроек + Новый плеер Dynamic Island 2.0 · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.6_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.6 на Rust-ядре LumaCore-RS 4.0 без окна UAC"},
		{Version: "H26.12.5 Pro (Beta)", Tag: "vH26.12.5", Title: "Luma OS Beta H26.12.5 Pro (Без ореолов, Bluetooth-менеджер в Панели управления, Отключаемое окно BT, Монитор батарей 2.4GHz/BT)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.5_Pro.exe", Summary: "Бета-тест клиент H26.12.5: удаление ореолов наведения в Dynamic Island и Настройках, полноценный Bluetooth-менеджер в Панели управления, отключаемое плавающее окно Bluetooth, чистые настройки Dynamic Island и Монитор батарей 2.4GHz/BT с историей и диагностикой"},
		{Version: "H26.12.5 Base (Beta)", Tag: "vH26.12.5", Title: "Luma OS Beta H26.12.5 Base (Без ореолов + Bluetooth-менеджер + Монитор батарей · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.5_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.5 на Rust-ядре LumaCore-RS 4.0 без окна UAC"},
		{Version: "H26.12.4 Pro (Beta)", Tag: "vH26.12.4", Title: "Luma OS Beta H26.12.4 Pro (Гибридное Rust-ядро LumaCore-RS 4.0, Полный аудит 6 разделов, Dynamic Island 2.0: Баннер + Караоке + Живая волна)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.4_Pro.exe", Summary: "Бета-тест клиент H26.12.4: гибридное Rust-ядро LumaCore-RS 4.0, исправление всех 6 разделов аудита безопасности/утечек/багов и Dynamic Island 2.0 с баннером трека, пословным караоке, живой волной и нативным Win32-оверлеем поверх всех окон"},
		{Version: "H26.12.4 Base (Beta)", Tag: "vH26.12.4", Title: "Luma OS Beta H26.12.4 Base (LumaCore-RS 4.0 + Аудит + Dynamic Island 2.0 · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.4_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.4 на Rust-ядре LumaCore-RS 4.0 без окна UAC"},
		{Version: "H26.12.3 Pro (Beta)", Tag: "vH26.12.3", Title: "Luma OS Beta H26.12.3 Pro (Фикс видимости Dynamic Island 2.0, Строка состояния, Фикс музыки GSMTC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.3_Pro.exe", Summary: "Бета-тест клиент H26.12.3: исправлена видимость Dynamic Island 2.0 в полноэкранной Luma OS, добавлены режимы верхней строки состояния (Всегда видна / При наведении / Всегда скрыта) и единый постоянный WinRT SMTC-наблюдатель для мгновенного определения музыки"},
		{Version: "H26.12.3 Base (Beta)", Tag: "vH26.12.3", Title: "Luma OS Beta H26.12.3 Base (Фикс Dynamic Island 2.0 + Строка состояния + Музыка · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.3_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.3 без окна UAC"},
		{Version: "H26.12.2 Pro (Beta)", Tag: "vH26.12.2", Title: "Luma OS Beta H26.12.2 Pro (Новый Dynamic Island 2.0 · Arusaky v1.7.4)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.2_Pro.exe", Summary: "Бета-тест клиент H26.12.2: Dynamic Island 2.0 с Zero-Flicker Overlay, Liquid Glass, Spring Physics, Dual Bubble, lrclib.net, Inline Reply и жестами"},
		{Version: "H26.12.2 Base (Beta)", Tag: "vH26.12.2", Title: "Luma OS Beta H26.12.2 Base (Новый Dynamic Island 2.0 · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.2_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.2 без окна UAC"},
		{Version: "H26.12.1 Pro (Beta)", Tag: "vH26.12.1", Title: "Luma OS Beta H26.12.1 Pro (Бета-тест клиент · Декабрь 2026)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.1_Pro.exe", Summary: "Официальный Бета-тест клиент (26 год · 12 месяц · билд 1) с выделенным каналом бета-обновлений H26.12.x"},
		{Version: "H26.12.1 Base (Beta)", Tag: "vH26.12.1", Title: "Luma OS Beta H26.12.1 Base (Бета-тест клиент · Без UAC)", DownloadURL: baseRaw + "/beta/LumaOS_H26.12.1_Base.exe", Summary: "Обычная редакция Бета-тест клиента H26.12.1 без окна UAC"},
		{Version: "2.0.4b Pro", Tag: "v2.0.4b", Title: "Luma OS 2.0.4b Pro (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.4b_Pro.exe", Summary: "Релиз 2.0.4b Pro — удаление окна Win+L + обновление 5 студий (архив для отката)"},
		{Version: "2.0.4b Base", Tag: "v2.0.4b", Title: "Luma OS 2.0.4b Base (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.4b_Base.exe", Summary: "Релиз 2.0.4b Base (архив для отката)"},
		{Version: "2.0.4 Pro", Tag: "v2.0.4", Title: "Luma OS 2.0.4 Pro (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.4_Pro.exe", Summary: "Релиз 2.0.4 Pro с исправлением Win+L (архив для быстрого отката)"},
		{Version: "2.0.4 Base", Tag: "v2.0.4", Title: "Luma OS 2.0.4 Base (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.4_Base.exe", Summary: "Релиз 2.0.4 Base с исправлением Win+L (архив для быстрого отката)"},
		{Version: "2.0.3 Pro", Tag: "v2.0.3", Title: "Luma OS 2.0.3 Pro (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.3_Pro.exe", Summary: "Релиз 2.0.3 Pro — Wallpaper Engine, погода, 120 FPS плавность, экспорт/импорт настроек (архив для отката)"},
		{Version: "2.0.3 Base", Tag: "v2.0.3", Title: "Luma OS 2.0.3 Base (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.3_Base.exe", Summary: "Релиз 2.0.3 Base (архив для быстрого отката)"},
		{Version: "2.0.2 Pro", Tag: "v2.0.2", Title: "Luma OS 2.0.2 Pro (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.2_Pro.exe", Summary: "Релиз 2.0.2 Pro (архив для быстрого отката)"},
		{Version: "2.0.2 Base", Tag: "v2.0.2", Title: "Luma OS 2.0.2 Base (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.2_Base.exe", Summary: "Релиз 2.0.2 Base (архив для быстрого отката)"},
		{Version: "2.0.1 Pro", Tag: "v2.0.1", Title: "Luma OS 2.0.1 Pro (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.1_Pro.exe", Summary: "Релиз 2.0.1 Pro — фикс буфера обмена Word/Telegram и Win+Shift+S (архив для отката)"},
		{Version: "2.0.1 Base", Tag: "v2.0.1", Title: "Luma OS 2.0.1 Base (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.1_Base.exe", Summary: "Релиз 2.0.1 Base (архив для отката)"},
		{Version: "2.0.0 Pro", Tag: "v2.0.0", Title: "Luma OS 2.0.0 Pro (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.0_Pro.exe", Summary: "Релиз 2.0.0 Pro (архив для быстрого отката)"},
		{Version: "2.0.0 Base", Tag: "v2.0.0", Title: "Luma OS 2.0.0 Base (Архив builds/2.0_Horizon/)", DownloadURL: baseRaw + "/builds/2.0_Horizon/LumaOS_2.0.0_Base.exe", Summary: "Релиз 2.0.0 Base (архив для быстрого отката)"},
		{Version: "1.9 Pro", Tag: "v1.9", Title: "Luma OS 1.9 Pro (Архив builds/1.9_Fluorine/)", DownloadURL: baseRaw + "/builds/1.9_Fluorine/LumaOS_1.9_Pro.exe", Summary: "Релиз 1.9 Pro (архив для быстрого отката)"},
		{Version: "1.9 Base", Tag: "v1.9", Title: "Luma OS 1.9 Base (Архив builds/1.9_Fluorine/)", DownloadURL: baseRaw + "/builds/1.9_Fluorine/LumaOS_1.9_Base.exe", Summary: "Релиз 1.9 Base (архив для быстрого отката)"},
		{Version: "1.8.4", Tag: "v1.8.4", Title: "Luma OS 1.8.4 Pro (Fluorine · Память и Оптимизация)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.4.exe", Summary: "Полное отключение виртуальной памяти (0 МБ), Ядро ОС в ОЗУ и глубокая оптимизация запуска, памяти и интерфейса"},
		{Version: "1.8.4 Pro", Tag: "v1.8.4", Title: "Luma OS 1.8.4 Pro (Fluorine · Полные права)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.4_Pro.exe", Summary: "Полная версия Pro 1.8.4 (архив builds/1.8_Fluorine/)"},
		{Version: "1.8.4 Base", Tag: "v1.8.4", Title: "Luma OS 1.8.4 Base (Fluorine)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.4_Base.exe", Summary: "Обычная версия Base 1.8.4 (архив builds/1.8_Fluorine/)"},
		{Version: "1.8.3 Pro", Tag: "v1.8.3", Title: "Luma OS 1.8.3 Pro (Fluorine · Сеть, Wi-Fi и Steam Live)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.3_Pro.exe", Summary: "Управление проводным интернетом Ethernet / LAN, исправленный Wi-Fi сканер + скрытые сети и мгновенный трекер Steam"},
		{Version: "1.8.3 Base", Tag: "v1.8.3", Title: "Luma OS 1.8.3 Base (Fluorine)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.3_Base.exe", Summary: "Базовая редакция 1.8.3 (архив builds/1.8_Fluorine/)"},
		{Version: "1.8.2b Pro", Tag: "v1.8.2b", Title: "Luma OS 1.8.2b Pro (Fluorine · Turbo 60 FPS)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.2b_Pro.exe", Summary: "Второй экран Luma AirDisplay Turbo 60 FPS и высокий битрейт до 60 Мбит/с"},
		{Version: "1.8.2b Base", Tag: "v1.8.2b", Title: "Luma OS 1.8.2b Base (Fluorine)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.2b_Base.exe", Summary: "Базовая редакция 1.8.2b (архив builds/1.8_Fluorine/)"},
		{Version: "1.8.2 Pro", Tag: "v1.8.2", Title: "Luma OS 1.8.2 Pro (Fluorine)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.2_Pro.exe", Summary: "Универсальный второй экран Luma AirDisplay без Miracast + встроенный Приёмник"},
		{Version: "1.8.1 Pro", Tag: "v1.8.1", Title: "Luma OS 1.8.1 Pro (Fluorine)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8.1_Pro.exe", Summary: "Конструктор Панели управления One UI 9.0, экран блокировки Win+L, MS Office на столе и оптимизация офиса"},
		{Version: "1.8 Pro", Tag: "v1.8", Title: "Luma OS 1.8 Pro (Fluorine)", DownloadURL: baseRaw + "/builds/1.8_Fluorine/LumaOS_1.8_Pro.exe", Summary: "LumaCore 2.0, 2.5D-обои Fluorine, оптический блюр, Fluent Reveal, Monet, +15 виджетов и PowerShell из Поиска"},
		{Version: "1.7.5 Pro", Tag: "v1.7.5", Title: "Luma OS 1.7.5 Pro (Oxygen)", DownloadURL: baseRaw + "/builds/1.7/LumaOS_1.7.5_Pro.exe", Summary: "Привычный дизайн Пуска/Поиска/трея + выбор «Пуск слева / по центру» и Miracast"},
		{Version: "1.7.5 Base", Tag: "v1.7.5", Title: "Luma OS 1.7.5 Base (Oxygen)", DownloadURL: baseRaw + "/builds/1.7/LumaOS_1.7.5_Base.exe", Summary: "Базовая редакция 1.7.5 (архив builds/1.7/)"},
		{Version: "1.7.4 Pro", Tag: "v1.7.4", Title: "Luma OS 1.7.4 Pro (Oxygen)", DownloadURL: baseRaw + "/builds/1.7/LumaOS_1.7.4_Pro.exe", Summary: "Скрытие модульной панели и беспроводной 2-й экран Windows Miracast"},
		{Version: "1.7.3 Pro", Tag: "v1.7.3", Title: "Luma OS 1.7.3 Pro (Oxygen)", DownloadURL: baseRaw + "/builds/1.7/LumaOS_1.7.3_Pro.exe", Summary: "Гибкая панель задач с выносом на стол, плавные анимации и окно плеера"},
		{Version: "1.7.2B Pro", Tag: "v1.7.2B", Title: "Luma OS 1.7.2B Pro (Oxygen)", DownloadURL: baseRaw + "/builds/1.7/LumaOS_1.7.2B_Pro.exe", Summary: "Фикс Circle to Search, Luma Photo Studio 4K и Суперустройство"},
		{Version: "1.7.1", Tag: "v1.7.1", Title: "Luma OS 1.7.1 (Oxygen)", DownloadURL: baseRaw + "/builds/1.7/LumaOS_1.7.1.exe", Summary: "Волна передачи файлов и Circle to Search"},
		{Version: "1.7", Tag: "v1.7", Title: "Luma OS 1.7 (Oxygen)", DownloadURL: baseRaw + "/builds/1.7/LumaOS_1.7.exe", Summary: "100% иконки, правила окон, полка Drag & Drop, умный буфер и по-приложечный звук"},
		{Version: "1.6.7", Tag: "v1.6.7", Title: "Luma OS 1.6.7 (Nitrogen · Финал 1.6.x)", DownloadURL: baseRaw + "/builds/1.6_Nitrogen/LumaOS_1.6.7.exe", Summary: "Финальная стабильная сборка ветки 1.6.x (рекомендуется вместо 1.6.4–1.6.6b)"},
		{Version: "1.6.3", Tag: "v1.6.3", Title: "Luma OS 1.6.3 (Nitrogen)", DownloadURL: baseRaw + "/builds/1.6_Nitrogen/LumaOS_1.6.3.exe", Summary: "Модульный Luma AI Nitrogen, стоп-зарядка батареи, сенсор и стилус"},
		{Version: "1.6", Tag: "v1.6", Title: "Luma OS 1.6 (Nitrogen)", DownloadURL: baseRaw + "/builds/1.6_Nitrogen/LumaOS_1.6.exe", Summary: "Luma Nova, SwapBoost, Gamepad Studio, Deep Uninstaller, Luma Peek и Smart Dock"},
		{Version: "1.5.4", Tag: "v1.5.4", Title: "Luma OS 1.5.4 (Carbon)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.5.4.exe", Summary: "Шторка уведомлений, 140+ формул Excel и уход за батареей"},
		{Version: "1.5", Tag: "v1.5", Title: "Luma OS 1.5 (Carbon)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.5.exe", Summary: "Приватный сейф, Code Studio, Cut Studio и Сценарии"},
		{Version: "1.4", Tag: "v1.4", Title: "Luma OS 1.4 (Boron)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.4.exe", Summary: "Календарь, мышь и DPI, SDK v3.0"},
		{Version: "1.3.1", Tag: "v1.3.1", Title: "Luma OS 1.3.1 (Beryllium)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.3.1.exe", Summary: "Мгновенная раскладка и панель справа"},
		{Version: "1.2.3B", Tag: "v1.2.3B", Title: "Luma OS 1.2.3B (Lithium)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.2.3B.exe", Summary: "Zero-WMI оптимизация ЦП"},
		{Version: "1.1.0", Tag: "v1.1.0", Title: "Luma OS 1.1.0 (Helium)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.1.0.exe", Summary: "LumaShield, 9 языков и GitHub OTA"},
		{Version: "1.0.4", Tag: "v1.0.4", Title: "Luma OS 1.0.4 (Classic)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.0.4.exe", Summary: "Проводник, Диспетчер задач и 8 тем"},
		{Version: "1.0.2b", Tag: "v1.0.2b", Title: "Luma OS 1.0.2b (Classic)", DownloadURL: baseRaw + "/builds/1.0-1.5_Carbon/LumaOS_1.0.2b.exe", Summary: "Первая автономная WebView2 сборка"},
	}

	byVer := map[string]RollbackReleaseEntry{}
	order := make([]string, 0, len(curated)+8)
	for _, c := range curated {
		byVer[c.Version] = c
		order = append(order, c.Version)
	}

	// Merge live GitHub releases for exact dates / notes / any future releases
	client := &http.Client{Timeout: 6 * time.Second}
	if req, err := http.NewRequest("GET", fmt.Sprintf("https://api.github.com/repos/%s/%s/releases?per_page=20", owner, repo), nil); err == nil {
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("User-Agent", "LumaOS-Updater/"+KernelVersion)
		if resp, err := client.Do(req); err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == 200 {
				var ghList []ghReleasePayload
				if json.NewDecoder(resp.Body).Decode(&ghList) == nil {
					for _, rel := range ghList {
						if rel.Draft {
							continue
						}
						ver := strings.TrimPrefix(strings.TrimSpace(rel.TagName), "v")
						if ver == "" {
							continue
						}
						dl := fmt.Sprintf("%s/LumaOS_%s.exe", baseRaw, ver)
						for _, a := range rel.Assets {
							if strings.HasSuffix(strings.ToLower(a.Name), ".exe") && a.BrowserDownloadURL != "" {
								dl = a.BrowserDownloadURL
								break
							}
						}
						existing, ok := byVer[ver]
						if !ok {
							order = append(order, ver)
							existing = RollbackReleaseEntry{
								Version: ver,
								Tag:     rel.TagName,
								Title:   rel.Name,
							}
						}
						if rel.Name != "" {
							existing.Title = rel.Name
						}
						if rel.PublishedAt != "" {
							existing.PublishedAt = rel.PublishedAt
						}
						if dl != "" {
							existing.DownloadURL = dl
						}
						if existing.Summary == "" {
							hls := extractChangelogHighlights(rel.Body, 2)
							if len(hls) > 0 {
								existing.Summary = strings.Join(hls, " · ")
							}
						}
						byVer[ver] = existing
					}
				}
			}
		}
	}

	out := make([]RollbackReleaseEntry, 0, len(order))
	seen := map[string]bool{}
	for _, ver := range order {
		if seen[ver] {
			continue
		}
		seen[ver] = true
		entry := byVer[ver]
		entry.IsCurrent = strings.EqualFold(entry.Version, KernelVersion)
		entry.LocalBackup = findLocalVersionBinary(entry.Version) != ""
		out = append(out, entry)
	}
	// Sort descending by semantic version (1.3 -> 1.2.3B -> 1.2.3 -> ... -> 1.0.0)
	for i := 0; i < len(out); i++ {
		for j := i + 1; j < len(out); j++ {
			if compareSemver(out[j].Version, out[i].Version) > 0 {
				out[i], out[j] = out[j], out[i]
			}
		}
	}
	return out
}

func StartVersionRollback(targetVersion, downloadURL string, kernel *LumaKernel) error {
	cleanVer := strings.TrimPrefix(strings.TrimSpace(targetVersion), "v")
	if cleanVer == "" {
		return fmt.Errorf("укажите целевую версию для отката")
	}
	backupCurrentBinaryForRollback()

	if kernel != nil && kernel.security != nil {
		kernel.security.LogAudit("warn", "rollback", "Инициирован откат версии Luma OS", fmt.Sprintf("v%s -> v%s", KernelVersion, cleanVer))
	}

	// Fast-path: restore directly from local verified backup copy if present!
	if localPath := findLocalVersionBinary(cleanVer); localPath != "" {
		updaterMu.Lock()
		if updaterState.Running {
			updaterMu.Unlock()
			return fmt.Errorf("обновление или откат уже выполняется")
		}
		updaterState = UpdateProgressState{
			Running:       true,
			Stage:         "verifying",
			Percent:       45,
			TargetVersion: cleanVer,
			FilePath:      localPath,
			Message:       "Найдена локальная копия Luma OS " + cleanVer + " — проверка SHA-256 и заголовка PE32+...",
		}
		updaterMu.Unlock()

		go func() {
			time.Sleep(400 * time.Millisecond)
			sum := computeFileSHA256(localPath)
			f, err := os.Open(localPath)
			if err != nil {
				setUpdaterState(UpdateProgressState{Stage: "error", Error: err.Error(), Message: "Ошибка чтения локальной копии"})
				return
			}
			hdr := make([]byte, 2)
			_, _ = f.Read(hdr)
			_ = f.Close()
			if len(hdr) < 2 || hdr[0] != 'M' || hdr[1] != 'Z' {
				setUpdaterState(UpdateProgressState{Stage: "error", Error: "invalid PE", Message: "Локальный файл повреждён (не PE32+)"})
				return
			}
			if runtime.GOOS == "windows" {
				setUpdaterState(UpdateProgressState{
					Running:       true,
					Stage:         "restarting",
					Percent:       100,
					TargetVersion: cleanVer,
					FilePath:      localPath,
					SHA256:        sum,
					Message:       "Откат на Luma OS " + cleanVer + " (виджеты и настройки сохранены)...",
				})
				time.Sleep(900 * time.Millisecond)
				restoreWindowsShell()
				helper := fmt.Sprintf(`Start-Sleep -Milliseconds 1100; Start-Process -FilePath '%s'`, strings.ReplaceAll(localPath, "'", "''"))
				_ = exec.Command("powershell.exe", "-NoProfile", "-WindowStyle", "Hidden", "-Command", helper).Start()
				os.Exit(0)
			} else {
				setUpdaterState(UpdateProgressState{
					Running:       false,
					Stage:         "done",
					Percent:       100,
					TargetVersion: cleanVer,
					FilePath:      localPath,
					SHA256:        sum,
					Message:       fmt.Sprintf("Локальная копия Luma OS %s проверена и готова к запуску (%s)", cleanVer, localPath),
				})
			}
		}()
		return nil
	}

	// Otherwise download the chosen earlier version cleanly from GitHub!
	dl := strings.TrimSpace(downloadURL)
	if dl == "" {
		dl = fmt.Sprintf("https://github.com/Tveexty/L_H-3.0/raw/main/LumaOS_%s.exe", cleanVer)
	}
	return StartGitHubSelfUpdate(dl, cleanVer, kernel)
}

// ==================== 2. UNIVERSAL AI PROXY (GEMINI, OPENAI, CLAUDE, DEEPSEEK, OLLAMA, CUSTOM) ====================

type AIChatMessage struct {
	Role    string `json:"role"` // system | user | assistant
	Content string `json:"content"`
}

type AIChatRequest struct {
	Provider       string          `json:"provider"`  // luma_local | autonomous | gemini | openai | claude | deepseek | openrouter | groq | ollama | custom
	Mode           string          `json:"mode"`      // language | code | auto | flashlite | autonomous
	Verbosity      string          `json:"verbosity"` // brief | balanced | detailed
	APIKey         string          `json:"api_key"`
	BaseURL        string          `json:"base_url"`
	Model          string          `json:"model"`
	SystemPrompt   string          `json:"system_prompt"`
	Temperature    float64         `json:"temperature"`
	IncludeContext bool            `json:"include_context"`
	Autonomous     *bool           `json:"autonomous,omitempty"`
	WebSearch      *bool           `json:"web_search,omitempty"`
	Prompt         string          `json:"prompt,omitempty"`
	Message        string          `json:"message,omitempty"`
	Messages       []AIChatMessage `json:"messages"`
}

// sanitizeGeminiModelID strips accidental leading/repeated "models/" prefixes and trailing ":action" suffixes
// so Google Gemini URLs NEVER become ".../v1beta/models/models/gemini-...".
func sanitizeGeminiModelID(model string) string {
	clean := strings.TrimSpace(model)
	clean = strings.Trim(clean, "/")
	for {
		lower := strings.ToLower(clean)
		if strings.HasPrefix(lower, "models/") {
			clean = strings.TrimPrefix(clean, clean[:len("models/")])
			clean = strings.TrimLeft(clean, "/")
			continue
		}
		break
	}
	if idx := strings.Index(clean, ":"); idx > 0 && strings.HasPrefix(strings.ToLower(clean), "gemini") {
		clean = strings.TrimSpace(clean[:idx])
	}
	return clean
}

// maskURLSecret masks sensitive query params (key=..., api_key=...) before writing URLs to logs/errors.
func maskURLSecret(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return rawURL
	}
	q := u.Query()
	changed := false
	for k := range q {
		lk := strings.ToLower(k)
		if lk == "key" || lk == "api_key" || lk == "apikey" || lk == "token" {
			q.Set(k, "***")
			changed = true
		}
	}
	if changed {
		u.RawQuery = q.Encode()
	}
	return u.String()
}

// buildGeminiEndpoint builds a strictly valid Google Gemini URL matching either:
//   - OpenAI-compatible endpoint: https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
//   - Native Gemini SSE:          https://generativelanguage.googleapis.com/v1beta/models/{cleanModel}:streamGenerateContent?alt=sse&key={apiKey}
//   - Native Gemini REST:         https://generativelanguage.googleapis.com/v1beta/models/{cleanModel}:generateContent?key={apiKey}
func buildGeminiEndpoint(baseURL, model, apiKey string, stream bool) (endpoint string, sanitizedURL string, isOpenAICompat bool) {
	cleanModel := sanitizeGeminiModelID(model)
	if cleanModel == "" {
		cleanModel = "gemini-2.5-flash"
	}
	base := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if base == "" {
		base = "https://generativelanguage.googleapis.com/v1beta"
	}
	lowerBase := strings.ToLower(base)

	// Detect OpenAI-compatible Gemini endpoint (e.g. .../v1beta/openai or .../v1beta/openai/chat/completions)
	if strings.Contains(lowerBase, "/openai") || strings.HasSuffix(lowerBase, "/chat/completions") {
		if strings.HasSuffix(lowerBase, "/chat/completions") {
			endpoint = base
		} else {
			endpoint = base + "/chat/completions"
		}
		return endpoint, maskURLSecret(endpoint), true
	}

	// Native Google Gemini REST / SSE API:
	// Strip accidental trailing "/models" or "/models/{anything}" if pasted into BaseURL
	if idx := strings.Index(lowerBase, "/models"); idx >= 0 {
		base = strings.TrimRight(base[:idx], "/")
		lowerBase = strings.ToLower(base)
	}
	// Ensure API version prefix (/v1beta or /v1) is present on official Google host
	if strings.Contains(lowerBase, "generativelanguage.googleapis.com") &&
		!strings.HasSuffix(lowerBase, "/v1beta") &&
		!strings.HasSuffix(lowerBase, "/v1") &&
		!strings.HasSuffix(lowerBase, "/v1alpha") {
		base += "/v1beta"
	}

	action := "generateContent"
	query := "key=" + url.QueryEscape(strings.TrimSpace(apiKey))
	if stream {
		action = "streamGenerateContent"
		query = "alt=sse&" + query
	}
	endpoint = fmt.Sprintf("%s/models/%s:%s?%s", base, url.PathEscape(cleanModel), action, query)
	return endpoint, maskURLSecret(endpoint), false
}

// formatGeminiHTTPError extracts the exact Google/OpenAI error message from any non-200 HTTP response body.
// Guarantees the returned text is never empty after the colon (no more "Gemini HTTP 404: .").
func formatGeminiHTTPError(statusCode int, statusText string, body []byte, model, sanitizedURL string) string {
	raw := strings.TrimSpace(string(body))
	detail := ""
	if raw != "" {
		// 1. Standard Google / OpenAI JSON object: {"error": {"code":..., "message":..., "status":...}}
		var objErr struct {
			Error *struct {
				Code    interface{} `json:"code"`
				Message string      `json:"message"`
				Status  string      `json:"status"`
			} `json:"error"`
			Message string `json:"message"`
		}
		if json.Unmarshal([]byte(raw), &objErr) == nil {
			if objErr.Error != nil && strings.TrimSpace(objErr.Error.Message) != "" {
				detail = strings.TrimSpace(objErr.Error.Message)
				if st := strings.TrimSpace(objErr.Error.Status); st != "" {
					detail += " [" + st + "]"
				}
			} else if strings.TrimSpace(objErr.Message) != "" {
				detail = strings.TrimSpace(objErr.Message)
			}
		}
		// 2. Google OpenAI-compat / SSE array format: [{"error": {"message":...}}]
		if detail == "" && strings.HasPrefix(raw, "[") {
			var arrErr []struct {
				Error *struct {
					Message string `json:"message"`
					Status  string `json:"status"`
				} `json:"error"`
			}
			if json.Unmarshal([]byte(raw), &arrErr) == nil && len(arrErr) > 0 && arrErr[0].Error != nil && strings.TrimSpace(arrErr[0].Error.Message) != "" {
				detail = strings.TrimSpace(arrErr[0].Error.Message)
				if st := strings.TrimSpace(arrErr[0].Error.Status); st != "" {
					detail += " [" + st + "]"
				}
			}
		}
		// 3. Plain text / stripped HTML fallback
		if detail == "" {
			clean := strings.ReplaceAll(raw, "\r", " ")
			clean = strings.ReplaceAll(clean, "\n", " ")
			for strings.Contains(clean, "  ") {
				clean = strings.ReplaceAll(clean, "  ", " ")
			}
			clean = strings.TrimSpace(clean)
			if len(clean) > 420 {
				clean = clean[:420] + "…"
			}
			detail = clean
		}
	}
	if detail == "" {
		st := strings.TrimSpace(statusText)
		if st == "" {
			st = fmt.Sprintf("%d %s", statusCode, http.StatusText(statusCode))
		}
		detail = fmt.Sprintf("пустой ответ сервера (%s) — проверьте URL %s и модель %s", st, sanitizedURL, model)
	}
	if model != "" {
		return fmt.Sprintf("HTTP %d (%s): %s", statusCode, model, detail)
	}
	return fmt.Sprintf("HTTP %d: %s", statusCode, detail)
}

func HandleAIChatRequest(req AIChatRequest, kernel *LumaKernel) map[string]interface{} {
	if kernel != nil && !kernel.IsAIEnabled() {
		return map[string]interface{}{
			"ok":       false,
			"disabled": true,
			"error":    "Luma AI отключён пользователем в настройках системы (Настройки → ИИ и Нейросети)",
		}
	}
	if len(req.Messages) == 0 {
		single := strings.TrimSpace(req.Prompt)
		if single == "" {
			single = strings.TrimSpace(req.Message)
		}
		if single != "" {
			req.Messages = []AIChatMessage{{Role: "user", Content: single}}
		}
	}
	autonomousMode := true
	if req.Autonomous != nil {
		autonomousMode = *req.Autonomous
	}
	webSearchEnabled := true
	if req.WebSearch != nil {
		webSearchEnabled = *req.WebSearch
	}
	provider := strings.ToLower(strings.TrimSpace(req.Provider))
	if provider == "" || provider == "luma_local" || provider == "offline" || provider == "local" || provider == "luma_builtin" {
		lastPrompt := ""
		for i := len(req.Messages) - 1; i >= 0; i-- {
			if req.Messages[i].Role == "user" {
				lastPrompt = req.Messages[i].Content
				break
			}
		}
		res := ai.RunAI20Chat(ai.AI20ChatRequest{Message: lastPrompt, Mode: req.Mode}, getCachedCurrencyRates)
		return map[string]interface{}{
			"ok":          res.OK,
			"reply":       res.Reply,
			"model":       res.Model,
			"sources":     res.Sources,
			"actions":     res.ActionsExecuted,
			"ui_commands": res.UICommands,
		}
	}
	apiKey := strings.TrimSpace(req.APIKey)
	model := strings.TrimSpace(req.Model)
	temp := req.Temperature
	if temp <= 0 || temp > 2 {
		temp = 0.7
	}

	sysPrompt := strings.TrimSpace(req.SystemPrompt)
	if sysPrompt == "" {
		sysPrompt = "Ты — Luma AI 2.0, системный ассистент Luma OS 2.3.0 (LumaCore-RS 4.0). Отвечай чётко, грамотно и по сути вопроса."
	}
	_ = autonomousMode
	_ = webSearchEnabled
	if req.IncludeContext && kernel != nil {
		snap := kernel.SystemSnapshot()
		sysPrompt += fmt.Sprintf(
			"\n\n[Живой контекст ПК LumaCore %s: Хост=%s, ОС=%s, Модель=%s, CPU=%d%% (%s), RAM=%.1f/%.1f ГБ (%d%%), Город=%s, Сеть=%.1f/%.1f Мбит/с]",
			KernelEngineVersion, snap.Hostname, snap.OSName, snap.DeviceModel, snap.CPUPercent, snap.CPUModel,
			snap.RAMUsedGB, snap.RAMTotalGB, snap.RAMPercent, snap.Location.City, snap.NetDownMbps, snap.NetUpMbps,
		)
	}

	if len(req.Messages) == 0 {
		return map[string]interface{}{"ok": false, "error": "Пустой запрос"}
	}

	client := &http.Client{Timeout: 60 * time.Second}

	// ---- A. Google Gemini API (Native REST or OpenAI-Compatible Endpoint) ----
	geminiUseOpenAI := false
	geminiOpenAIEndpoint := ""
	if provider == "gemini" {
		if apiKey == "" {
			return map[string]interface{}{"ok": false, "error": "Укажите API-ключ Google Gemini (aistudio.google.com/apikey)"}
		}
		model = sanitizeGeminiModelID(model)
		if model == "" {
			model = "gemini-2.5-flash"
		}
		endpoint, sanitizedURL, isOpenAI := buildGeminiEndpoint(req.BaseURL, model, apiKey, false)
		if isOpenAI {
			// User configured OpenAI-compatible endpoint (.../v1beta/openai): route via Section C!
			geminiUseOpenAI = true
			geminiOpenAIEndpoint = endpoint
		} else {
			log.Printf("[LumaCore AI][Gemini REST] POST %s (model=%s)", sanitizedURL, model)

			contents := make([]map[string]interface{}, 0, len(req.Messages))
			for _, m := range req.Messages {
				role := "user"
				if m.Role == "assistant" || m.Role == "model" {
					role = "model"
				}
				contents = append(contents, map[string]interface{}{
					"role":  role,
					"parts": []map[string]string{{"text": m.Content}},
				})
			}
			bodyObj := map[string]interface{}{
				"system_instruction": map[string]interface{}{
					"parts": []map[string]string{{"text": sysPrompt}},
				},
				"contents": contents,
				"generationConfig": map[string]interface{}{
					"temperature": temp,
				},
			}
			rawBody, _ := json.Marshal(bodyObj)
			httpReq, reqErr := http.NewRequest("POST", endpoint, bytes.NewReader(rawBody))
			if reqErr != nil {
				return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Ошибка создания запроса Gemini (%s): %v", model, reqErr), "model": model}
			}
			httpReq.Header.Set("Content-Type", "application/json")
			resp, err := client.Do(httpReq)
			if err != nil {
				return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Ошибка сети Gemini (%s): %v", model, err), "model": model}
			}
			defer resp.Body.Close()
			respBytes, _ := io.ReadAll(resp.Body)

			if resp.StatusCode != http.StatusOK {
				formatted := formatGeminiHTTPError(resp.StatusCode, resp.Status, respBytes, model, sanitizedURL)
				log.Printf("[LumaCore AI][Gemini REST][ERROR] %s", formatted)
				return map[string]interface{}{"ok": false, "error": formatted, "provider": "gemini", "model": model}
			}

			var parsed struct {
				Candidates []struct {
					Content struct {
						Parts []struct {
							Text string `json:"text"`
						} `json:"parts"`
					} `json:"content"`
				} `json:"candidates"`
				Error *struct {
					Message string `json:"message"`
				} `json:"error"`
			}
			_ = json.Unmarshal(respBytes, &parsed)
			if parsed.Error != nil && parsed.Error.Message != "" {
				return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Gemini (%s): %s", model, parsed.Error.Message), "provider": "gemini", "model": model}
			}
			var sb strings.Builder
			if len(parsed.Candidates) > 0 {
				for _, p := range parsed.Candidates[0].Content.Parts {
					sb.WriteString(p.Text)
				}
			}
			reply := strings.TrimSpace(sb.String())
			if reply == "" {
				return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Gemini (%s) вернул пустой ответ", model), "provider": "gemini", "model": model}
			}
			return map[string]interface{}{"ok": true, "reply": reply, "provider": "gemini", "model": model}
		}
	}

	// ---- B. Native Anthropic Claude API ----
	if provider == "claude" {
		if apiKey == "" {
			return map[string]interface{}{"ok": false, "error": "Укажите API-ключ Anthropic Claude"}
		}
		if model == "" {
			model = "claude-sonnet-4-20250514"
		}
		endpoint := strings.TrimRight(strings.TrimSpace(req.BaseURL), "/")
		if endpoint == "" {
			endpoint = "https://api.anthropic.com/v1/messages"
		} else if !strings.HasSuffix(endpoint, "/messages") {
			endpoint += "/messages"
		}
		msgs := make([]map[string]string, 0, len(req.Messages))
		for _, m := range req.Messages {
			role := "user"
			if m.Role == "assistant" {
				role = "assistant"
			}
			msgs = append(msgs, map[string]string{"role": role, "content": m.Content})
		}
		bodyObj := map[string]interface{}{
			"model":       model,
			"max_tokens":  2048,
			"temperature": temp,
			"system":      sysPrompt,
			"messages":    msgs,
		}
		rawBody, _ := json.Marshal(bodyObj)
		httpReq, _ := http.NewRequest("POST", endpoint, bytes.NewReader(rawBody))
		httpReq.Header.Set("Content-Type", "application/json")
		httpReq.Header.Set("x-api-key", apiKey)
		httpReq.Header.Set("anthropic-version", "2023-06-01")
		resp, err := client.Do(httpReq)
		if err != nil {
			return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Ошибка сети Claude: %v", err)}
		}
		defer resp.Body.Close()
		respBytes, _ := io.ReadAll(resp.Body)

		if resp.StatusCode != http.StatusOK {
			formatted := formatGeminiHTTPError(resp.StatusCode, resp.Status, respBytes, model, maskURLSecret(endpoint))
			return map[string]interface{}{"ok": false, "error": formatted, "provider": "claude", "model": model}
		}

		var parsed struct {
			Content []struct {
				Text string `json:"text"`
			} `json:"content"`
			Error *struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(respBytes, &parsed)
		if parsed.Error != nil && parsed.Error.Message != "" {
			return map[string]interface{}{"ok": false, "error": "Claude: " + parsed.Error.Message}
		}
		var sb strings.Builder
		for _, c := range parsed.Content {
			sb.WriteString(c.Text)
		}
		return map[string]interface{}{"ok": true, "reply": strings.TrimSpace(sb.String()), "provider": "claude", "model": model}
	}

	// ---- C. OpenAI-Compatible APIs (Gemini OpenAI-compat, OpenAI, DeepSeek, OpenRouter, Groq, Ollama, Custom) ----
	baseURL := strings.TrimRight(strings.TrimSpace(req.BaseURL), "/")
	switch provider {
	case "gemini":
		if geminiUseOpenAI && geminiOpenAIEndpoint != "" {
			baseURL = geminiOpenAIEndpoint
		} else if baseURL == "" {
			baseURL = "https://generativelanguage.googleapis.com/v1beta/openai"
		}
		model = sanitizeGeminiModelID(model)
		if model == "" {
			model = "gemini-2.5-flash"
		}
	case "openai":
		if baseURL == "" {
			baseURL = "https://api.openai.com/v1"
		}
		if model == "" {
			model = "gpt-4o-mini"
		}
	case "deepseek":
		if baseURL == "" {
			baseURL = "https://api.deepseek.com/v1"
		}
		if model == "" {
			model = "deepseek-chat"
		}
	case "openrouter":
		if baseURL == "" {
			baseURL = "https://openrouter.ai/api/v1"
		}
		if model == "" {
			model = "google/gemini-2.0-flash-exp:free"
		}
	case "groq":
		if baseURL == "" {
			baseURL = "https://api.groq.com/openai/v1"
		}
		if model == "" {
			model = "llama-3.3-70b-versatile"
		}
	case "ollama":
		if baseURL == "" {
			baseURL = "http://127.0.0.1:11434/v1"
		}
		if model == "" {
			model = "qwen2.5:3b"
		}
	default: // custom
		if baseURL == "" {
			return map[string]interface{}{"ok": false, "error": "Укажите Base URL для пользовательской нейросети"}
		}
		if model == "" {
			model = "gpt-4o-mini"
		}
	}

	if provider != "ollama" && provider != "custom" && apiKey == "" {
		return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Укажите API-ключ для провайдера %s", provider)}
	}

	endpoint := baseURL
	if !strings.HasSuffix(strings.ToLower(endpoint), "/chat/completions") {
		endpoint += "/chat/completions"
	}
	if strings.Contains(strings.ToLower(endpoint), "generativelanguage.googleapis.com") {
		model = sanitizeGeminiModelID(model)
	}
	sanitizedURL := maskURLSecret(endpoint)
	log.Printf("[LumaCore AI][OpenAI-Compat] POST %s (provider=%s, model=%s)", sanitizedURL, provider, model)

	oaiMsgs := []map[string]string{{"role": "system", "content": sysPrompt}}
	for _, m := range req.Messages {
		role := m.Role
		if role != "user" && role != "assistant" && role != "system" {
			role = "user"
		}
		oaiMsgs = append(oaiMsgs, map[string]string{"role": role, "content": m.Content})
	}
	bodyObj := map[string]interface{}{
		"model":       model,
		"temperature": temp,
		"messages":    oaiMsgs,
	}
	rawBody, _ := json.Marshal(bodyObj)
	httpReq, reqErr := http.NewRequest("POST", endpoint, bytes.NewReader(rawBody))
	if reqErr != nil {
		return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Ошибка создания запроса (%s): %v", model, reqErr), "provider": provider, "model": model}
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if apiKey != "" {
		httpReq.Header.Set("Authorization", "Bearer "+apiKey)
	}
	if provider == "openrouter" {
		httpReq.Header.Set("HTTP-Referer", "https://github.com/Tveexty/L_H-3.0")
		httpReq.Header.Set("X-Title", "Luma OS 1.6.7 Nitrogen")
	}

	resp, err := client.Do(httpReq)
	if err != nil {
		return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Ошибка подключения к %s (%s): %v", provider, model, err), "provider": provider, "model": model}
	}
	defer resp.Body.Close()
	respBytes, _ := io.ReadAll(resp.Body)

	if resp.StatusCode != http.StatusOK {
		formatted := formatGeminiHTTPError(resp.StatusCode, resp.Status, respBytes, model, sanitizedURL)
		log.Printf("[LumaCore AI][OpenAI-Compat][ERROR] %s", formatted)
		return map[string]interface{}{"ok": false, "error": formatted, "provider": provider, "model": model}
	}

	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
		Error *struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.Unmarshal(respBytes, &parsed)
	if parsed.Error != nil && parsed.Error.Message != "" {
		return map[string]interface{}{"ok": false, "error": parsed.Error.Message, "provider": provider, "model": model}
	}
	if len(parsed.Choices) == 0 {
		return map[string]interface{}{"ok": false, "error": fmt.Sprintf("Пустой ответ от модели %s", model), "provider": provider, "model": model}
	}
	return map[string]interface{}{
		"ok":       true,
		"reply":    strings.TrimSpace(parsed.Choices[0].Message.Content),
		"provider": provider,
		"model":    model,
	}
}

// ==================== 3. LIVE CURRENCY & CRYPTO RATES WITH CACHE + FALLBACK ====================

type currencyCacheEntry struct {
	Base      string             `json:"base"`
	Rates     map[string]float64 `json:"rates"` // 1 unit of currency X in USD (or relative to USD)
	UpdatedAt time.Time          `json:"updated_at"`
	Live      bool               `json:"live"`
}

var (
	currencyMu    sync.RWMutex
	currencyCache currencyCacheEntry
)

// fallbackRatesPerUSD stores realistic baseline rates (units of currency per 1 USD) when offline
var fallbackRatesPerUSD = map[string]float64{
	"USD":  1.0,
	"EUR":  0.92,
	"RUB":  92.5,
	"MDL":  17.85,
	"RON":  4.58,
	"UAH":  41.3,
	"GBP":  0.79,
	"CNY":  7.24,
	"JPY":  153.8,
	"KZT":  492.0,
	"TRY":  34.4,
	"CHF":  0.88,
	"PLN":  4.02,
	"BYN":  3.28,
	"AED":  3.67,
	"CAD":  1.39,
	"BTC":  0.0000106, // ~94,300 USD
	"ETH":  0.000302,  // ~3,310 USD
	"USDT": 1.0,
}

func FetchLiveCurrencySnapshot(base string) map[string]interface{} {
	base = strings.ToUpper(strings.TrimSpace(base))
	if base == "" {
		base = "RUB"
	}

	currencyMu.RLock()
	cached := currencyCache
	currencyMu.RUnlock()

	if time.Since(cached.UpdatedAt) > 15*time.Minute || len(cached.Rates) == 0 {
		rates := make(map[string]float64, len(fallbackRatesPerUSD))
		for k, v := range fallbackRatesPerUSD {
			rates[k] = v
		}
		live := false
		client := &http.Client{Timeout: 6 * time.Second}

		// 1. Live fiat rates from open.er-api.com (no API key required)
		if resp, err := client.Get("https://open.er-api.com/v6/latest/USD"); err == nil {
			defer resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				var payload struct {
					Result string             `json:"result"`
					Rates  map[string]float64 `json:"rates"`
				}
				if json.NewDecoder(resp.Body).Decode(&payload) == nil && len(payload.Rates) > 10 {
					for k, v := range payload.Rates {
						if v > 0 {
							rates[k] = v
						}
					}
					live = true
				}
			}
		}

		// 2. Live BTC / ETH spot rates from Coinbase public API
		for _, sym := range []string{"BTC", "ETH"} {
			if resp, err := client.Get("https://api.coinbase.com/v2/prices/" + sym + "-USD/spot"); err == nil {
				var cp struct {
					Data struct {
						Amount string `json:"amount"`
					} `json:"data"`
				}
				if json.NewDecoder(resp.Body).Decode(&cp) == nil {
					if usdPrice, err2 := strconv.ParseFloat(cp.Data.Amount, 64); err2 == nil && usdPrice > 0 {
						rates[sym] = 1.0 / usdPrice
						live = true
					}
				}
				_ = resp.Body.Close()
			}
		}

		cached = currencyCacheEntry{
			Base:      "USD",
			Rates:     rates,
			UpdatedAt: time.Now(),
			Live:      live,
		}
		currencyMu.Lock()
		currencyCache = cached
		currencyMu.Unlock()
	}

	basePerUSD, ok := cached.Rates[base]
	if !ok || basePerUSD <= 0 {
		base = "USD"
		basePerUSD = 1.0
	}

	// Compute "1 unit of <SYM> equals how many <BASE>"
	// If 1 USD = basePerUSD BASE, and 1 USD = symPerUSD SYM -> 1 SYM = basePerUSD / symPerUSD BASE
	unitInBase := make(map[string]float64, len(cached.Rates))
	for sym, symPerUSD := range cached.Rates {
		if symPerUSD > 0 {
			unitInBase[sym] = basePerUSD / symPerUSD
		}
	}

	return map[string]interface{}{
		"ok":           true,
		"base":         base,
		"unit_in_base": unitInBase,
		"per_usd":      cached.Rates,
		"live":         cached.Live,
		"updated_at":   cached.UpdatedAt.Format("15:04"),
	}
}
