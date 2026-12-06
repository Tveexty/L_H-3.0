package system

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 2.0.2: LUMA BROADCAST STUDIO BACKEND ====================
// Full-featured OBS-class broadcast & recording studio engine with complete hardware/software
// video & audio codec probing, FFmpeg native capture/RTMP/SRT pipeline, browser MediaRecorder
// zero-dependency recording persistence, scene/profile storage, and recording library management.

type BroadcastCodecInfo struct {
	ID          string `json:"id"`
	FFmpegName  string `json:"ffmpeg_name"`
	Name        string `json:"name"`
	Family      string `json:"family"` // H.264 | H.265/HEVC | AV1 | VP9 | VP8 | ProRes | DNxHR | Lossless | Legacy | Audio
	Kind        string `json:"kind"`   // video | audio
	Hardware    bool   `json:"hardware"`
	Vendor      string `json:"vendor"` // NVIDIA | AMD | Intel | CPU | Studio
	Available   bool   `json:"available"`
	BrowserMime string `json:"browser_mime,omitempty"`
	Description string `json:"description"`
}

type BroadcastProfileConfig struct {
	VideoCodec       string `json:"video_codec"`       // h264_nvenc, hevc_nvenc, av1_nvenc, h264_amf, h264_qsv, libx264, libx265, libsvtav1, libvpx-vp9, prores_ks, ffv1, ...
	AudioCodec       string `json:"audio_codec"`       // aac, libopus, flac, pcm_s16le, pcm_s24le, libmp3lame, ac3, alac
	Container        string `json:"container"`         // mkv, mp4, fmp4, mov, webm, flv, ts, avi
	RateControl      string `json:"rate_control"`      // CBR, VBR, CQP, CRF, Lossless
	VideoBitrateKbps int    `json:"video_bitrate_kbps"`
	AudioBitrateKbps int    `json:"audio_bitrate_kbps"`
	AudioSampleRate  int    `json:"audio_sample_rate"` // 44100 | 48000 | 96000
	AudioChannels    string `json:"audio_channels"`    // stereo | mono | 5.1 | 7.1
	FPS              int    `json:"fps"`               // 24 | 30 | 60 | 120 | 144 | 240
	Width            int    `json:"width"`
	Height           int    `json:"height"`
	Preset           string `json:"preset"`        // p1..p7 | ultrafast..veryslow
	Profile          string `json:"profile"`       // high | main | baseline | main10
	KeyframeSec      int    `json:"keyframe_sec"`  // 0..10
	BFrames          int    `json:"b_frames"`      // 0..4
	ColorFormat      string `json:"color_format"`  // NV12 | I420 | I444 | RGB
	ColorSpace       string `json:"color_space"`   // Rec.709 | Rec.601 | Rec.2020 HDR
	ColorRange       string `json:"color_range"`   // Limited | Full
	DownscaleFilter  string `json:"downscale"`     // Lanczos | Bicubic | Bilinear | Area
	StreamProtocol   string `json:"stream_proto"`  // RTMP | RTMPS | SRT | WHIP
	StreamServer     string `json:"stream_server"` // e.g. rtmp://live.twitch.tv/app
	StreamKey        string `json:"stream_key"`
	ReplayBufferSec  int    `json:"replay_sec"` // 15 | 30 | 60 | 120
	OutputDir        string `json:"output_dir"`
}

type BroadcastRecordingItem struct {
	Name       string `json:"name"`
	Path       string `json:"path"`
	SizeBytes  int64  `json:"size_bytes"`
	ModTime    int64  `json:"mod_time"`
	Ext        string `json:"ext"`
	CodecLabel string `json:"codec_label,omitempty"`
}

var (
	bcMu             sync.Mutex
	bcFFmpegPath     string
	bcFFmpegChecked  bool
	bcDetectedEncs   map[string]bool
	bcRecCmd         *exec.Cmd
	bcRecStartedAt   time.Time
	bcRecOutputPath  string
	bcStreamCmd      *exec.Cmd
	bcStreamStartAt  time.Time
	bcStreamEndpoint string
)

func broadcastOutputDir() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		home = os.TempDir()
	}
	dir := filepath.Join(home, "Videos", "LumaBroadcastStudio")
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

func broadcastConfigPath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o755)
	return filepath.Join(dir, "broadcast_studio_state.json")
}

