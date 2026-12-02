package system

import (
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// ==================== LUMA OS 1.8.4: LUMACORE 2.0.4 SYSTEM & RAM OPTIMIZER + POOLED GZIP ====================

type SystemOptimizeRequest184 struct {
	TrimApps   *bool  `json:"trim_apps,omitempty"`
	FlushDNS   bool   `json:"flush_dns"`
	CleanTemp  bool   `json:"clean_temp"`
	AutoIdleGC *bool  `json:"auto_idle_gc,omitempty"`
	Mode       string `json:"mode,omitempty"` // balanced | turbo | eco
}

type SystemOptimizeResult184 struct {
	OK               bool    `json:"ok"`
	BeforeRAMUsedGB  float64 `json:"before_ram_used_gb"`
	AfterRAMUsedGB   float64 `json:"after_ram_used_gb"`
	TotalRAMGB       float64 `json:"total_ram_gb"`
	FreedRAMMB       int     `json:"freed_ram_mb"`
	FreedKernelKB    int64   `json:"freed_kernel_kb"`
	FreedTempMB      float64 `json:"freed_temp_mb"`
	TrimmedProcesses int     `json:"trimmed_processes"`
	DNSFlushed       bool    `json:"dns_flushed"`
	Goroutines       int     `json:"goroutines"`
	AutoIdleEnabled  bool    `json:"auto_idle_enabled"`
	Mode             string  `json:"mode"`
	Message          string  `json:"message"`
	Timestamp        string  `json:"timestamp"`
}

var (
	opt184Mu          sync.RWMutex
	opt184AutoIdle    = true
	opt184Mode        = "turbo"
	opt184LastResult  SystemOptimizeResult184
	opt184RunsTotal   uint64
	opt184StartedOnce sync.Once

	gzipWriterPool184 = sync.Pool{
		New: func() interface{} {
			w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
			return w
		},
	}
)

// OnAfterOptimizeHook can be registered by internal/core to clear ephemeral diagnostic caches.
var OnAfterOptimizeHook func()

func initKernelOptimizer184(snapFn HostSnapshotFunc) {
	opt184StartedOnce.Do(func() {
		// Balanced low-footprint Go GC target (reduces idle heap bloat without CPU spikes)
		debug.SetGCPercent(85)

		go func() {
			defer func() { _ = recover() }()
			ticker := time.NewTicker(90 * time.Second)
			defer ticker.Stop()
			for range ticker.C {
				opt184Mu.RLock()
				autoOn := opt184AutoIdle
				opt184Mu.RUnlock()
				if !autoOn {
					continue
				}
				// Gentle background Go span release + self working-set trim when host RAM >= 82%
				debug.FreeOSMemory()
				if snapFn != nil {
					snap := snapFn()
					if snap.RAMPercent >= 82 {
						trimSelfWorkingSetNative()
					}
				}
			}
		}()
	})
}

// cleanStaleTempFiles184 safely removes unlocked temporary files older than 24h in os.TempDir().
func cleanStaleTempFiles184() float64 {
	tmpDir := os.TempDir()
	if tmpDir == "" {
		return 0
	}
	entries, err := os.ReadDir(tmpDir)
	if err != nil {
		return 0
	}
	cutoff := time.Now().Add(-24 * time.Hour)
	var freedBytes int64
	limit := 250
	for i, e := range entries {
		if i >= limit {
			break
		}
		name := e.Name()
		// Never touch LumaOS runtime files or active browser/session locks
		low := strings.ToLower(name)
		if strings.Contains(low, "luma") || strings.Contains(low, "webview") || strings.HasPrefix(low, ".org.") || strings.HasPrefix(low, "scoped_dir") {
			continue
		}
		if e.IsDir() {
			continue
		}
		info, err2 := e.Info()
		if err2 != nil || info.ModTime().After(cutoff) {
			continue
		}
		full := filepath.Join(tmpDir, name)
		sz := info.Size()
		if os.Remove(full) == nil && sz > 0 {
			freedBytes += sz
		}
	}
	return math.Round((float64(freedBytes)/(1024.0*1024.0))*100) / 100
}

// RunQuickOptimize provides an exported entry point for Luma AI 2.0 and quick commands.
func RunQuickOptimize(mode string, snapFn HostSnapshotFunc) (int, string) {
	if mode == "" {
		mode = "turbo"
	}
	t := true
	res := runSystemOptimization184(SystemOptimizeRequest184{
		Mode:      mode,
		TrimApps:  &t,
		CleanTemp: true,
		FlushDNS:  true,
	}, snapFn)
	return res.FreedRAMMB, res.Message
}

func runSystemOptimization184(req SystemOptimizeRequest184, snapFn HostSnapshotFunc) SystemOptimizeResult184 {
	trimApps := true
	if req.TrimApps != nil {
		trimApps = *req.TrimApps
	}
	if req.AutoIdleGC != nil {
		opt184Mu.Lock()
		opt184AutoIdle = *req.AutoIdleGC
		opt184Mu.Unlock()
	}
	if req.Mode == "balanced" || req.Mode == "turbo" || req.Mode == "eco" {
		opt184Mu.Lock()
		opt184Mode = req.Mode
		opt184Mu.Unlock()
		applyProcessOptimizationModeNative(req.Mode)
	}

	totalGB, beforeUsedGB := readLivePhysicalRAMGBNative(snapFn)

	var msBefore, msAfter runtime.MemStats
	runtime.ReadMemStats(&msBefore)
	runtime.GC()
	debug.FreeOSMemory()
	runtime.ReadMemStats(&msAfter)

	freedKernelKB := int64(0)
	if msBefore.Alloc > msAfter.Alloc {
		freedKernelKB = int64((msBefore.Alloc - msAfter.Alloc) / 1024)
	}

	// Trim Luma OS + idle background working sets via safe native OS API
	trimmedCount, nativeFreedMB := trimWorkingSetsNative(trimApps)

	dnsDone := false
	if req.FlushDNS {
		dnsDone = flushDNSCacheFastNative()
	}

	freedTempMB := 0.0
	if req.CleanTemp {
		freedTempMB = cleanStaleTempFiles184()
	}

	if OnAfterOptimizeHook != nil {
		OnAfterOptimizeHook()
	}

	_, afterUsedGB := readLivePhysicalRAMGBNative(snapFn)
	measuredDiffMB := int(math.Round((beforeUsedGB - afterUsedGB) * 1024.0))
	if measuredDiffMB < nativeFreedMB {
		measuredDiffMB = nativeFreedMB
	}
	if measuredDiffMB < 0 {
		measuredDiffMB = 0
	}

	atomic.AddUint64(&opt184RunsTotal, 1)

	opt184Mu.RLock()
	autoOn := opt184AutoIdle
	mode := opt184Mode
	opt184Mu.RUnlock()

	var parts []string
	if measuredDiffMB > 0 {
		parts = append(parts, fmt.Sprintf("освобождено ~%d МБ ОЗУ", measuredDiffMB))
	}
	if trimmedCount > 0 {
		parts = append(parts, fmt.Sprintf("оптимизировано процессов: %d", trimmedCount))
	}
	if freedKernelKB > 0 {
		parts = append(parts, fmt.Sprintf("кэш ядра: %d КБ", freedKernelKB))
	}
	if dnsDone {
		parts = append(parts, "кэш DNS очищен")
	}
	if freedTempMB > 0 {
		parts = append(parts, fmt.Sprintf("временные файлы: %.1f МБ", freedTempMB))
	}
	summary := "Память и кэши системы оптимизированы"
	if len(parts) > 0 {
		summary = "Оптимизация завершена: " + strings.Join(parts, " · ")
	}

	res := SystemOptimizeResult184{
		OK:               true,
		BeforeRAMUsedGB:  math.Round(beforeUsedGB*100) / 100,
		AfterRAMUsedGB:   math.Round(afterUsedGB*100) / 100,
		TotalRAMGB:       math.Round(totalGB*10) / 10,
		FreedRAMMB:       measuredDiffMB,
		FreedKernelKB:    freedKernelKB,
		FreedTempMB:      freedTempMB,
		TrimmedProcesses: trimmedCount,
		DNSFlushed:       dnsDone,
		Goroutines:       runtime.NumGoroutine(),
		AutoIdleEnabled:  autoOn,
		Mode:             mode,
		Message:          summary,
		Timestamp:        time.Now().Format("15:04:05"),
	}

	opt184Mu.Lock()
	opt184LastResult = res
	opt184Mu.Unlock()
	return res
}

func registerOptimizer184Routes(mux *http.ServeMux, snapFn HostSnapshotFunc) {
	initKernelOptimizer184(snapFn)

	mux.HandleFunc("/api/kernel/optimize/status", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		totalGB, usedGB := readLivePhysicalRAMGBNative(snapFn)
		var ms runtime.MemStats
		runtime.ReadMemStats(&ms)

		opt184Mu.RLock()
		autoOn := opt184AutoIdle
		mode := opt184Mode
		last := opt184LastResult
		opt184Mu.RUnlock()

		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":                true,
			"engine":            EngineVersionLabel,
			"ram_total_gb":      math.Round(totalGB*10) / 10,
			"ram_used_gb":       math.Round(usedGB*100) / 100,
			"ram_free_gb":       math.Round(math.Max(0, totalGB-usedGB)*100) / 100,
			"kernel_heap_mb":    math.Round((float64(ms.Alloc)/(1024.0*1024.0))*100) / 100,
			"goroutines":        runtime.NumGoroutine(),
			"auto_idle_enabled": autoOn,
			"mode":              mode,
			"runs_total":        atomic.LoadUint64(&opt184RunsTotal),
			"last_result":       last,
		})
	})

	mux.HandleFunc("/api/kernel/optimize/run", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method != http.MethodPost {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		var req SystemOptimizeRequest184
		_ = json.NewDecoder(r.Body).Decode(&req)
		res := runSystemOptimization184(req, snapFn)
		_ = json.NewEncoder(w).Encode(res)
	})
}

