package system

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type cutRenderPlan struct {
	FPS      int      `json:"fps"`
	Graph    string   `json:"graph"`
	Inputs   []string `json:"inputs"`
	Codec    string   `json:"codec"`
	Duration float64  `json:"duration"`
	Bitrate  int      `json:"bitrate"`
}

type cutRenderJob struct {
	mu       sync.Mutex
	id       string
	dir      string
	outFile  string
	state    string // idle | running | done | error | cancelled
	progress float64
	message  string
	errMsg   string
	cancel   context.CancelFunc
	logs     []string
	touched  time.Time
}

var (
	cutJobsMu      sync.Mutex
	cutJobs        = map[string]*cutRenderJob{}
	safeCutAssetRe = regexp.MustCompile(`^[0-9]+([.](bin|png|cube)|_[0-9]{6,9}[.]png)$`)
	safeCutRunRe   = regexp.MustCompile(`^[a-f0-9]{16,32}$`)
)

func (j *cutRenderJob) pushLog(line string) {
	if line == "" || strings.HasPrefix(line, "out_time") || strings.HasPrefix(line, "progress=") ||
		strings.HasPrefix(line, "frame=") || strings.HasPrefix(line, "bitrate=") ||
		strings.HasPrefix(line, "total_size=") || strings.HasPrefix(line, "fps=") ||
		strings.HasPrefix(line, "speed=") {
		return
	}
	if len(line) > 220 {
		line = line[:220]
	}
	j.mu.Lock()
	defer j.mu.Unlock()
	if len(j.logs) >= 15 {
		j.logs = j.logs[1:]
	}
	j.logs = append(j.logs, line)
}

func (j *cutRenderJob) tailLog() string {
	j.mu.Lock()
	defer j.mu.Unlock()
	return strings.Join(j.logs, " | ")
}

func pickDesktopVideoCodec(requested string, detected map[string]bool) string {
	switch requested {
	case "h264_nvenc", "hevc_nvenc", "h264_qsv", "h264_amf", "libx264", "libx265", "mpeg4":
		if detected[requested] {
			return requested
		}
	case "h264_mediacodec", "h264", "":
		for _, c := range []string{"h264_nvenc", "h264_qsv", "h264_amf", "libx264", "mpeg4"} {
			if detected[c] {
				return c
			}
		}
	case "hevc_mediacodec", "hevc":
		for _, c := range []string{"hevc_nvenc", "hevc_qsv", "hevc_amf", "libx265", "libx264", "mpeg4"} {
			if detected[c] {
				return c
			}
		}
	}
	if detected["libx264"] {
		return "libx264"
	}
	return "mpeg4"
}

func cutProbeAudio(ffprobeBin, dir, file string) bool {
	if ffprobeBin == "" {
		return true
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, ffprobeBin,
		"-v", "error", "-select_streams", "a",
		"-show_entries", "stream=index", "-of", "csv=p=0", file)
	cmd.Dir = dir
	out, err := cmd.Output()
	if err != nil {
		return false
	}
	return strings.TrimSpace(string(out)) != ""
}

func cleanupCutJob(id string) {
	cutJobsMu.Lock()
	j, ok := cutJobs[id]
	if ok {
		delete(cutJobs, id)
	}
	cutJobsMu.Unlock()
	if ok {
		j.mu.Lock()
		cancel := j.cancel
		dir := j.dir
		j.mu.Unlock()
		if cancel != nil {
			cancel()
		}
		if dir != "" {
			_ = os.RemoveAll(dir)
		}
	}
}

func cutJSON(w http.ResponseWriter, code int, val any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(val)
}

