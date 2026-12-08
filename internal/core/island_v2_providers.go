package core

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS BETA H26.12.2: DYNAMIC ISLAND 2.0 DATA PROVIDERS ====================
// Modular providers mirroring the Arusaky/Dynamic-Island- v1.7.4 architecture:
// 1. LyricsService        — live lrclib.net synced LRC API + timestamp parser + in-memory cache
// 2. MediaProvider        — Windows GSMTC session, real album cover thumbnail, dominant color extractor & audio outputs
// 3. NotificationProvider — Windows Toast/UIA notifications, inline reply store, incoming calls (Telegram/Discord/Phone Link)
// 4. SystemEventsProvider — real-time hardware & OS state transition watcher (AC/Battery, BT, USB, Wi-Fi, Volume, Mic, DND)

// ---------- 1. LyricsService (lrclib.net) ----------

var (
	lyricsCacheMu sync.RWMutex
	lyricsCache   = map[string]IslandV2LyricsResponse{}
	lrcLineRe     = regexp.MustCompile(`\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]`)
)

func parseLRC(synced string) []IslandV2LyricLine {
	out := make([]IslandV2LyricLine, 0, 48)
	for _, rawLine := range strings.Split(synced, "\n") {
		matches := lrcLineRe.FindAllStringSubmatch(rawLine, -1)
		if len(matches) == 0 {
			continue
		}
		text := strings.TrimSpace(lrcLineRe.ReplaceAllString(rawLine, ""))
		if text == "" {
			text = "♪"
		}
		for _, m := range matches {
			mins, _ := strconv.Atoi(m[1])
			secs, _ := strconv.Atoi(m[2])
			ms := 0
			if len(m) > 3 && m[3] != "" {
				frac := m[3]
				if len(frac) == 1 {
					frac += "00"
				} else if len(frac) == 2 {
					frac += "0"
				}
				ms, _ = strconv.Atoi(frac[:3])
			}
			totalMs := (mins*60+secs)*1000 + ms
			out = append(out, IslandV2LyricLine{TimeMs: totalMs, Text: text})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].TimeMs < out[j].TimeMs })
	return out
}

