package core

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
)

// ==================== LUMA OS BETA H26.12.2: DYNAMIC ISLAND 2.0 (ARUSAKY v1.7.4 REFERENCE) ====================
// Clean modular types and persisted configuration for Dynamic Island 2.0:
// - 0.5px precision geometry tuning (offset X, top margin, idle size, expansion scale, corner radius down to 0px)
// - 4 spring physics presets ("fruit", "spring", "smooth", "none") + duration & elasticity sliders
// - 2 chassis materials ("pitch_black" with static/accent/album border + "liquid_glass" with cursor sheen)
// - Dual-activity second bubble, GSMTC + lrclib.net synced lyrics, timer/stopwatch/alarm,
//   notifications + inline reply, incoming calls, downloads/network, idle control hub, system event toasts.

type IslandV2Config struct {
	Enabled              bool     `json:"enabled"`
	NativeOverlayEnabled bool     `json:"native_overlay_enabled"`
	GameAutoHide         bool     `json:"game_auto_hide"`
	ShowInFullscreen     bool     `json:"show_in_fullscreen"`
	// Precision geometry (0.5 px step)
	OffsetX       float64 `json:"offset_x"`       // -400..400 px
	TopMargin     float64 `json:"top_margin"`     // 0..120 px
	IdleWidth     float64 `json:"idle_width"`     // 96..260 px
	IdleHeight    float64 `json:"idle_height"`    // 26..48 px
	ActivityScale float64 `json:"activity_scale"` // 0.85..1.35
	CornerRadius  float64 `json:"corner_radius"`  // 0..36 px (supports 0px sharp corners!)
	// Physics & animations
	AnimPreset     string  `json:"anim_preset"`     // "fruit" | "spring" | "smooth" | "none"
	AnimDuration   float64 `json:"anim_duration"`   // 0.5..2.0 multiplier
	AnimElasticity float64 `json:"anim_elasticity"` // 0..100
	// Materials & visual appearance
	Material          string  `json:"material"`            // "pitch_black" | "liquid_glass"
	BorderMode        string  `json:"border_mode"`         // "static" | "accent" | "album"
	BorderColor       string  `json:"border_color"`        // e.g. "#38bdf8"
	BorderWidth       float64 `json:"border_width"`        // 0..3 px
	GlassBlurPx       int     `json:"glass_blur_px"`       // 10..40 px
	GlassSheenEnabled bool    `json:"glass_sheen_enabled"` // cursor-tracking highlight
	// Music appearance & lyrics
	CoverShape          string `json:"cover_shape"`           // "square" | "circle"
	ExpandedMusicStyle  string `json:"expanded_music_style"`  // "classic" | "waves" | "flow_wave"
	TrackBannerEnabled  bool   `json:"track_banner_enabled"`  // Active track banner inside player
	LyricsEnabled       bool   `json:"lyrics_enabled"`
	LyricsWordHighlight bool   `json:"lyrics_word_highlight"` // Word-by-word karaoke spotlight
	WaveSeekbarEnabled  bool   `json:"wave_seekbar_enabled"`  // Animated moving wave seekbar
	// Idle appearance
	IdleDisplay string `json:"idle_display"` // "clock" | "network" | "dot" | "autohide"
	// Gesture mappings
	ClickAction       string `json:"click_action"`        // "expand" | "open_app" | "play_pause" | "next_track" | "screenshot"
	DoubleClickAction string `json:"double_click_action"` // same options
	LongPressAction   string `json:"long_press_action"`   // same options
	// Hotkey & pinned shortcuts
	HotkeyHide string   `json:"hotkey_hide"`
	PinnedApps []string `json:"pinned_apps"`
}

type IslandV2MediaState struct {
	Available       bool                `json:"available"`
	IsPlaying       bool                `json:"is_playing"`
	Title           string              `json:"title"`
	Artist          string              `json:"artist"`
	Album           string              `json:"album,omitempty"`
	SourceApp       string              `json:"source_app"`
	PositionSec     float64             `json:"position_sec"`
	DurationSec     float64             `json:"duration_sec"`
	ThumbnailBase64 string              `json:"thumbnail_base64,omitempty"`
	DominantHex     string              `json:"dominant_hex"`
	AudioOutputs    []AudioEndpointDevice `json:"audio_outputs,omitempty"`
	ActiveOutputID  string              `json:"active_output_id,omitempty"`
	UpdatedAtMs     int64               `json:"updated_at_ms"`
}

type IslandV2LyricLine struct {
	TimeMs int    `json:"time_ms"`
	Text   string `json:"text"`
}

type IslandV2LyricsResponse struct {
	OK          bool                `json:"ok"`
	Track       string              `json:"track"`
	Artist      string              `json:"artist"`
	Synced      bool                `json:"synced"`
	Lines       []IslandV2LyricLine `json:"lines"`
	PlainLyrics string              `json:"plain_lyrics,omitempty"`
	Source      string              `json:"source"`
	Error       string              `json:"error,omitempty"`
}

