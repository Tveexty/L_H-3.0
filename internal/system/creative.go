package system

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// A session has one ordered producer. Never substitute desktop capture for the program scene.
type studioInput struct {
	Kind string `json:"kind"`
	BroadcastProfileConfig
}
type studioJob struct {
	sync.Mutex
	input                  studioInput
	bin, dir, file, target string
	writer                 io.WriteCloser
	done                   chan error
	cancel                 context.CancelFunc
	frames                 atomic.Int64
	outputTime             atomic.Int64
	touched                time.Time
	seq                    int
	closed                 bool
}

func studioDestination(c studioInput) (string, error) {
	u, err := url.Parse(strings.TrimSpace(c.StreamServer))
	if err != nil || u.Hostname() == "" || u.User != nil || u.Fragment != "" || !strings.EqualFold(u.Scheme, c.StreamProtocol) {
		return "", errors.New("Проверьте протокол и адрес сервера")
	}
	switch u.Scheme {
	case "rtmp", "rtmps":
		if c.StreamKey != "" {
			u.Path = strings.TrimRight(u.Path, "/") + "/" + strings.TrimLeft(strings.TrimSpace(c.StreamKey), "/")
		}
	case "srt":
		if u.Port() == "" || u.Query().Get("mode") == "listener" {
			return "", errors.New("Для SRT укажите порт приёмника и режим caller")
		}
		q := u.Query()
		if c.StreamKey != "" {
			q.Set("streamid", c.StreamKey)
		}
		q.Set("mode", "caller")
		u.RawQuery = q.Encode()
	default:
		return "", errors.New("Доступны RTMP, RTMPS и SRT")
	}
	return u.String(), nil
}

func newStudioJob(c studioInput) (*studioJob, error) {
	bcMu.Lock()
	bin, enc := probeFFmpegCodecsLocked()
	bcMu.Unlock()
	if bin == "" {
		return nil, errors.New("Установите FFmpeg и перезапустите Luma OS")
	}
	if c.FPS < 1 || c.FPS > 120 || c.VideoBitrateKbps < 100 || c.VideoBitrateKbps > 200000 {
		return nil, errors.New("Проверьте FPS и битрейт")
	}
	j := &studioJob{bin: bin, input: c, done: make(chan error, 1), touched: time.Now()}
	ext := "mp4"
	switch c.Kind {
	case "cut":
		switch c.VideoCodec {
		case "h264":
			j.input.VideoCodec = "libx264"
		case "vp9":
			j.input.VideoCodec = "libvpx-vp9"
			ext = "webm"
		case "vp8":
			j.input.VideoCodec = "libvpx"
			ext = "webm"
		case "av1":
			j.input.VideoCodec = "libaom-av1"
			ext = "webm"
		default:
			return nil, errors.New("Неизвестный кодек")
		}
	case "record":
		switch c.Container {
		case "webm":
			ext = "webm"
			j.input.VideoCodec = "libvpx"
		case "mp4", "mkv", "mov", "fmp4":
			if c.Container != "fmp4" {
				ext = c.Container
			}
			switch c.VideoCodec {
			case "libx264", "libx265", "h264_nvenc", "hevc_nvenc", "h264_qsv", "h264_amf", "hevc_qsv", "hevc_amf":
			default:
				return nil, errors.New("Для записи используйте H.264, HEVC или WebM")
			}
		default:
			return nil, errors.New("Выберите MP4, MKV, MOV или WebM")
		}
	case "stream":
		dest, err := studioDestination(c)
		if err != nil {
			return nil, err
		}
		j.target = dest
		j.input.VideoCodec = "libx264"
	default:
		return nil, errors.New("Неизвестный режим")
	}
	if !enc[j.input.VideoCodec] {
		return nil, errors.New("В FFmpeg отсутствует кодек " + j.input.VideoCodec)
	}
	dir, err := os.MkdirTemp(broadcastOutputDir(), ".render-")
	if err != nil {
		return nil, err
	}
	j.dir = dir
	if c.Kind != "stream" {
		j.file = fmt.Sprintf("Luma_%s_%s_%s.%s", c.Kind, time.Now().Format("20060102_150405"), strings.TrimPrefix(filepath.Base(dir), ".render-"), ext)
		j.target = filepath.Join(dir, "render."+ext)
	}
	return j, nil
}