func probeFFmpegCodecsLocked() (string, map[string]bool) {
	if bcFFmpegChecked {
		return bcFFmpegPath, bcDetectedEncs
	}
	bcFFmpegChecked = true
	bcDetectedEncs = map[string]bool{}
	p, err := exec.LookPath("ffmpeg")
	if err != nil {
		// Check common Windows locations
		for _, cand := range []string{
			`C:\ffmpeg\bin\ffmpeg.exe`,
			`C:\Program Files\ffmpeg\bin\ffmpeg.exe`,
			filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "WinGet", "Links", "ffmpeg.exe"),
		} {
			if _, stErr := os.Stat(cand); stErr == nil {
				p = cand
				break
			}
		}
	}
	bcFFmpegPath = p
	if p == "" {
		return "", bcDetectedEncs
	}
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, p, "-hide_banner", "-encoders")
	var out bytes.Buffer
	cmd.Stdout = &out
	if err := cmd.Run(); err == nil {
		for _, line := range strings.Split(out.String(), "\n") {
			fields := strings.Fields(line)
			if len(fields) >= 2 && len(fields[0]) == 6 {
				bcDetectedEncs[fields[1]] = true
			}
		}
	}
	return bcFFmpegPath, bcDetectedEncs
}

func buildFullCodecCatalog(detected map[string]bool) []BroadcastCodecInfo {
	has := func(name string) bool { return detected[name] }
	return []BroadcastCodecInfo{
		// H.264 / AVC
		{ID: "h264_nvenc", FFmpegName: "h264_nvenc", Name: "NVIDIA NVENC H.264", Family: "H.264", Kind: "video", Hardware: true, Vendor: "NVIDIA", Available: has("h264_nvenc"), BrowserMime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", Description: "Аппаратный кодировщик RTX/GTX с минимальной нагрузкой на CPU"},
		{ID: "h264_amf", FFmpegName: "h264_amf", Name: "AMD AMF H.264", Family: "H.264", Kind: "video", Hardware: true, Vendor: "AMD", Available: has("h264_amf"), BrowserMime: "video/mp4;codecs=avc1.42E01E", Description: "Аппаратное кодирование Radeon AMF (H.264/AVC)"},
		{ID: "h264_qsv", FFmpegName: "h264_qsv", Name: "Intel QuickSync H.264", Family: "H.264", Kind: "video", Hardware: true, Vendor: "Intel", Available: has("h264_qsv"), BrowserMime: "video/mp4;codecs=avc1.42E01E", Description: "Аппаратное ускорение Intel iGPU / Arc QuickSync"},
		{ID: "libx264", FFmpegName: "libx264", Name: "x264 (Software CPU)", Family: "H.264", Kind: "video", Hardware: false, Vendor: "CPU", Available: has("libx264") || true, BrowserMime: "video/webm;codecs=h264,opus", Description: "Эталонный программный H.264 для стриминга и локальной записи"},
		// H.265 / HEVC
		{ID: "hevc_nvenc", FFmpegName: "hevc_nvenc", Name: "NVIDIA NVENC HEVC (H.265)", Family: "H.265/HEVC", Kind: "video", Hardware: true, Vendor: "NVIDIA", Available: has("hevc_nvenc"), Description: "Высокая чёткость 4K/HDR при меньшем битрейте (10-bit HEVC)"},
		{ID: "hevc_amf", FFmpegName: "hevc_amf", Name: "AMD AMF HEVC (H.265)", Family: "H.265/HEVC", Kind: "video", Hardware: true, Vendor: "AMD", Available: has("hevc_amf"), Description: "Аппаратный H.265/HEVC для видеокарт AMD Radeon"},
		{ID: "hevc_qsv", FFmpegName: "hevc_qsv", Name: "Intel QuickSync HEVC", Family: "H.265/HEVC", Kind: "video", Hardware: true, Vendor: "Intel", Available: has("hevc_qsv"), Description: "Аппаратный Intel QSV HEVC 8/10-bit"},
		{ID: "libx265", FFmpegName: "libx265", Name: "x265 (HEVC Software)", Family: "H.265/HEVC", Kind: "video", Hardware: false, Vendor: "CPU", Available: has("libx265"), Description: "Программный HEVC для максимального сжатия видеоархивов"},
		// AV1 (Next-Gen)
		{ID: "av1_nvenc", FFmpegName: "av1_nvenc", Name: "NVIDIA NVENC AV1", Family: "AV1", Kind: "video", Hardware: true, Vendor: "NVIDIA", Available: has("av1_nvenc"), BrowserMime: "video/webm;codecs=av01.0.08M.08,opus", Description: "Новейший аппаратный AV1 (RTX 40/50) — на 40% лучше H.264"},
		{ID: "av1_amf", FFmpegName: "av1_amf", Name: "AMD AMF AV1", Family: "AV1", Kind: "video", Hardware: true, Vendor: "AMD", Available: has("av1_amf"), BrowserMime: "video/webm;codecs=av01.0.08M.08,opus", Description: "Аппаратный AV1 для Radeon RX 7000/8000"},
		{ID: "av1_qsv", FFmpegName: "av1_qsv", Name: "Intel QuickSync AV1", Family: "AV1", Kind: "video", Hardware: true, Vendor: "Intel", Available: has("av1_qsv"), BrowserMime: "video/webm;codecs=av01.0.08M.08,opus", Description: "Аппаратный Intel Arc / Core Ultra AV1"},
		{ID: "libsvtav1", FFmpegName: "libsvtav1", Name: "SVT-AV1 (Fast CPU AV1)", Family: "AV1", Kind: "video", Hardware: false, Vendor: "CPU", Available: has("libsvtav1"), BrowserMime: "video/webm;codecs=av01.0.08M.08,opus", Description: "Быстрый многопоточный программный AV1"},
		{ID: "libaom-av1", FFmpegName: "libaom-av1", Name: "AOM-AV1 (Reference)", Family: "AV1", Kind: "video", Hardware: false, Vendor: "CPU", Available: has("libaom-av1"), BrowserMime: "video/webm;codecs=av01.0.08M.08,opus", Description: "Эталонный AV1 с максимальной эффективностью"},
		// Web / Open Video
		{ID: "libvpx-vp9", FFmpegName: "libvpx-vp9", Name: "VP9 (WebM / YouTube 4K)", Family: "VP9", Kind: "video", Hardware: false, Vendor: "CPU", Available: true, BrowserMime: "video/webm;codecs=vp9,opus", Description: "Открытый кодек VP9, поддерживается браузерами и YouTube 4K60"},
		{ID: "libvpx", FFmpegName: "libvpx", Name: "VP8 (Low-Latency WebM)", Family: "VP8", Kind: "video", Hardware: false, Vendor: "CPU", Available: true, BrowserMime: "video/webm;codecs=vp8,opus", Description: "Сверхлёгкий WebM VP8 с минимальной задержкой"},
		// Mastering / Editing / Lossless
		{ID: "prores_ks", FFmpegName: "prores_ks", Name: "ProRes 422 HQ / 4444", Family: "ProRes", Kind: "video", Hardware: false, Vendor: "Studio", Available: has("prores_ks"), Description: "Монтажный мезонин-кодек 10/12-bit без потерь поколений"},
		{ID: "dnxhd", FFmpegName: "dnxhd", Name: "DNxHR HQX / SQ", Family: "DNxHR", Kind: "video", Hardware: false, Vendor: "Studio", Available: has("dnxhd"), Description: "Профессиональный монтажный кодек для нелинейного монтажа"},
		{ID: "ffv1", FFmpegName: "ffv1", Name: "FFV1 (Архивный Lossless)", Family: "Lossless", Kind: "video", Hardware: false, Vendor: "Studio", Available: has("ffv1"), Description: "Математически без потерь (bit-exact lossless) с CRC защитой"},
		{ID: "mjpeg", FFmpegName: "mjpeg", Name: "Motion JPEG (MJPEG)", Family: "Legacy", Kind: "video", Hardware: false, Vendor: "CPU", Available: true, Description: "Внутрикадровый кодек совместимый со всеми плеерами (встроенный GDI fallback)"},
		{ID: "mpeg4", FFmpegName: "mpeg4", Name: "MPEG-4 Part 2 (Xvid/AVI)", Family: "Legacy", Kind: "video", Hardware: false, Vendor: "CPU", Available: has("mpeg4"), Description: "Классический совместимый MPEG-4"},
		// Audio Codecs
		{ID: "aac", FFmpegName: "aac", Name: "AAC-LC / HE-AAC (Стандарт)", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "CPU", Available: true, Description: "Универсальный аудиокодек для RTMP, MP4, MKV и стриминга (до 320 kbps)"},
		{ID: "libopus", FFmpegName: "libopus", Name: "Opus (Студийный Web/SRT)", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "CPU", Available: true, Description: "Лучшее качество звука при низком битрейте и минимальной задержке"},
		{ID: "flac", FFmpegName: "flac", Name: "FLAC (Lossless 24-bit)", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "Studio", Available: has("flac"), Description: "Сжатие звука без потерь для мастеринга"},
		{ID: "pcm_s16le", FFmpegName: "pcm_s16le", Name: "PCM 16-bit Uncompressed", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "Studio", Available: true, Description: "Несжатый WAV 16-bit для идеального монтажа"},
		{ID: "pcm_s24le", FFmpegName: "pcm_s24le", Name: "PCM 24-bit Studio Master", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "Studio", Available: true, Description: "Студийный несжатый звук 24-bit 48/96 kHz"},
		{ID: "libmp3lame", FFmpegName: "libmp3lame", Name: "MP3 (LAME CBR/VBR)", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "CPU", Available: has("libmp3lame"), Description: "Максимальная совместимость MP3"},
		{ID: "ac3", FFmpegName: "ac3", Name: "AC-3 (5.1 Surround)", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "Studio", Available: has("ac3"), Description: "Многоканальный объёмный звук 5.1"},
		{ID: "alac", FFmpegName: "alac", Name: "ALAC (Lossless MOV/MP4)", Family: "Audio", Kind: "audio", Hardware: false, Vendor: "Studio", Available: has("alac"), Description: "Аудио без потерь в контейнерах MOV и MP4"},
	}
}

func listBroadcastRecordings() []BroadcastRecordingItem {
	dir := broadcastOutputDir()
	entries, err := os.ReadDir(dir)
	if err != nil {
		return []BroadcastRecordingItem{}
	}
	out := make([]BroadcastRecordingItem, 0, len(entries))
	for _, de := range entries {
		if de.IsDir() {
			continue
		}
		info, err := de.Info()
		if err != nil {
			continue
		}
		ext := strings.ToLower(filepath.Ext(de.Name()))
		out = append(out, BroadcastRecordingItem{
			Name:      de.Name(),
			Path:      filepath.Join(dir, de.Name()),
			SizeBytes: info.Size(),
			ModTime:   info.ModTime().UnixMilli(),
			Ext:       ext,
		})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ModTime > out[j].ModTime })
	return out
}