func FetchSyncedLyricsLRCLib(track, artist string, durationSec float64) IslandV2LyricsResponse {
	track = strings.TrimSpace(track)
	artist = strings.TrimSpace(artist)
	if track == "" {
		return IslandV2LyricsResponse{OK: false, Source: "lrclib.net", Error: "Не указано название трека"}
	}
	cacheKey := strings.ToLower(track + "|" + artist)
	lyricsCacheMu.RLock()
	if cached, ok := lyricsCache[cacheKey]; ok {
		lyricsCacheMu.RUnlock()
		return cached
	}
	lyricsCacheMu.RUnlock()

	type lrclibRecord struct {
		TrackName    string  `json:"trackName"`
		ArtistName   string  `json:"artistName"`
		Duration     float64 `json:"duration"`
		PlainLyrics  string  `json:"plainLyrics"`
		SyncedLyrics string  `json:"syncedLyrics"`
	}

	client := &http.Client{Timeout: 6 * time.Second}
	fetchOne := func(endpoint string) (*lrclibRecord, error) {
		req, err := http.NewRequest(http.MethodGet, endpoint, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("User-Agent", "LumaOS-DynamicIsland/H26.12.2 (https://github.com/Tveexty/L_H-3.0)")
		resp, err := client.Do(req)
		if err != nil {
			return nil, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
		}
		raw, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
		if err != nil {
			return nil, err
		}
		var rec lrclibRecord
		if err := json.Unmarshal(raw, &rec); err == nil && (rec.SyncedLyrics != "" || rec.PlainLyrics != "") {
			return &rec, nil
		}
		var list []lrclibRecord
		if err := json.Unmarshal(raw, &list); err == nil && len(list) > 0 {
			for i := range list {
				if list[i].SyncedLyrics != "" {
					return &list[i], nil
				}
			}
			return &list[0], nil
		}
		return nil, fmt.Errorf("empty")
	}

	var rec *lrclibRecord
	q := url.Values{}
	q.Set("track_name", track)
	if artist != "" {
		q.Set("artist_name", artist)
	}
	if durationSec > 10 {
		q.Set("duration", strconv.Itoa(int(math.Round(durationSec))))
	}
	if r, err := fetchOne("https://lrclib.net/api/get?" + q.Encode()); err == nil {
		rec = r
	} else {
		sq := url.Values{}
		if artist != "" {
			sq.Set("q", track+" "+artist)
		} else {
			sq.Set("q", track)
		}
		if r2, err2 := fetchOne("https://lrclib.net/api/search?" + sq.Encode()); err2 == nil {
			rec = r2
		}
	}

	if rec == nil {
		res := IslandV2LyricsResponse{
			OK:     false,
			Track:  track,
			Artist: artist,
			Synced: false,
			Lines:  []IslandV2LyricLine{},
			Source: "lrclib.net",
			Error:  "Текст песни не найден в базе lrclib.net",
		}
		return res
	}

	lines := parseLRC(rec.SyncedLyrics)
	synced := len(lines) > 0
	if !synced && rec.PlainLyrics != "" {
		for idx, l := range strings.Split(rec.PlainLyrics, "\n") {
			t := strings.TrimSpace(l)
			if t != "" {
				lines = append(lines, IslandV2LyricLine{TimeMs: idx * 3500, Text: t})
			}
		}
	}

	res := IslandV2LyricsResponse{
		OK:          true,
		Track:       rec.TrackName,
		Artist:      rec.ArtistName,
		Synced:      synced,
		Lines:       lines,
		PlainLyrics: rec.PlainLyrics,
		Source:      "lrclib.net",
	}
	lyricsCacheMu.Lock()
	if len(lyricsCache) > 64 {
		lyricsCache = map[string]IslandV2LyricsResponse{}
	}
	lyricsCache[cacheKey] = res
	lyricsCacheMu.Unlock()
	return res
}

// ---------- 2. MediaProvider (GSMTC + Dominant Color + Cover Thumbnail) ----------

var (
	islandThumbMu      sync.RWMutex
	islandThumbKey     string
	islandThumbBase64  string
	islandThumbDomHex  = "#38bdf8"
	islandThumbFetched time.Time
)

func extractDominantHexFromImageBytes(raw []byte) string {
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return "#38bdf8"
	}
	b := img.Bounds()
	w := b.Dx()
	h := b.Dy()
	if w <= 0 || h <= 0 {
		return "#38bdf8"
	}
	stepX := w / 20
	if stepX < 1 {
		stepX = 1
	}
	stepY := h / 20
	if stepY < 1 {
		stepY = 1
	}
	var sumR, sumG, sumB, weightSum float64
	for y := b.Min.Y; y < b.Max.Y; y += stepY {
		for x := b.Min.X; x < b.Max.X; x += stepX {
			r32, g32, b32, a32 := img.At(x, y).RGBA()
			if a32 < 0x4000 {
				continue
			}
			r := float64(r32 >> 8)
			g := float64(g32 >> 8)
			bl := float64(b32 >> 8)
			mx := math.Max(r, math.Max(g, bl))
			mn := math.Min(r, math.Min(g, bl))
			sat := 0.0
			if mx > 0 {
				sat = (mx - mn) / mx
			}
			lum := (r + g + bl) / (3.0 * 255.0)
			// Prefer vibrant mid-brightness album colors
			if lum < 0.10 || lum > 0.94 {
				continue
			}
			wScore := 0.25 + sat*2.5
			sumR += r * wScore
			sumG += g * wScore
			sumB += bl * wScore
			weightSum += wScore
		}
	}
	if weightSum <= 0 {
		return "#38bdf8"
	}
	rr := uint8(math.Min(255, math.Max(36, sumR/weightSum)))
	gg := uint8(math.Min(255, math.Max(36, sumG/weightSum)))
	bb := uint8(math.Min(255, math.Max(36, sumB/weightSum)))
	return fmt.Sprintf("#%02x%02x%02x", rr, gg, bb)
}

func deterministicAlbumColor(seed string) string {
	palette := []string{"#38bdf8", "#a855f7", "#f43f5e", "#10b981", "#f59e0b", "#6366f1", "#ec4899", "#06b6d4"}
	if seed == "" {
		return "#38bdf8"
	}
	h := 0
	for _, r := range seed {
		h = (h*31 + int(r)) & 0x7fffffff
	}
	return palette[h%len(palette)]
}