// RegisterCutRenderRoutes mounts /api/kernel/cut/render/{open,asset,start,status,cancel,download}.
// Shares the exact render-plan.js FFmpeg filtergraph contract with Android RenderService.
func RegisterCutRenderRoutes(mux *http.ServeMux) func() {
	ffprobeBin, _ := exec.LookPath("ffprobe")

	mux.HandleFunc("/api/kernel/cut/render/", func(w http.ResponseWriter, r *http.Request) {
		action := strings.TrimPrefix(r.URL.Path, "/api/kernel/cut/render/")
		switch action {
		case "open":
			if r.Method != "POST" {
				cutJSON(w, 405, map[string]any{"ok": false, "error": "Method not allowed"})
				return
			}
			bcMu.Lock()
			ffBin, detected := probeFFmpegCodecsLocked()
			bcMu.Unlock()
			if ffBin == "" {
				cutJSON(w, 422, map[string]any{"ok": false, "error": "Установите FFmpeg и добавьте его в PATH"})
				return
			}
			var raw [12]byte
			_, _ = rand.Read(raw[:])
			runID := hex.EncodeToString(raw[:])
			dir, err := os.MkdirTemp("", "luma-cut-win-*")
			if err != nil {
				cutJSON(w, 500, map[string]any{"ok": false, "error": err.Error()})
				return
			}
			cutJobsMu.Lock()
			cutJobs[runID] = &cutRenderJob{
				id:      runID,
				dir:     dir,
				state:   "idle",
				message: "Готов к приёму файлов",
				touched: time.Now(),
			}
			cutJobsMu.Unlock()
			cutJSON(w, 200, map[string]any{
				"ok":     true,
				"run":    runID,
				"ffmpeg": ffBin,
				"codecs": detected,
			})

		case "asset":
			if r.Method != "POST" {
				cutJSON(w, 405, map[string]any{"ok": false, "error": "Method not allowed"})
				return
			}
			runID := r.URL.Query().Get("run")
			name := r.URL.Query().Get("name")
			if !safeCutRunRe.MatchString(runID) || !safeCutAssetRe.MatchString(name) {
				cutJSON(w, 400, map[string]any{"ok": false, "error": "Некорректное имя файла или сессии"})
				return
			}
			cutJobsMu.Lock()
			j, ok := cutJobs[runID]
			cutJobsMu.Unlock()
			if !ok {
				cutJSON(w, 404, map[string]any{"ok": false, "error": "Сессия экспорта не найдена"})
				return
			}
			j.mu.Lock()
			j.touched = time.Now()
			dir := j.dir
			j.mu.Unlock()
			dst := filepath.Join(dir, name)
			f, err := os.Create(dst)
			if err != nil {
				cutJSON(w, 500, map[string]any{"ok": false, "error": err.Error()})
				return
			}
			written, err := io.Copy(f, io.LimitReader(r.Body, 512<<20))
			cerr := f.Close()
			if err != nil || cerr != nil || written == 0 {
				_ = os.Remove(dst)
				cutJSON(w, 400, map[string]any{"ok": false, "error": "Ошибка записи файла ресурса"})
				return
			}
			cutJSON(w, 200, map[string]any{"ok": true, "bytes": written})

		case "start":
			if r.Method != "POST" {
				cutJSON(w, 405, map[string]any{"ok": false, "error": "Method not allowed"})
				return
			}
			var req struct {
				Run  string        `json:"run"`
				Plan cutRenderPlan `json:"plan"`
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(&req); err != nil {
				cutJSON(w, 400, map[string]any{"ok": false, "error": "Некорректный план рендера"})
				return
			}
			if !safeCutRunRe.MatchString(req.Run) || req.Plan.Duration <= 0 || len(req.Plan.Inputs) == 0 {
				cutJSON(w, 400, map[string]any{"ok": false, "error": "Пустой или некорректный план"})
				return
			}
			switch req.Plan.FPS {
			case 24, 25, 30, 50, 60:
			default:
				cutJSON(w, 400, map[string]any{"ok": false, "error": "Неподдерживаемый FPS"})
				return
			}
			cutJobsMu.Lock()
			j, ok := cutJobs[req.Run]
			cutJobsMu.Unlock()
			if !ok {
				cutJSON(w, 404, map[string]any{"ok": false, "error": "Сессия экспорта не найдена"})
				return
			}
			bcMu.Lock()
			ffBin, detected := probeFFmpegCodecsLocked()
			bcMu.Unlock()
			if ffBin == "" {
				cutJSON(w, 422, map[string]any{"ok": false, "error": "FFmpeg не найден"})
				return
			}
			codec := pickDesktopVideoCodec(req.Plan.Codec, detected)
			ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
			j.mu.Lock()
			if j.state == "running" {
				j.mu.Unlock()
				cancel()
				cutJSON(w, 409, map[string]any{"ok": false, "error": "Экспорт уже выполняется"})
				return
			}
			j.state = "running"
			j.message = "Кодирование (" + codec + ")…"
			j.progress = 0
			j.cancel = cancel
			j.touched = time.Now()
			dir := j.dir
			j.mu.Unlock()

			go func() {
				defer cancel()
				graph := req.Plan.Graph
				args := []string{
					"-y", "-nostdin", "-hide_banner", "-loglevel", "error",
					"-nostats", "-progress", "pipe:1",
				}
				for n, typ := range req.Plan.Inputs {
					file := strconv.Itoa(n) + ".bin"
					if typ == "png" {
						file = strconv.Itoa(n) + ".png"
					}
					if typ == "clip" && strings.Contains(graph, "["+strconv.Itoa(n)+":a]") &&
						!cutProbeAudio(ffprobeBin, dir, file) {
						graph = strings.ReplaceAll(graph, "["+strconv.Itoa(n)+":a]",
							"anullsrc=r=48000:cl=stereo:d="+strconv.FormatFloat(req.Plan.Duration, 'f', 3, 64)+",")
					}
					if typ == "frames" {
						args = append(args, "-f", "image2", "-framerate", strconv.Itoa(req.Plan.FPS),
							"-start_number", "0", "-pattern_type", "sequence")
						file = strconv.Itoa(n) + "_%06d.png"
					} else if typ == "png" {
						args = append(args, "-f", "image2", "-pattern_type", "none")
					}
					args = append(args, "-i", file)
				}
				graphPath := filepath.Join(dir, "graph.txt")
				if err := os.WriteFile(graphPath, []byte(graph), 0600); err != nil {
					j.mu.Lock()
					j.state = "error"
					j.errMsg = err.Error()
					j.mu.Unlock()
					return
				}
				bitrate := req.Plan.Bitrate
				if bitrate < 250 || bitrate > 200000 {
					bitrate = 6000
				}
				filterFlag := "-filter_complex_script"
				if out, e := exec.CommandContext(ctx, ffBin, "-version").Output(); e == nil {
					first := strings.SplitN(string(out), "\n", 2)[0]
					m := regexp.MustCompile(`ffmpeg version n?([0-9]+)`).FindStringSubmatch(first)
					if len(m) == 2 {
						if maj, e2 := strconv.Atoi(m[1]); e2 == nil && maj >= 7 {
							filterFlag = "-/filter_complex"
						}
					}
				}
				outPath := filepath.Join(dir, "movie.mp4")
				args = append(args,
					filterFlag, "graph.txt",
					"-map", "[video]", "-map", "[sound]",
					"-c:v", codec, "-pix_fmt", "yuv420p",
					"-b:v", strconv.Itoa(bitrate)+"k",
					"-c:a", "aac", "-b:a", "192k",
					"-movflags", "+faststart",
					"-t", strconv.FormatFloat(req.Plan.Duration, 'f', 4, 64),
					"movie.mp4",
				)
				cmd := exec.CommandContext(ctx, ffBin, args...)
				cmd.Dir = dir
				stdout, err := cmd.StdoutPipe()
				if err != nil {
					j.mu.Lock()
					j.state = "error"
					j.errMsg = err.Error()
					j.mu.Unlock()
					return
				}
				stderr, err := cmd.StderrPipe()
				if err != nil {
					j.mu.Lock()
					j.state = "error"
					j.errMsg = err.Error()
					j.mu.Unlock()
					return
				}
				if err := cmd.Start(); err != nil {
					j.mu.Lock()
					j.state = "error"
					j.errMsg = err.Error()
					j.mu.Unlock()
					return
				}
				var wg sync.WaitGroup
				wg.Add(1)
				go func() {
					defer wg.Done()
					sc := bufio.NewScanner(stderr)
					for sc.Scan() {
						j.pushLog(sc.Text())
					}
				}()
				sc := bufio.NewScanner(stdout)
				for sc.Scan() {
					line := sc.Text()
					if strings.HasPrefix(line, "out_time_us=") {
						us, err := strconv.ParseFloat(strings.TrimPrefix(line, "out_time_us="), 64)
						if err == nil && req.Plan.Duration > 0 {
							ratio := us / 1_000_000.0 / req.Plan.Duration
							if ratio > 0.99 {
								ratio = 0.99
							}
							j.mu.Lock()
							j.progress = ratio
							j.message = strconv.Itoa(int(ratio*100)) + " %"
							j.mu.Unlock()
						}
					}
				}
				wg.Wait()
				runErr := cmd.Wait()
				j.mu.Lock()
				defer j.mu.Unlock()
				if errors.Is(ctx.Err(), context.Canceled) {
					j.state = "cancelled"
					j.message = "Экспорт отменён"
					return
				}
				if runErr != nil {
					j.state = "error"
					j.errMsg = "Ошибка FFmpeg"
					if tail := strings.Join(j.logs, " | "); tail != "" {
						j.errMsg += ": " + tail
					}
					return
				}
				j.state = "done"
				j.progress = 1
				j.outFile = outPath
				j.message = "MP4 готов"
			}()
			cutJSON(w, 200, map[string]any{"ok": true, "codec": codec})

		case "status":
			runID := r.URL.Query().Get("run")
			cutJobsMu.Lock()
			j, ok := cutJobs[runID]
			cutJobsMu.Unlock()
			if !ok {
				cutJSON(w, 404, map[string]any{"ok": false, "error": "Сессия не найдена"})
				return
			}
			j.mu.Lock()
			resp := map[string]any{
				"ok":       true,
				"state":    j.state,
				"progress": j.progress,
				"message":  j.message,
				"error":    j.errMsg,
			}
			j.mu.Unlock()
			cutJSON(w, 200, resp)

		case "cancel":
			runID := r.URL.Query().Get("run")
			cleanupCutJob(runID)
			cutJSON(w, 200, map[string]any{"ok": true})

		case "download":
			runID := r.URL.Query().Get("run")
			cutJobsMu.Lock()
			j, ok := cutJobs[runID]
			cutJobsMu.Unlock()
			if !ok {
				http.Error(w, "Not found", 404)
				return
			}
			j.mu.Lock()
			file := j.outFile
			state := j.state
			j.mu.Unlock()
			if state != "done" || file == "" {
				http.Error(w, "Not ready", 409)
				return
			}
			w.Header().Set("Content-Type", "video/mp4")
			w.Header().Set("Content-Disposition", `attachment; filename="luma-cut-export.mp4"`)
			http.ServeFile(w, r, file)

		default:
			cutJSON(w, 404, map[string]any{"ok": false, "error": "Неизвестное действие"})
		}
	})

	return func() {
		cutJobsMu.Lock()
		ids := make([]string, 0, len(cutJobs))
		for id := range cutJobs {
			ids = append(ids, id)
		}
		cutJobsMu.Unlock()
		for _, id := range ids {
			cleanupCutJob(id)
		}
	}
}