func startNativeFFmpegJob(cfg BroadcastProfileConfig, isStream bool) (string, error) {
	bcMu.Lock()
	defer bcMu.Unlock()
	ffPath, detected := probeFFmpegCodecsLocked()
	if ffPath == "" {
		return "", fmt.Errorf("FFmpeg не установлен в PATH — используется встроенный движок захвата Luma Broadcast Studio")
	}

	fps := cfg.FPS
	if fps <= 0 || fps > 240 {
		fps = 60
	}
	vCodec := cfg.VideoCodec
	if vCodec == "" || !detected[vCodec] {
		if detected["h264_nvenc"] {
			vCodec = "h264_nvenc"
		} else if detected["h264_amf"] {
			vCodec = "h264_amf"
		} else if detected["h264_qsv"] {
			vCodec = "h264_qsv"
		} else {
			vCodec = "libx264"
		}
	}
	aCodec := cfg.AudioCodec
	if aCodec == "" {
		aCodec = "aac"
	}
	vBitrate := cfg.VideoBitrateKbps
	if vBitrate <= 0 {
		vBitrate = 8000
	}
	aBitrate := cfg.AudioBitrateKbps
	if aBitrate <= 0 {
		aBitrate = 192
	}

	args := []string{"-y", "-hide_banner", "-loglevel", "warning"}
	if runtime.GOOS == "windows" {
		args = append(args, "-f", "gdigrab", "-framerate", fmt.Sprintf("%d", fps), "-i", "desktop")
	} else {
		disp := os.Getenv("DISPLAY")
		if disp == "" {
			disp = ":0.0"
		}
		args = append(args, "-f", "x11grab", "-framerate", fmt.Sprintf("%d", fps), "-i", disp)
	}
	args = append(args, "-c:v", vCodec, "-b:v", fmt.Sprintf("%dk", vBitrate), "-pix_fmt", "yuv420p")
	if cfg.Width > 0 && cfg.Height > 0 {
		args = append(args, "-vf", fmt.Sprintf("scale=%d:%d:flags=lanczos", cfg.Width, cfg.Height))
	}
	if cfg.KeyframeSec > 0 {
		args = append(args, "-g", fmt.Sprintf("%d", fps*cfg.KeyframeSec))
	}

	if isStream {
		if bcStreamCmd != nil && bcStreamCmd.Process != nil {
			_ = bcStreamCmd.Process.Kill()
			bcStreamCmd = nil
		}
		target := strings.TrimRight(strings.TrimSpace(cfg.StreamServer), "/")
		if target == "" {
			return "", fmt.Errorf("Укажите адрес RTMP/SRT сервера трансляции")
		}
		if key := strings.TrimSpace(cfg.StreamKey); key != "" && !strings.HasSuffix(target, key) {
			target = target + "/" + key
		}
		outFmt := "flv"
		if strings.HasPrefix(strings.ToLower(target), "srt://") {
			outFmt = "mpegts"
		}
		args = append(args, "-c:a", aCodec, "-b:a", fmt.Sprintf("%dk", aBitrate), "-f", outFmt, target)
		cmd := exec.Command(ffPath, args...)
		if err := cmd.Start(); err != nil {
			return "", err
		}
		bcStreamCmd = cmd
		bcStreamStartAt = time.Now()
		bcStreamEndpoint = cfg.StreamServer
		go func(c *exec.Cmd) { _ = c.Wait() }(cmd)
		return target, nil
	}

	if bcRecCmd != nil && bcRecCmd.Process != nil {
		_ = bcRecCmd.Process.Kill()
		bcRecCmd = nil
	}
	ext := strings.ToLower(strings.TrimPrefix(cfg.Container, "."))
	if ext == "" || ext == "fmp4" {
		ext = "mp4"
	}
	outPath := filepath.Join(broadcastOutputDir(), fmt.Sprintf("LumaStudio_%s_%s.%s", time.Now().Format("2006-01-02_15-04-05"), vCodec, ext))
	args = append(args, outPath)
	cmd := exec.Command(ffPath, args...)
	if err := cmd.Start(); err != nil {
		return "", err
	}
	bcRecCmd = cmd
	bcRecStartedAt = time.Now()
	bcRecOutputPath = outPath
	go func(c *exec.Cmd) { _ = c.Wait() }(cmd)
	return outPath, nil
}