func getIslandV2MediaState(kernel *LumaKernel) IslandV2MediaState {
	snap := kernel.SystemSnapshot()
	m := snap.Media

	// Double-check all sessions: if any session is actively playing, ALWAYS prefer it over a paused/empty top-level slot!
	if (!m.IsPlaying || strings.TrimSpace(m.Title) == "") && len(m.Sessions) > 0 {
		for _, s := range m.Sessions {
			if s.IsPlaying && (strings.TrimSpace(s.Title) != "" || strings.TrimSpace(s.Artist) != "") {
				m.Available = true
				m.IsPlaying = true
				m.Title = strings.TrimSpace(s.Title)
				m.Artist = strings.TrimSpace(s.Artist)
				m.SourceApp = firstNonEmpty(strings.TrimSpace(s.DisplayName), strings.TrimSpace(s.SourceApp), m.SourceApp)
				m.PositionSec = s.PositionSec
				m.DurationSec = s.DurationSec
				break
			}
		}
		if strings.TrimSpace(m.Title) == "" {
			for _, s := range m.Sessions {
				if s.IsPlaying || strings.TrimSpace(s.Title) != "" {
					m.Available = true
					m.IsPlaying = s.IsPlaying
					m.Title = firstNonEmpty(strings.TrimSpace(s.Title), strings.TrimSpace(s.DisplayName), "Воспроизведение")
					m.Artist = strings.TrimSpace(s.Artist)
					m.SourceApp = firstNonEmpty(strings.TrimSpace(s.DisplayName), strings.TrimSpace(s.SourceApp), m.SourceApp)
					m.PositionSec = s.PositionSec
					m.DurationSec = s.DurationSec
					break
				}
			}
		}
	}
	if m.IsPlaying && strings.TrimSpace(m.Title) == "" {
		m.Title = firstNonEmpty(strings.TrimSpace(m.SourceApp), "Музыка")
	}

	key := strings.TrimSpace(m.Title) + "|" + strings.TrimSpace(m.Artist)

	islandThumbMu.RLock()
	cachedKey := islandThumbKey
	thumb := islandThumbBase64
	domHex := islandThumbDomHex
	lastFetch := islandThumbFetched
	islandThumbMu.RUnlock()

	if m.Title != "" && (key != cachedKey || (thumb == "" && time.Since(lastFetch) > 8*time.Second)) {
		// Fast path: check thumbnail already captured inside the persistent WinRT SMTC watcher (0 extra PowerShell spawns!)
		if rawFast := kernel.probe.GetCachedMediaThumbnail(key); len(rawFast) > 64 {
			newThumb := "data:image/png;base64," + base64.StdEncoding.EncodeToString(rawFast)
			newHex := extractDominantHexFromImageBytes(rawFast)
			islandThumbMu.Lock()
			islandThumbKey = key
			islandThumbFetched = time.Now()
			islandThumbBase64 = newThumb
			islandThumbDomHex = newHex
			islandThumbMu.Unlock()
			thumb = newThumb
			domHex = newHex
		} else {
			islandThumbMu.Lock()
			islandThumbKey = key
			islandThumbFetched = time.Now()
			islandThumbMu.Unlock()
			go func(k, title string) {
				rawImg := fetchWindowsGSMTCThumbnailOS()
				newThumb := ""
				newHex := deterministicAlbumColor(title)
				if len(rawImg) > 64 {
					newThumb = "data:image/png;base64," + base64.StdEncoding.EncodeToString(rawImg)
					newHex = extractDominantHexFromImageBytes(rawImg)
				}
				islandThumbMu.Lock()
				if islandThumbKey == k {
					islandThumbBase64 = newThumb
					islandThumbDomHex = newHex
				}
				islandThumbMu.Unlock()
			}(key, m.Title)
			if domHex == "" || key != cachedKey {
				domHex = deterministicAlbumColor(m.Title)
			}
		}
	}
	if m.Title == "" {
		thumb = ""
		domHex = "#38bdf8"
	}

	audioDevs := kernel.probe.ListAudioDevices(false)
	activeOut := ""
	for _, out := range audioDevs.Outputs {
		if out.IsDefault {
			activeOut = out.ID
			break
		}
	}

	return IslandV2MediaState{
		Available:       m.Available || m.IsPlaying || strings.TrimSpace(m.Title) != "",
		IsPlaying:       m.IsPlaying,
		Title:           strings.TrimSpace(m.Title),
		Artist:          strings.TrimSpace(m.Artist),
		SourceApp:       strings.TrimSpace(m.SourceApp),
		PositionSec:     m.PositionSec,
		DurationSec:     m.DurationSec,
		ThumbnailBase64: thumb,
		DominantHex:     domHex,
		AudioOutputs:    audioDevs.Outputs,
		ActiveOutputID:  activeOut,
		UpdatedAtMs:     time.Now().UnixMilli(),
	}
}