type IslandV2Notification struct {
	ID         string `json:"id"`
	App        string `json:"app"`
	Sender     string `json:"sender"`
	Title      string `json:"title"`
	Body       string `json:"body"`
	Avatar     string `json:"avatar,omitempty"`
	Timestamp  int64  `json:"timestamp"`
	CanReply   bool   `json:"can_reply"`
	WinNotifID uint32 `json:"win_notif_id,omitempty"`
}

type IslandV2Call struct {
	Active      bool   `json:"active"`
	ID          string `json:"id,omitempty"`
	App         string `json:"app,omitempty"`
	Caller      string `json:"caller,omitempty"`
	Subtitle    string `json:"subtitle,omitempty"`
	Avatar      string `json:"avatar,omitempty"`
	State       string `json:"state,omitempty"` // "incoming" | "active"
	StartedAtMs int64  `json:"started_at_ms,omitempty"`
}

type IslandV2Download struct {
	ID         string  `json:"id"`
	Label      string  `json:"label"`
	Source     string  `json:"source"`
	Percent    int     `json:"percent"`
	SpeedKBps  float64 `json:"speed_kbps"`
	DoneBytes  int64   `json:"done_bytes"`
	TotalBytes int64   `json:"total_bytes"`
}

type IslandV2SystemEvent struct {
	ID          int64  `json:"id"`
	Kind        string `json:"kind"` // charge_on|charge_off|battery_low|bt_connect|bt_disconnect|usb_in|usb_out|wifi|volume|mute|mic|dnd
	Title       string `json:"title"`
	Subtitle    string `json:"subtitle,omitempty"`
	Percent     int    `json:"percent"` // -1 when not applicable
	AccentHex   string `json:"accent_hex,omitempty"`
	CreatedAtMs int64  `json:"created_at_ms"`
	DurationMs  int    `json:"duration_ms"`
}

type IslandV2OverlaySync struct {
	Visible             bool     `json:"visible"`
	Expanded            bool     `json:"expanded"`
	CapsuleX            float64  `json:"capsule_x"` // relative to overlay canvas center
	CapsuleY            float64  `json:"capsule_y"`
	CapsuleW            float64  `json:"capsule_w"`
	CapsuleH            float64  `json:"capsule_h"`
	CapsuleRadius       float64  `json:"capsule_radius"`
	BubbleActive        bool     `json:"bubble_active"`
	BubbleX             float64  `json:"bubble_x"`
	BubbleY             float64  `json:"bubble_y"`
	BubbleSize          float64  `json:"bubble_size"`
	PrimaryKind         string   `json:"primary_kind"`
	SecondaryKind       string   `json:"secondary_kind"`
	Title               string   `json:"title"`
	Subtitle            string   `json:"subtitle"`
	SourceApp           string   `json:"source_app,omitempty"`
	DominantHex         string   `json:"dominant_hex"`
	Material            string   `json:"material"`
	MusicStyle          string   `json:"music_style,omitempty"`
	TrackBannerEnabled  bool     `json:"track_banner_enabled"`
	LyricsEnabled       bool     `json:"lyrics_enabled"`
	LyricsWordHighlight bool     `json:"lyrics_word_highlight"`
	WaveSeekbarEnabled  bool     `json:"wave_seekbar_enabled"`
	IsPlaying           bool     `json:"is_playing"`
	PositionSec         float64  `json:"position_sec"`
	DurationSec         float64  `json:"duration_sec"`
	TimerText           string   `json:"timer_text"`
	UrgentRed           bool     `json:"urgent_red"`
	ProgressPct         int      `json:"progress_pct"`
	NetDownMbps         float64  `json:"net_down_mbps"`
	NetUpMbps           float64  `json:"net_up_mbps"`
	BatteryPercent      int      `json:"battery_percent"`
	LyricLine           string   `json:"lyric_line,omitempty"`
	NextLyricLine       string   `json:"next_lyric_line,omitempty"`
	LyricWords          []string `json:"lyric_words,omitempty"`
	ActiveWordIdx       int      `json:"active_word_idx"`
	ActiveWordProgress  float64  `json:"active_word_progress"`
	TrackKey            string   `json:"track_key,omitempty"`
	ThumbnailBase64     string   `json:"thumbnail_base64,omitempty"`
}

var (
	islandV2CfgMu sync.RWMutex
	islandV2Cfg   = defaultIslandV2Config()
	islandV2Loaded bool
)