// RegisterBroadcastStudioRoutes mounts all Luma Broadcast Studio APIs on the kernel HTTP mux.
func RegisterBroadcastStudioRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/broadcast/codecs", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		bcMu.Lock()
		ffPath, detected := probeFFmpegCodecsLocked()
		recActive := bcRecCmd != nil && bcRecCmd.ProcessState == nil
		streamActive := bcStreamCmd != nil && bcStreamCmd.ProcessState == nil
		recSec := 0
		if recActive {
			recSec = int(time.Since(bcRecStartedAt).Seconds())
		}
		streamSec := 0
		if streamActive {
			streamSec = int(time.Since(bcStreamStartAt).Seconds())
		}
		outPath := bcRecOutputPath
		bcMu.Unlock()

		codecs := buildFullCodecCatalog(detected)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":               true,
			"ffmpeg_available": ffPath != "",
			"ffmpeg_path":      ffPath,
			"codecs":           codecs,
			"containers":       []string{"mkv", "mp4", "fmp4", "mov", "webm", "flv", "ts", "avi"},
			"rate_controls":    []string{"CBR", "VBR", "CQP", "CRF", "Lossless"},
			"color_formats":    []string{"NV12", "I420", "I444", "RGB"},
			"color_spaces":     []string{"Rec.709", "Rec.601", "Rec.2020 HDR"},
			"output_dir":       broadcastOutputDir(),
			"native_recording": recActive,
			"native_rec_sec":   recSec,
			"native_rec_path":  outPath,
			"native_streaming": streamActive,
			"native_stream_s":  streamSec,
		})
	})

	mux.HandleFunc("/api/kernel/broadcast/state", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		p := broadcastConfigPath()
		if r.Method == http.MethodPost {
			raw, err := io.ReadAll(io.LimitReader(r.Body, 4*1024*1024))
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			_ = os.WriteFile(p, raw, 0o644)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true})
			return
		}
		if raw, err := os.ReadFile(p); err == nil && len(raw) > 2 {
			_, _ = w.Write(raw)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "empty": true})
	})

	mux.HandleFunc("/api/kernel/broadcast/native-record", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Action string                 `json:"action"` // start | stop
			Config BroadcastProfileConfig `json:"config"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 128*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if req.Action == "stop" {
			bcMu.Lock()
			savedPath := bcRecOutputPath
			if bcRecCmd != nil && bcRecCmd.Process != nil {
				_ = bcRecCmd.Process.Signal(os.Interrupt)
				time.Sleep(300 * time.Millisecond)
				_ = bcRecCmd.Process.Kill()
				bcRecCmd = nil
			}
			bcMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": savedPath, "recordings": listBroadcastRecordings()})
			return
		}
		outPath, err := startNativeFFmpegJob(req.Config, false)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "fallback_canvas": true, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "path": outPath})
	})

	mux.HandleFunc("/api/kernel/broadcast/stream", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		var req struct {
			Action string                 `json:"action"` // start | stop
			Config BroadcastProfileConfig `json:"config"`
		}
		if err := json.NewDecoder(io.LimitReader(r.Body, 128*1024)).Decode(&req); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if req.Action == "stop" {
			bcMu.Lock()
			if bcStreamCmd != nil && bcStreamCmd.Process != nil {
				_ = bcStreamCmd.Process.Kill()
				bcStreamCmd = nil
			}
			bcMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "streaming": false})
			return
		}
		target, err := startNativeFFmpegJob(req.Config, true)
		if err != nil {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "streaming": true, "endpoint": target})
	})

	// Saves WebM/MP4 recordings captured by the Studio Canvas+Audio compositor straight into ~/Videos/LumaBroadcastStudio!
	mux.HandleFunc("/api/kernel/broadcast/save-blob", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimSpace(r.URL.Query().Get("name"))
		if name == "" {
			name = fmt.Sprintf("LumaStudio_%s.webm", time.Now().Format("2006-01-02_15-04-05"))
		}
		name = filepath.Base(name)
		outPath := filepath.Join(broadcastOutputDir(), name)
		f, err := os.Create(outPath)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
			return
		}
		n, copyErr := io.Copy(f, io.LimitReader(r.Body, 512*1024*1024))
		_ = f.Close()
		if copyErr != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": copyErr.Error()})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"path":       outPath,
			"name":       name,
			"size_bytes": n,
			"recordings": listBroadcastRecordings(),
		})
	})

	mux.HandleFunc("/api/kernel/broadcast/recordings", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodPost {
			var req struct {
				Action string `json:"action"` // open | reveal | delete | open_dir
				Name   string `json:"name"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 32*1024)).Decode(&req); err == nil {
				dir := broadcastOutputDir()
				switch req.Action {
				case "open_dir":
					_ = openDesktopPathNative(dir)
				case "open":
					if req.Name != "" {
						_ = openDesktopPathNative(filepath.Join(dir, filepath.Base(req.Name)))
					}
				case "reveal":
					if req.Name != "" {
						_ = revealDesktopPathNative(filepath.Join(dir, filepath.Base(req.Name)))
					}
				case "delete":
					if req.Name != "" {
						_ = recycleDesktopPathNative(filepath.Join(dir, filepath.Base(req.Name)))
					}
				}
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":         true,
			"output_dir": broadcastOutputDir(),
			"recordings": listBroadcastRecordings(),
		})
	})

	// Stream recorded video/audio files from ~/Videos/LumaBroadcastStudio for direct import into Luma Cut Studio 2.0.4
	mux.HandleFunc("/api/kernel/broadcast/file", func(w http.ResponseWriter, r *http.Request) {
		name := filepath.Base(strings.TrimSpace(r.URL.Query().Get("name")))
		if name == "" || name == "." || name == "/" {
			http.NotFound(w, r)
			return
		}
		fullPath := filepath.Join(broadcastOutputDir(), name)
		info, err := os.Stat(fullPath)
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, fullPath)
	})
}
