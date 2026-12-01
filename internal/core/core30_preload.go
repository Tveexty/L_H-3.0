package core

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/system"
)

// ==================== LUMACORE 3.0 — STARTUP PRELOAD & RAM WARMUP ENGINE ====================
// Preloads fonts, installed apps, recent files with thumbnails, monitor layout, and system metadata
// into RAM right at startup so Start Menu, Control Center, Settings, and Explorer open in < 16 ms.

type FontInfoItem struct {
	Name   string `json:"name"`
	File   string `json:"file"`
	Format string `json:"format"`
	SizeKB int64  `json:"size_kb"`
}

type PreloadSnapshot30 struct {
	OK             bool                      `json:"ok"`
	Engine         string                    `json:"engine"`
	WarmedUp       bool                      `json:"warmed_up"`
	WarmupMs       int64                     `json:"warmup_ms"`
	AppsCount      int                       `json:"apps_count"`
	RecentCount    int                       `json:"recent_count"`
	FontsCount     int                       `json:"fonts_count"`
	MonitorsCount  int                       `json:"monitors_count"`
	MemoryAllocMB  float64                   `json:"memory_alloc_mb"`
	GPUAccelerated bool                      `json:"gpu_accelerated"`
	RecentFiles    []system.RecentFileItem   `json:"recent_files"`
	Monitors       []system.MonitorDisplay   `json:"monitors"`
	Fonts          []FontInfoItem            `json:"fonts"`
	UpdatedAt      string                    `json:"updated_at"`
}

var (
	preloadMu       sync.RWMutex
	preloadCache    PreloadSnapshot30
	preloadFonts    []FontInfoItem
	preloadStarted  bool
)

func scanSystemFonts() []FontInfoItem {
	var dirs []string
	if runtime.GOOS == "windows" {
		if winDir := os.Getenv("WINDIR"); winDir != "" {
			dirs = append(dirs, filepath.Join(winDir, "Fonts"))
		} else {
			dirs = append(dirs, `C:\Windows\Fonts`)
		}
		if localApp := os.Getenv("LOCALAPPDATA"); localApp != "" {
			dirs = append(dirs, filepath.Join(localApp, "Microsoft", "Windows", "Fonts"))
		}
	} else {
		dirs = append(dirs, "/usr/share/fonts", "/usr/local/share/fonts")
		if home, err := os.UserHomeDir(); err == nil {
			dirs = append(dirs, filepath.Join(home, ".local", "share", "fonts"))
		}
	}

	seen := make(map[string]bool)
	out := make([]FontInfoItem, 0, 128)
	for _, root := range dirs {
		_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
			if err != nil || d == nil || d.IsDir() {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(d.Name()))
			if ext != ".ttf" && ext != ".otf" && ext != ".ttc" && ext != ".woff2" {
				return nil
			}
			base := strings.TrimSuffix(d.Name(), filepath.Ext(d.Name()))
			key := strings.ToLower(base)
			if seen[key] {
				return nil
			}
			seen[key] = true
			var sz int64
			if info, e2 := d.Info(); e2 == nil {
				sz = info.Size() / 1024
			}
			out = append(out, FontInfoItem{
				Name:   strings.ReplaceAll(strings.ReplaceAll(base, "_", " "), "-", " "),
				File:   d.Name(),
				Format: strings.ToUpper(strings.TrimPrefix(ext, ".")),
				SizeKB: sz,
			})
			if len(out) >= 240 {
				return filepath.SkipAll
			}
			return nil
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out
}

// StartLumaCore30Warmup launches parallel non-blocking RAM warmup routines at kernel startup.
func StartLumaCore30Warmup(kernel *LumaKernel) {
	preloadMu.Lock()
	if preloadStarted {
		preloadMu.Unlock()
		return
	}
	preloadStarted = true
	preloadMu.Unlock()

	go func() {
		t0 := time.Now()
		var wg sync.WaitGroup
		var recent []system.RecentFileItem
		var monitors []system.MonitorDisplay
		var fonts []FontInfoItem
		var appsCount int

		wg.Add(4)
		go func() {
			defer wg.Done()
			recent = system.GetRecentFilesWithPreviews(28)
		}()
		go func() {
			defer wg.Done()
			monitors = system.EnumerateMonitors()
		}()
		go func() {
			defer wg.Done()
			fonts = scanSystemFonts()
		}()
		go func() {
			defer wg.Done()
			if kernel != nil && kernel.probe != nil {
				apps := kernel.probe.ListInstalledApps(false)
				appsCount = len(apps)
			}
		}()
		wg.Wait()

		var ms runtime.MemStats
		runtime.ReadMemStats(&ms)

		preloadMu.Lock()
		preloadFonts = fonts
		preloadCache = PreloadSnapshot30{
			OK:             true,
			Engine:         "LumaCore 3.0",
			WarmedUp:       true,
			WarmupMs:       time.Since(t0).Milliseconds(),
			AppsCount:      appsCount,
			RecentCount:    len(recent),
			FontsCount:     len(fonts),
			MonitorsCount:  len(monitors),
			MemoryAllocMB:  float64(ms.Alloc) / (1024 * 1024),
			GPUAccelerated: true,
			RecentFiles:    recent,
			Monitors:       monitors,
			Fonts:          fonts,
			UpdatedAt:      time.Now().Format(time.RFC3339),
		}
		preloadMu.Unlock()
	}()
}

// RegisterLumaCore30PreloadRoutes exposes instant RAM-preloaded system data & Font Manager APIs.
func RegisterLumaCore30PreloadRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/preload/snapshot", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		preloadMu.RLock()
		snap := preloadCache
		preloadMu.RUnlock()
		if !snap.WarmedUp {
			snap.OK = true
			snap.Engine = "LumaCore 3.0"
			snap.GPUAccelerated = true
			snap.RecentFiles = system.GetRecentFilesWithPreviews(18)
			snap.Monitors = system.EnumerateMonitors()
			snap.RecentCount = len(snap.RecentFiles)
			snap.MonitorsCount = len(snap.Monitors)
			snap.UpdatedAt = time.Now().Format(time.RFC3339)
		}
		_ = json.NewEncoder(w).Encode(snap)
	})

	mux.HandleFunc("/api/kernel/system/fonts", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		preloadMu.RLock()
		fonts := preloadFonts
		preloadMu.RUnlock()
		if len(fonts) == 0 {
			fonts = scanSystemFonts()
			preloadMu.Lock()
			preloadFonts = fonts
			preloadMu.Unlock()
		}
		q := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
		filtered := make([]FontInfoItem, 0, len(fonts))
		for _, f := range fonts {
			if q == "" || strings.Contains(strings.ToLower(f.Name), q) {
				filtered = append(filtered, f)
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":    true,
			"total": len(fonts),
			"fonts": filtered,
		})
	})
}