// ---- Pooled Fast Gzip HTTP Middleware (safe HTTP/1.1 framing — skips 204/304/3xx/HEAD/SSE/MJPEG/binaries) ----

type gzipResponseWriter184 struct {
	http.ResponseWriter
	gw          *gzip.Writer
	wroteHeader bool
	useGzip     bool
	statusCode  int
}

func isCompressibleStatusAndType(code int, ct string) bool {
	if code == http.StatusNoContent || code == http.StatusNotModified || (code >= 100 && code < 200) || (code >= 300 && code < 400) {
		return false
	}
	lowCT := strings.ToLower(ct)
	if strings.Contains(lowCT, "text/event-stream") ||
		strings.Contains(lowCT, "multipart/") ||
		strings.Contains(lowCT, "image/") ||
		strings.Contains(lowCT, "video/") ||
		strings.Contains(lowCT, "audio/") ||
		strings.Contains(lowCT, "application/vnd.android.package-archive") ||
		strings.Contains(lowCT, "application/octet-stream") ||
		strings.Contains(lowCT, "application/zip") {
		return false
	}
	return true
}

func (g *gzipResponseWriter184) initGzipIfAllowed(code int) {
	if g.wroteHeader {
		return
	}
	g.wroteHeader = true
	g.statusCode = code
	if g.Header().Get("Content-Encoding") == "" && isCompressibleStatusAndType(code, g.Header().Get("Content-Type")) {
		g.useGzip = true
		g.Header().Del("Content-Length")
		g.Header().Set("Content-Encoding", "gzip")
		g.Header().Add("Vary", "Accept-Encoding")
		g.gw = gzipWriterPool184.Get().(*gzip.Writer)
		g.gw.Reset(g.ResponseWriter)
	}
	g.ResponseWriter.WriteHeader(code)
}

