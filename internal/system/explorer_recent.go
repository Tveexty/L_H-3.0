package system

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/draw"
	"image/jpeg"
	_ "image/gif"
	_ "image/png"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// ==================== LUMA OS 2.0: EXPLORER RECENT FILES WITH THUMBNAILS ====================
// Properly scans user folders (Desktop, Documents, Downloads, Pictures, Videos, Music),
// sorts accurately by ModTime descending, and builds lightweight JPEG thumbnails for images.

type RecentFileItem struct {
	Name        string `json:"name"`
	Path        string `json:"path"`
	Ext         string `json:"ext"`
	Kind        string `json:"kind"` // image | video | audio | document | code | archive | other
	Size        int64  `json:"size"`
	ModTimeUnix int64  `json:"mod_time_unix"`
	TimeLabel   string `json:"time_label"` // "Сегодня 18:07" / "Вчера 14:20" / "10.02.2026"
	Thumbnail   string `json:"thumbnail,omitempty"`
	Folder      string `json:"folder"`
}

func classifyRecentKind(ext string) string {
	switch strings.ToLower(ext) {
	case ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp":
		return "image"
	case ".mp4", ".webm", ".mkv", ".avi", ".mov", ".wmv":
		return "video"
	case ".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac":
		return "audio"
	case ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md", ".rtf":
		return "document"
	case ".go", ".ts", ".tsx", ".js", ".jsx", ".py", ".rs", ".cpp", ".c", ".h", ".json", ".html", ".css":
		return "code"
	case ".zip", ".rar", ".7z", ".tar", ".gz":
		return "archive"
	default:
		return "other"
	}
}

func formatRecentTimeRu(t time.Time) string {
	now := time.Now()
	y1, m1, d1 := now.Date()
	y2, m2, d2 := t.Date()
	if y1 == y2 && m1 == m2 && d1 == d2 {
		return "Сегодня " + t.Format("15:04")
	}
	yest := now.AddDate(0, 0, -1)
	yy, ym, yd := yest.Date()
	if yy == y2 && ym == m2 && yd == d2 {
		return "Вчера " + t.Format("15:04")
	}
	return t.Format("02.01.2006")
}

func generateFastImageThumb(fullPath string) string {
	info, err := os.Stat(fullPath)
	if err != nil || info.Size() <= 0 || info.Size() > 14*1024*1024 {
		return ""
	}
	f, err := os.Open(fullPath)
	if err != nil {
		return ""
	}
	defer f.Close()
	img, _, err := image.Decode(f)
	if err != nil {
		return ""
	}
	b := img.Bounds()
	sw, sh := b.Dx(), b.Dy()
	if sw <= 0 || sh <= 0 {
		return ""
	}
	const maxW, maxH = 220, 132
	tw, th := sw, sh
	if tw > maxW {
		th = th * maxW / tw
		tw = maxW
	}
	if th > maxH {
		tw = tw * maxH / th
		th = maxH
	}
	if tw < 1 {
		tw = 1
	}
	if th < 1 {
		th = 1
	}
	dst := image.NewRGBA(image.Rect(0, 0, tw, th))
	for y := 0; y < th; y++ {
		sy := b.Min.Y + (y * sh / th)
		for x := 0; x < tw; x++ {
			sx := b.Min.X + (x * sw / tw)
			dst.Set(x, y, img.At(sx, sy))
		}
	}
	_ = draw.Src
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 72}); err != nil {
		return ""
	}
	return "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())
}

// GetRecentFilesWithPreviews returns recent user files sorted by modification time descending.
func GetRecentFilesWithPreviews(limit int) []RecentFileItem {
	if limit <= 0 || limit > 80 {
		limit = 24
	}
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return []RecentFileItem{}
	}
	roots := []struct {
		dir   string
		label string
	}{
		{filepath.Join(home, "Desktop"), "Рабочий стол"},
		{filepath.Join(home, "Downloads"), "Загрузки"},
		{filepath.Join(home, "Documents"), "Документы"},
		{filepath.Join(home, "Pictures"), "Изображения"},
		{filepath.Join(home, "Videos"), "Видео"},
		{filepath.Join(home, "Music"), "Музыка"},
	}

	collected := make([]RecentFileItem, 0, 64)
	seen := make(map[string]bool)
	for _, rt := range roots {
		entries, err := os.ReadDir(rt.dir)
		if err != nil {
			continue
		}
		for _, e := range entries {
			if e.IsDir() {
				continue
			}
			name := e.Name()
			lowName := strings.ToLower(name)
			if strings.HasPrefix(name, ".") || strings.EqualFold(name, "desktop.ini") || strings.EqualFold(name, "thumbs.db") ||
				strings.HasSuffix(lowName, ".tdownload") || strings.HasSuffix(lowName, ".part") ||
				strings.HasSuffix(lowName, ".tmp") || strings.HasSuffix(lowName, ".crdownload") ||
				strings.HasSuffix(lowName, ".opdownload") || strings.HasSuffix(lowName, ".download") {
				continue
			}
			full := filepath.Join(rt.dir, name)
			if seen[full] {
				continue
			}
			seen[full] = true
			info, err2 := e.Info()
			if err2 != nil {
				continue
			}
			ext := strings.ToLower(filepath.Ext(name))
			collected = append(collected, RecentFileItem{
				Name:        name,
				Path:        full,
				Ext:         ext,
				Kind:        classifyRecentKind(ext),
				Size:        info.Size(),
				ModTimeUnix: info.ModTime().Unix(),
				TimeLabel:   formatRecentTimeRu(info.ModTime()),
				Folder:      rt.label,
			})
		}
	}

	sort.Slice(collected, func(i, j int) bool {
		return collected[i].ModTimeUnix > collected[j].ModTimeUnix
	})
	if len(collected) > limit {
		collected = collected[:limit]
	}

	// Generate real thumbnails for top image files (skip files modified in last 3s to avoid locking active Telegram/browser downloads!)
	thumbs := 0
	nowUnix := time.Now().Unix()
	for i := range collected {
		if collected[i].Kind == "image" && thumbs < 10 && nowUnix-collected[i].ModTimeUnix >= 3 {
			ext := collected[i].Ext
			if ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".gif" {
				if th := generateFastImageThumb(collected[i].Path); th != "" {
					collected[i].Thumbnail = th
					thumbs++
				}
			}
		}
	}
	return collected
}

// RegisterExplorerRecentRoutes mounts /api/kernel/explorer/recent.
func RegisterExplorerRecentRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/explorer/recent", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		limit := 24
		if rawLim := r.URL.Query().Get("limit"); rawLim != "" {
			var parsed int
			if _, err := fmt.Sscanf(rawLim, "%d", &parsed); err == nil && parsed > 0 {
				limit = parsed
			}
		}
		items := GetRecentFilesWithPreviews(limit)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":    true,
			"count": len(items),
			"files": items,
		})
	})
}