// ---------- 3. NotificationProvider & Incoming Call State ----------

type islandV2NotifState struct {
	mu            sync.RWMutex
	dismissedIDs  map[string]bool
	activeCall    IslandV2Call
	customNotifs  []IslandV2Notification
	replyLog      []map[string]interface{}
	simDownloads  []IslandV2Download
}

var islandNotifStore = &islandV2NotifState{
	dismissedIDs: map[string]bool{},
}

func isCallNotification(app, title, body string) bool {
	s := strings.ToLower(app + " " + title + " " + body)
	hasApp := strings.Contains(s, "telegram") || strings.Contains(s, "discord") ||
		strings.Contains(s, "phone") || strings.Contains(s, "связь с телефоном") ||
		strings.Contains(s, "whatsapp") || strings.Contains(s, "teams") || strings.Contains(s, "zoom")
	hasCallWord := strings.Contains(s, "входящий звонок") || strings.Contains(s, "incoming call") ||
		strings.Contains(s, "звонит") || strings.Contains(s, "calling you") || strings.Contains(s, "видеозвонок")
	return hasApp && hasCallWord
}

func collectIslandV2Notifications(notifBridge *OSNotificationBridge) ([]IslandV2Notification, IslandV2Call) {
	islandNotifStore.mu.RLock()
	call := islandNotifStore.activeCall
	out := make([]IslandV2Notification, 0, 12)
	for _, cn := range islandNotifStore.customNotifs {
		if !islandNotifStore.dismissedIDs[cn.ID] {
			out = append(out, cn)
		}
	}
	dismissedCopy := make(map[string]bool, len(islandNotifStore.dismissedIDs))
	for k, v := range islandNotifStore.dismissedIDs {
		dismissedCopy[k] = v
	}
	islandNotifStore.mu.RUnlock()

	if notifBridge != nil {
		cutoff := time.Now().Add(-15 * time.Minute).UnixMilli()
		for _, it := range notifBridge.List(cutoff) {
			if dismissedCopy[it.ID] {
				continue
			}
			if !call.Active && isCallNotification(it.App, it.Title, it.Body) {
				call = IslandV2Call{
					Active:      true,
					ID:          it.ID,
					App:         it.App,
					Caller:      firstNonEmpty(it.Sender, it.Title, it.App),
					Subtitle:    firstNonEmpty(it.Body, "Входящий звонок"),
					Avatar:      it.AvatarURL,
					State:       "incoming",
					StartedAtMs: it.Timestamp,
				}
				continue
			}
			canReply := strings.Contains(strings.ToLower(it.App), "telegram") ||
				strings.Contains(strings.ToLower(it.App), "discord") ||
				strings.Contains(strings.ToLower(it.App), "whatsapp") ||
				strings.Contains(strings.ToLower(it.App), "vk") ||
				strings.Contains(strings.ToLower(it.App), "sms") ||
				strings.Contains(strings.ToLower(it.App), "phone")
			out = append(out, IslandV2Notification{
				ID:         it.ID,
				App:        firstNonEmpty(it.App, "Windows"),
				Sender:     firstNonEmpty(it.Sender, it.Title),
				Title:      it.Title,
				Body:       it.Body,
				Avatar:     it.AvatarURL,
				Timestamp:  it.Timestamp,
				CanReply:   canReply,
				WinNotifID: it.WinNotifID,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Timestamp > out[j].Timestamp })
	if len(out) > 10 {
		out = out[:10]
	}
	return out, call
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

// ---------- 4. SystemEventsProvider (Real Windows Hardware & OS Transitions) ----------

type islandV2EventWatcher struct {
	mu          sync.RWMutex
	started     bool
	nextID      int64
	events      []IslandV2SystemEvent
	lastVolume  int
	lastMuted   bool
	lastCharge  bool
	lastLowBat  bool
	lastWifi    bool
	lastDrives  map[string]bool
	lastBTDevs  map[string]int
	initialized bool
}

var islandEventBus = &islandV2EventWatcher{
	lastDrives: map[string]bool{},
	lastBTDevs: map[string]int{},
}

func (w *islandV2EventWatcher) Emit(kind, title, subtitle string, percent int, accent string, durMs int) IslandV2SystemEvent {
	if durMs <= 0 {
		durMs = 2800
	}
	w.mu.Lock()
	w.nextID++
	ev := IslandV2SystemEvent{
		ID:          w.nextID,
		Kind:        kind,
		Title:       title,
		Subtitle:    subtitle,
		Percent:     percent,
		AccentHex:   accent,
		CreatedAtMs: time.Now().UnixMilli(),
		DurationMs:  durMs,
	}
	w.events = append(w.events, ev)
	if len(w.events) > 30 {
		w.events = w.events[len(w.events)-30:]
	}
	w.mu.Unlock()
	return ev
}

func (w *islandV2EventWatcher) Recent(sinceID int64) []IslandV2SystemEvent {
	w.mu.RLock()
	defer w.mu.RUnlock()
	out := make([]IslandV2SystemEvent, 0, len(w.events))
	cutoff := time.Now().Add(-15 * time.Second).UnixMilli()
	for _, e := range w.events {
		if e.ID > sinceID && e.CreatedAtMs >= cutoff {
			out = append(out, e)
		}
	}
	return out
}

func StartIslandV2SystemEventsWatcher(kernel *LumaKernel) {
	islandEventBus.mu.Lock()
	if islandEventBus.started {
		islandEventBus.mu.Unlock()
		return
	}
	islandEventBus.started = true
	islandEventBus.mu.Unlock()

	go func() {
		ticker := time.NewTicker(1500 * time.Millisecond)
		defer ticker.Stop()
		for range ticker.C {
			snap := kernel.SystemSnapshot()
			drives := listRemovableDriveLettersOS()
			curDrives := map[string]bool{}
			for _, d := range drives {
				curDrives[d] = true
			}

			islandEventBus.mu.Lock()
			if !islandEventBus.initialized {
				islandEventBus.lastCharge = snap.BatteryCharging
				islandEventBus.lastLowBat = snap.BatteryPresent && snap.BatteryPercent <= 20 && !snap.BatteryCharging
				islandEventBus.lastDrives = curDrives
				islandEventBus.initialized = true
				islandEventBus.mu.Unlock()
				continue
			}

			// 1. Battery / Charger plug & unplug
			if snap.BatteryPresent && snap.BatteryCharging != islandEventBus.lastCharge {
				islandEventBus.lastCharge = snap.BatteryCharging
				islandEventBus.mu.Unlock()
				if snap.BatteryCharging {
					islandEventBus.Emit("charge_on", "Зарядка подключена", fmt.Sprintf("Заряд %d%%", snap.BatteryPercent), snap.BatteryPercent, "#10b981", 3200)
				} else {
					islandEventBus.Emit("charge_off", "Работа от батареи", fmt.Sprintf("Осталось %d%%", snap.BatteryPercent), snap.BatteryPercent, "#f59e0b", 2800)
				}
				islandEventBus.mu.Lock()
			}
			// 2. Low battery alert (< 20%)
			isLow := snap.BatteryPresent && snap.BatteryPercent > 0 && snap.BatteryPercent <= 20 && !snap.BatteryCharging
			if isLow && !islandEventBus.lastLowBat {
				islandEventBus.lastLowBat = true
				islandEventBus.mu.Unlock()
				islandEventBus.Emit("battery_low", "Низкий заряд батареи", fmt.Sprintf("Осталось %d%% — подключите зарядку", snap.BatteryPercent), snap.BatteryPercent, "#ef4444", 4200)
				islandEventBus.mu.Lock()
			} else if !isLow {
				islandEventBus.lastLowBat = false
			}

			// 3. USB removable drive mount / unmount
			for d := range curDrives {
				if !islandEventBus.lastDrives[d] {
					islandEventBus.mu.Unlock()
					islandEventBus.Emit("usb_in", "Подключён USB-накопитель", "Диск "+d, -1, "#38bdf8", 3200)
					islandEventBus.mu.Lock()
				}
			}
			for d := range islandEventBus.lastDrives {
				if !curDrives[d] {
					islandEventBus.mu.Unlock()
					islandEventBus.Emit("usb_out", "USB-накопитель извлечён", "Диск "+d, -1, "#94a3b8", 2600)
					islandEventBus.mu.Lock()
				}
			}
			islandEventBus.lastDrives = curDrives
			islandEventBus.mu.Unlock()
		}
	}()
}