func defaultIslandV2Config() IslandV2Config {
	return IslandV2Config{
		Enabled:              true,
		NativeOverlayEnabled: true,
		GameAutoHide:         true,
		ShowInFullscreen:     false,
		OffsetX:              0,
		TopMargin:            10,
		IdleWidth:            148,
		IdleHeight:           34,
		ActivityScale:        1.0,
		CornerRadius:         22,
		AnimPreset:           "fruit",
		AnimDuration:         1.0,
		AnimElasticity:       68,
		Material:             "pitch_black",
		BorderMode:           "album",
		BorderColor:          "#38bdf8",
		BorderWidth:          1.0,
		GlassBlurPx:          24,
		GlassSheenEnabled:    true,
		CoverShape:           "square",
		ExpandedMusicStyle:   "flow_wave",
		TrackBannerEnabled:   true,
		LyricsEnabled:        true,
		LyricsWordHighlight:  true,
		WaveSeekbarEnabled:   true,
		IdleDisplay:          "clock",
		ClickAction:          "expand",
		DoubleClickAction:    "play_pause",
		LongPressAction:      "open_app",
		HotkeyHide:           "Ctrl+Shift+I",
		PinnedApps:           []string{"explorer", "app_store", "broadcast_studio", "code_studio", "terminal", "settings"},
	}
}

func islandV2ConfigPath() string {
	dir, err := os.UserConfigDir()
	if err != nil || dir == "" {
		dir = os.TempDir()
	}
	base := filepath.Join(dir, "LumaOS")
	_ = os.MkdirAll(base, 0o755)
	return filepath.Join(base, "dynamic_island_v2.json")
}

func getIslandV2Config() IslandV2Config {
	islandV2CfgMu.Lock()
	defer islandV2CfgMu.Unlock()
	if !islandV2Loaded {
		islandV2Loaded = true
		if raw, err := os.ReadFile(islandV2ConfigPath()); err == nil {
			cfg := defaultIslandV2Config()
			if json.Unmarshal(raw, &cfg) == nil {
				islandV2Cfg = sanitizeIslandV2Config(cfg)
			}
		}
	}
	return islandV2Cfg
}

func saveIslandV2Config(in IslandV2Config) IslandV2Config {
	cfg := sanitizeIslandV2Config(in)
	islandV2CfgMu.Lock()
	islandV2Cfg = cfg
	islandV2Loaded = true
	islandV2CfgMu.Unlock()
	if raw, err := json.MarshalIndent(cfg, "", "  "); err == nil {
		_ = os.WriteFile(islandV2ConfigPath(), raw, 0o644)
	}
	return cfg
}

func clampF64(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func sanitizeIslandV2Config(c IslandV2Config) IslandV2Config {
	def := defaultIslandV2Config()
	c.OffsetX = clampF64(c.OffsetX, -600, 600)
	c.TopMargin = clampF64(c.TopMargin, 0, 140)
	if c.IdleWidth <= 0 {
		c.IdleWidth = def.IdleWidth
	}
	c.IdleWidth = clampF64(c.IdleWidth, 84, 300)
	if c.IdleHeight <= 0 {
		c.IdleHeight = def.IdleHeight
	}
	c.IdleHeight = clampF64(c.IdleHeight, 24, 56)
	if c.ActivityScale <= 0 {
		c.ActivityScale = def.ActivityScale
	}
	c.ActivityScale = clampF64(c.ActivityScale, 0.8, 1.4)
	c.CornerRadius = clampF64(c.CornerRadius, 0, 40)
	if c.AnimPreset != "fruit" && c.AnimPreset != "spring" && c.AnimPreset != "smooth" && c.AnimPreset != "none" {
		c.AnimPreset = def.AnimPreset
	}
	if c.AnimDuration <= 0 {
		c.AnimDuration = def.AnimDuration
	}
	c.AnimDuration = clampF64(c.AnimDuration, 0.4, 2.2)
	c.AnimElasticity = clampF64(c.AnimElasticity, 0, 100)
	if c.Material != "pitch_black" && c.Material != "liquid_glass" {
		c.Material = def.Material
	}
	if c.BorderMode != "static" && c.BorderMode != "accent" && c.BorderMode != "album" {
		c.BorderMode = def.BorderMode
	}
	if c.BorderColor == "" {
		c.BorderColor = def.BorderColor
	}
	c.BorderWidth = clampF64(c.BorderWidth, 0, 3)
	if c.GlassBlurPx < 6 || c.GlassBlurPx > 48 {
		c.GlassBlurPx = def.GlassBlurPx
	}
	if c.CoverShape != "square" && c.CoverShape != "circle" {
		c.CoverShape = def.CoverShape
	}
	if c.ExpandedMusicStyle != "classic" && c.ExpandedMusicStyle != "waves" && c.ExpandedMusicStyle != "flow_wave" {
		c.ExpandedMusicStyle = def.ExpandedMusicStyle
	}
	if c.IdleDisplay != "clock" && c.IdleDisplay != "network" && c.IdleDisplay != "dot" && c.IdleDisplay != "autohide" {
		c.IdleDisplay = def.IdleDisplay
	}
	if c.ClickAction == "" {
		c.ClickAction = def.ClickAction
	}
	if c.DoubleClickAction == "" {
		c.DoubleClickAction = def.DoubleClickAction
	}
	if c.LongPressAction == "" {
		c.LongPressAction = def.LongPressAction
	}
	if c.HotkeyHide == "" {
		c.HotkeyHide = def.HotkeyHide
	}
	if len(c.PinnedApps) == 0 {
		c.PinnedApps = def.PinnedApps
	}
	return c
}