func (g *gzipResponseWriter184) WriteHeader(code int) {
	g.initGzipIfAllowed(code)
}

func (g *gzipResponseWriter184) Write(b []byte) (int, error) {
	if !g.wroteHeader {
		if g.Header().Get("Content-Type") == "" {
			g.Header().Set("Content-Type", http.DetectContentType(b))
		}
		g.initGzipIfAllowed(http.StatusOK)
	}
	if g.useGzip && g.gw != nil {
		return g.gw.Write(b)
	}
	return g.ResponseWriter.Write(b)
}

func (g *gzipResponseWriter184) Flush() {
	if g.useGzip && g.gw != nil {
		_ = g.gw.Flush()
	}
	if f, ok := g.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

func (g *gzipResponseWriter184) Close() {
	if g.useGzip && g.gw != nil {
		_ = g.gw.Close()
		g.gw.Reset(io.Discard)
		gzipWriterPool184.Put(g.gw)
		g.gw = nil
	}
}

func shouldBypassGzip184(r *http.Request) bool {
	if r.Method == http.MethodHead {
		return true
	}
	if strings.Contains(strings.ToLower(r.Header.Get("Accept")), "text/event-stream") {
		return true
	}
	p := strings.ToLower(r.URL.Path)
	if strings.Contains(p, "stream") || strings.Contains(p, "events") || strings.Contains(p, "mjpeg") || strings.Contains(p, "/apk") {
		return true
	}
	for _, ext := range []string{".exe", ".apk", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".ico", ".woff2", ".mp4", ".avi", ".zip", ".wav", ".mp3"} {
		if strings.HasSuffix(p, ext) {
			return true
		}
	}
	return false
}

func wrapWithTurboGzip184(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") ||
			r.Header.Get("Upgrade") != "" ||
			r.Header.Get("Range") != "" ||
			shouldBypassGzip184(r) {
			next.ServeHTTP(w, r)
			return
		}
		grw := &gzipResponseWriter184{ResponseWriter: w}
		defer grw.Close()
		next.ServeHTTP(grw, r)
	})
}