func (j *studioJob) start() error {
	c := j.input
	args := []string{"-nostdin", "-hide_banner", "-loglevel", "error", "-progress", "pipe:1", "-stats_period", "0.5"}
	if c.Kind == "cut" {
		args = append(args, "-f", "image2pipe", "-framerate", strconv.Itoa(c.FPS), "-vcodec", "mjpeg", "-i", "pipe:0",
			"-i", filepath.Join(j.dir, "audio.wav"), "-map", "0:v:0", "-map", "1:a:0", "-fps_mode", "cfr")
	} else {
		args = append(args, "-analyzeduration", "500000", "-probesize", "262144", "-f", "webm", "-i", "pipe:0", "-map", "0:v:0", "-map", "0:a:0")
		// The mixer supplies a continuous audio clock even with muted inputs. Capture
		// timestamps may jitter under load, and the final video frame may arrive early.
		args = append(args, "-af", "aresample=48000:async=1000:min_hard_comp=0.020:first_pts=0,asetpts=N/SR/TB")
		// Hold the last frame only until the audio ends. Both inputs are mandatory.
		filter := fmt.Sprintf("fps=%d:start_time=0,tpad=stop_mode=clone:stop=-1", c.FPS)
		args = append(args, "-vf", filter, "-fps_mode", "cfr", "-shortest")
	}
	args = append(args, "-c:v", c.VideoCodec)
	args = append(args, "-pix_fmt", "yuv420p", "-b:v", fmt.Sprintf("%dk", c.VideoBitrateKbps), "-threads", "4")
	if c.VideoCodec == "libx264" || c.VideoCodec == "libx265" {
		args = append(args, "-preset", "veryfast")
	}
	if c.VideoCodec == "libaom-av1" || strings.HasPrefix(c.VideoCodec, "libvpx") {
		args = append(args, "-cpu-used", "6")
	}
	ac := "aac"
	if strings.HasSuffix(j.file, ".webm") {
		ac = "libopus"
	}
	args = append(args, "-c:a", ac, "-b:a", fmt.Sprintf("%dk", min(384, max(64, c.AudioBitrateKbps))))
	if c.Kind == "record" && c.VideoCodec == "libvpx" {
		args = append(args, "-deadline", "realtime", "-lag-in-frames", "0")
	}
	if c.Kind == "stream" {
		args = append(args, "-tune", "zerolatency", "-g", strconv.Itoa(c.FPS*max(1, min(10, c.KeyframeSec))), "-rw_timeout", "10000000")
		if strings.HasPrefix(j.target, "srt:") {
			args = append(args, "-f", "mpegts")
		} else {
			args = append(args, "-flvflags", "no_duration_filesize", "-f", "flv")
		}
	} else if strings.HasSuffix(j.target, ".mp4") {
		flags := "+faststart"
		if c.Container == "fmp4" {
			flags = "+frag_keyframe+empty_moov"
		}
		args = append(args, "-movflags", flags)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cmd := exec.CommandContext(ctx, j.bin, append(args, j.target)...)
	in, err := cmd.StdinPipe()
	if err != nil {
		cancel()
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		cancel()
		return err
	}
	// Never expose FFmpeg diagnostics containing the user's stream key.
	if err = cmd.Start(); err != nil {
		cancel()
		return err
	}
	j.writer = in
	j.cancel = cancel
	go func() {
		scanner := bufio.NewScanner(out)
		for scanner.Scan() {
			k, v, _ := strings.Cut(scanner.Text(), "=")
			n, _ := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
			switch k {
			case "frame":
				j.frames.Store(n)
			case "out_time_us":
				j.outputTime.Store(n)
			}
		}
		j.done <- cmd.Wait()
	}()
	return nil
}

func (j *studioJob) close(commit bool) error {
	if j.closed {
		return errors.New("Сеанс завершён")
	}
	j.closed = true
	defer os.RemoveAll(j.dir)
	if j.writer == nil {
		return errors.New("Нет данных")
	}
	defer j.cancel()
	_ = j.writer.Close()
	if !commit {
		j.cancel()
	}
	select {
	case err := <-j.done:
		if err != nil || j.frames.Load() < 1 {
			return errors.New("FFmpeg не завершил вывод. Проверьте кодек, место на диске или подключение к серверу")
		}
	case <-time.After(90 * time.Second):
		j.cancel()
		<-j.done
		return errors.New("Тайм-аут завершения FFmpeg")
	}
	if commit && j.file != "" {
		info, err := os.Stat(j.target)
		if err != nil || info.Size() == 0 {
			return errors.New("Файл не создан")
		}
		return os.Rename(j.target, filepath.Join(broadcastOutputDir(), j.file))
	}
	return nil
}

func registerCreative(mux *http.ServeMux) func() {
	var jobs sync.Map
	var count atomic.Int32
	drop := func(id string) {
		if _, ok := jobs.LoadAndDelete(id); ok {
			count.Add(-1)
		}
	}
	mux.HandleFunc("/api/kernel/creative/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		send := func(status int, body any) { w.WriteHeader(status); _ = json.NewEncoder(w).Encode(body) }
		bad := func(message string) { send(400, map[string]string{"error": message}) }
		if r.Method != "POST" {
			w.WriteHeader(405)
			return
		}
		action := strings.TrimPrefix(r.URL.Path, "/api/kernel/creative/")
		id := r.URL.Query().Get("id")
		if action == "open" {
			var cfg studioInput
			if json.NewDecoder(io.LimitReader(r.Body, 65536)).Decode(&cfg) != nil {
				bad("Проверьте настройки")
				return
			}
			if count.Add(1) > 4 {
				count.Add(-1)
				bad("Завершите текущий рендер")
				return
			}
			j, err := newStudioJob(cfg)
			if err != nil {
				count.Add(-1)
				bad(err.Error())
				return
			}
			var token [16]byte
			if _, err = rand.Read(token[:]); err != nil {
				count.Add(-1)
				os.RemoveAll(j.dir)
				bad("Ошибка сеанса")
				return
			}
			id = hex.EncodeToString(token[:])
			jobs.Store(id, j)
			go func() {
				ticker := time.NewTicker(time.Minute)
				defer ticker.Stop()
				for range ticker.C {
					j.Lock()
					if j.closed {
						j.Unlock()
						return
					}
					if time.Since(j.touched) > 3*time.Minute {
						_ = j.close(false)
						drop(id)
						j.Unlock()
						return
					}
					j.Unlock()
				}
			}()
			send(200, map[string]string{"id": id})
			return
		}
		raw, ok := jobs.Load(id)
		if !ok {
			bad("Сеанс не найден")
			return
		}
		j := raw.(*studioJob)
		j.Lock()
		defer j.Unlock()
		if j.closed {
			bad("Сеанс закрыт")
			return
		}
		j.touched = time.Now()
		switch action {
		case "audio", "data":
			seq, err := strconv.Atoi(r.URL.Query().Get("seq"))
			if err != nil || seq != j.seq {
				bad("Нарушен порядок данных")
				return
			}
			if action == "audio" {
				if j.writer != nil || j.input.Kind != "cut" {
					bad("Лишняя аудиодорожка")
					return
				}
				f, e := os.OpenFile(filepath.Join(j.dir, "audio.wav"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
				err = e
				if e == nil {
					_, err = io.Copy(f, r.Body)
					if e = f.Close(); err == nil {
						err = e
					}
				}
			} else {
				if j.writer == nil {
					err = j.start()
				}
				if err == nil {
					watchdog := time.AfterFunc(45*time.Second, j.cancel)
					_, err = io.Copy(j.writer, r.Body)
					watchdog.Stop()
				}
			}
			if err != nil {
				_ = j.close(false)
				drop(id)
				bad("FFmpeg прервал приём данных. Проверьте сервер, ключ, кодек и свободное место")
				return
			}
			j.seq++
		case "finish", "cancel":
			err := j.close(action == "finish")
			drop(id)
			if err != nil && action == "finish" {
				bad(err.Error())
				return
			}
		case "status":
			select {
			case e := <-j.done:
				j.done <- e
				_ = j.close(false)
				drop(id)
				bad("FFmpeg завершил работу. Проверьте подключение и параметры вывода")
				return
			default:
			}
		default:
			bad("Неизвестное действие")
			return
		}
		send(200, map[string]any{"ok": true, "frames": j.frames.Load(), "time": j.outputTime.Load(), "name": j.file})
	})
	// Close unfinished pipes when a standalone window is dismissed during recording.
	return func() {
		jobs.Range(func(key, value any) bool {
			j := value.(*studioJob)
			j.Lock()
			if !j.closed {
				_ = j.close(j.writer != nil && j.file != "")
			}
			j.Unlock()
			drop(key.(string))
			return true
		})
	}
}
