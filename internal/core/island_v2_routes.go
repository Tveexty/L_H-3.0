package core

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// ==================== LUMA OS BETA H26.12.2: DYNAMIC ISLAND 2.0 REST API ROUTES ====================
// Registers /api/kernel/island/v2/* endpoints connecting React Dynamic Island 2.0 UI
// to real Windows GSMTC, lrclib.net LyricsService, NotificationProvider, SystemEventsProvider,
// 1-frame Island-Hidden Screenshot capture, and Zero-Flicker Win32 Overlay synchronization.

func RegisterIslandV2Routes(mux *http.ServeMux, kernel *LumaKernel, notifBridge *OSNotificationBridge) {
	StartIslandV2SystemEventsWatcher(kernel)

	// 1. Config GET / POST (0.5px geometry, physics presets, materials, gestures)
	mux.HandleFunc("/api/kernel/island/v2/config", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			cur := getIslandV2Config()
			if err := json.NewDecoder(io.LimitReader(r.Body, 64*1024)).Decode(&cur); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			saved := saveIslandV2Config(cur)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":            true,
				"config":        saved,
				"native_active": isIslandV2NativeOverlayActiveOS(),
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":            true,
			"config":        getIslandV2Config(),
			"native_active": isIslandV2NativeOverlayActiveOS(),
		})
	})

	// 2. Unified State Snapshot (Media + Cover + Dominant Color + Audio Outputs + Notifs + Calls + Downloads + Events)
	mux.HandleFunc("/api/kernel/island/v2/state", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		sinceEvID, _ := strconv.ParseInt(r.URL.Query().Get("since_event_id"), 10, 64)
		snap := kernel.SystemSnapshot()
		media := getIslandV2MediaState(kernel)
		notifs, call := collectIslandV2Notifications(notifBridge)
		events := islandEventBus.Recent(sinceEvID)

		islandNotifStore.mu.RLock()
		dls := append([]IslandV2Download(nil), islandNotifStore.simDownloads...)
		islandNotifStore.mu.RUnlock()

		// Also surface active Steam / system download if present
		if sd := getSmartDockStatus("", "", notifBridge); sd != nil {
			if rawDls, ok := sd["downloads"].([]map[string]interface{}); ok {
				for _, item := range rawDls {
					pct, _ := item["percent"].(int)
					lbl, _ := item["name"].(string)
					if lbl != "" && pct >= 0 && pct < 100 {
						dls = append(dls, IslandV2Download{
							ID:      "dl_" + lbl,
							Label:   lbl,
							Source:  "Steam / OS",
							Percent: pct,
						})
					}
				}
			}
		}

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":              true,
			"media":           media,
			"notifications":   notifs,
			"call":            call,
			"downloads":       dls,
			"events":          events,
			"fullscreen_game": detectFullscreenGameOS(),
			"native_active":   isIslandV2NativeOverlayActiveOS(),
			"telemetry": map[string]interface{}{
				"battery_present":  snap.BatteryPresent,
				"battery_percent":  snap.BatteryPercent,
				"battery_charging": snap.BatteryCharging,
				"net_down_mbps":    snap.NetDownMbps,
				"net_up_mbps":      snap.NetUpMbps,
				"cpu_percent":      snap.CPUPercent,
				"ram_percent":      snap.RAMPercent,
				"city":             snap.Location.City,
			},
		})
	})

	// 3. Synced Lyrics via lrclib.net
	mux.HandleFunc("/api/kernel/island/v2/lyrics", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		track := r.URL.Query().Get("track")
		artist := r.URL.Query().Get("artist")
		durSec, _ := strconv.ParseFloat(r.URL.Query().Get("duration"), 64)
		res := FetchSyncedLyricsLRCLib(track, artist, durSec)
		_ = json.NewEncoder(w).Encode(res)
	})

	// 4. Media & Audio Output Control (GSMTC play/pause/prev/next + Windows audio output switch)
	mux.HandleFunc("/api/kernel/island/v2/media/action", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Action    string `json:"action"` // playpause | prev | next | set_output
			SourceApp string `json:"source_app"`
			OutputID  string `json:"output_id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		if req.Action == "set_output" && strings.TrimSpace(req.OutputID) != "" {
			err := kernel.probe.SetDefaultAudioDevice(req.OutputID, "output")
			if err != nil {
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			islandEventBus.Emit("bt_connect", "Аудиовыход изменён", "Выбран новый вывод звука Windows", -1, "#38bdf8", 2400)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "output_id": req.OutputID})
			return
		}
		if req.Action == "refresh" {
			_ = kernel.probe.RefreshMediaSessions()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "media": getIslandV2MediaState(kernel)})
			return
		}
		var err error
		if strings.TrimSpace(req.SourceApp) != "" {
			_, err = kernel.probe.ControlMediaSession(req.SourceApp, req.Action)
		} else {
			_, err = kernel.probe.ControlMedia(req.Action)
		}
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "action": req.Action})
	})

	// 5. Notifications Inline Reply / Dismiss / Simulate
	mux.HandleFunc("/api/kernel/island/v2/notifications/reply", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID         string `json:"id"`
			App        string `json:"app"`
			Sender     string `json:"sender"`
			ReplyText  string `json:"reply_text"`
			WinNotifID uint32 `json:"win_notif_id"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err != nil || strings.TrimSpace(req.ReplyText) == "" {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Пустой текст ответа"})
			return
		}
		islandNotifStore.mu.Lock()
		islandNotifStore.dismissedIDs[req.ID] = true
		islandNotifStore.replyLog = append(islandNotifStore.replyLog, map[string]interface{}{
			"id": req.ID, "app": req.App, "sender": req.Sender, "reply": req.ReplyText, "ts": time.Now().UnixMilli(),
		})
		islandNotifStore.mu.Unlock()
		if notifBridge != nil && req.ID != "" {
			notifBridge.Dismiss(req.ID, req.WinNotifID)
		}
		islandEventBus.Emit("dnd", fmt.Sprintf("Ответ отправлен (%s)", firstNonEmpty(req.App, "Чат")), req.ReplyText, -1, "#10b981", 2600)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "sent": true, "reply_text": req.ReplyText})
	})

	mux.HandleFunc("/api/kernel/island/v2/notifications/dismiss", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			ID         string `json:"id"`
			WinNotifID uint32 `json:"win_notif_id"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req)
		if req.ID != "" {
			islandNotifStore.mu.Lock()
			islandNotifStore.dismissedIDs[req.ID] = true
			islandNotifStore.mu.Unlock()
			if notifBridge != nil {
				notifBridge.Dismiss(req.ID, req.WinNotifID)
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
	})

	mux.HandleFunc("/api/kernel/island/v2/notifications/simulate", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			App    string `json:"app"`
			Sender string `json:"sender"`
			Title  string `json:"title"`
			Body   string `json:"body"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req)
		n := IslandV2Notification{
			ID:        fmt.Sprintf("isl_notif_%d", time.Now().UnixNano()),
			App:       firstNonEmpty(req.App, "Telegram"),
			Sender:    firstNonEmpty(req.Sender, "Алексей"),
			Title:     firstNonEmpty(req.Title, "Алексей · Telegram"),
			Body:      firstNonEmpty(req.Body, "Го в катку через 5 минут? Новый Dynamic Island в H26.12.2 огонь!"),
			Timestamp: time.Now().UnixMilli(),
			CanReply:  true,
		}
		islandNotifStore.mu.Lock()
		islandNotifStore.customNotifs = append([]IslandV2Notification{n}, islandNotifStore.customNotifs...)
		if len(islandNotifStore.customNotifs) > 8 {
			islandNotifStore.customNotifs = islandNotifStore.customNotifs[:8]
		}
		islandNotifStore.mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "notification": n})
	})

	// 6. Incoming Call Accept / Reject / Simulate
	mux.HandleFunc("/api/kernel/island/v2/call/action", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Action string `json:"action"` // accept | reject | end
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 8*1024)).Decode(&req)
		islandNotifStore.mu.Lock()
		switch req.Action {
		case "accept":
			if islandNotifStore.activeCall.Active {
				islandNotifStore.activeCall.State = "active"
				islandNotifStore.activeCall.StartedAtMs = time.Now().UnixMilli()
			}
		default:
			islandNotifStore.activeCall = IslandV2Call{}
		}
		cur := islandNotifStore.activeCall
		islandNotifStore.mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "call": cur})
	})

	mux.HandleFunc("/api/kernel/island/v2/call/simulate", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			App    string `json:"app"`
			Caller string `json:"caller"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 8*1024)).Decode(&req)
		call := IslandV2Call{
			Active:      true,
			ID:          fmt.Sprintf("call_%d", time.Now().UnixNano()),
			App:         firstNonEmpty(req.App, "Discord"),
			Caller:      firstNonEmpty(req.Caller, "Команда Luma OS"),
			Subtitle:    "Входящий голосовой звонок · " + firstNonEmpty(req.App, "Discord"),
			State:       "incoming",
			StartedAtMs: time.Now().UnixMilli(),
		}
		islandNotifStore.mu.Lock()
		islandNotifStore.activeCall = call
		islandNotifStore.mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "call": call})
	})

	// 7. System Event Toast emitter (for local UI events like volume/mute/mic/dnd + sandbox demos)
	mux.HandleFunc("/api/kernel/island/v2/events/emit", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Kind       string `json:"kind"`
			Title      string `json:"title"`
			Subtitle   string `json:"subtitle"`
			Percent    int    `json:"percent"`
			AccentHex  string `json:"accent_hex"`
			DurationMs int    `json:"duration_ms"`
		}
		req.Percent = -1
		_ = json.NewDecoder(io.LimitReader(r.Body, 16*1024)).Decode(&req)
		ev := islandEventBus.Emit(
			firstNonEmpty(req.Kind, "volume"),
			firstNonEmpty(req.Title, "Системное событие"),
			req.Subtitle,
			req.Percent,
			firstNonEmpty(req.AccentHex, "#38bdf8"),
			req.DurationMs,
		)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "event": ev})
	})

	// 8. Screenshot Without Island (hides Win32 overlay for 1 frame before capturing screen!)
	mux.HandleFunc("/api/kernel/island/v2/screenshot", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		hideIslandV2NativeOverlayTempOS(true)
		time.Sleep(65 * time.Millisecond)
		file, err := kernel.probe.CaptureScreenNative()
		hideIslandV2NativeOverlayTempOS(false)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		islandEventBus.Emit("dnd", "Скриншот без острова сохранён", file.Name, -1, "#10b981", 2800)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":   true,
			"file": file,
		})
	})

	// 9. Zero-Flicker Win32 Native Overlay Sync
	mux.HandleFunc("/api/kernel/island/v2/overlay/sync", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var st IslandV2OverlaySync
		if err := json.NewDecoder(io.LimitReader(r.Body, 256*1024)).Decode(&st); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		active := syncIslandV2NativeOverlayOS(getIslandV2Config(), st)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":              true,
			"native_active":   active,
			"pending_actions": []string{},
		})
	})
}
