package system

import (
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

// ==================== LUMA OS 2.0: EXPLORER "OPEN WITH..." & FILE ASSOCIATIONS ====================

type OpenWithAppOption struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	ExecPath    string `json:"exec_path"`
	Category    string `json:"category"`
	Recommended bool   `json:"recommended"`
}

// InstalledAppsLookupHook can be wired by internal/core to supply the full Windows installed apps list.
var InstalledAppsLookupHook func() []OpenWithAppOption

var (
	assocMu    sync.RWMutex
	assocCache map[string]string
)

func assocFilePath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "file_associations.json")
}

func loadAssocLocked() map[string]string {
	if assocCache != nil {
		return assocCache
	}
	assocCache = map[string]string{}
	if b, err := os.ReadFile(assocFilePath()); err == nil {
		_ = json.Unmarshal(b, &assocCache)
	}
	return assocCache
}

func saveAssocLocked() {
	if b, err := json.MarshalIndent(assocCache, "", "  "); err == nil {
		_ = os.WriteFile(assocFilePath(), b, 0o600)
	}
}

func builtinOpenWithCandidates(ext string) []OpenWithAppOption {
	ext = strings.ToLower(ext)
	list := []OpenWithAppOption{
		{ID: "luma_notes", Name: "Luma Notes & Canvas", ExecPath: "luma://notes", Category: "Luma OS", Recommended: ext == ".txt" || ext == ".md" || ext == ".png" || ext == ".jpg"},
		{ID: "luma_code", Name: "Luma Code Studio", ExecPath: "luma://code_studio", Category: "Luma OS", Recommended: ext == ".ts" || ext == ".tsx" || ext == ".js" || ext == ".go" || ext == ".py" || ext == ".json" || ext == ".html"},
		{ID: "luma_photo", Name: "Luma Photo Studio", ExecPath: "luma://photo_editor", Category: "Luma OS", Recommended: ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".webp" || ext == ".bmp"},
		{ID: "luma_office", Name: "Luma Office Studio", ExecPath: "luma://office", Category: "Luma OS", Recommended: ext == ".doc" || ext == ".docx" || ext == ".xls" || ext == ".xlsx" || ext == ".ppt" || ext == ".pptx"},
		{ID: "luma_cut", Name: "Luma Cut Studio", ExecPath: "luma://cut_studio", Category: "Luma OS", Recommended: ext == ".mp4" || ext == ".webm" || ext == ".mkv" || ext == ".mov"},
	}
	if runtime.GOOS == "windows" {
		list = append(list,
			OpenWithAppOption{ID: "win_notepad", Name: "Блокнот Windows (Notepad)", ExecPath: "notepad.exe", Category: "Windows", Recommended: ext == ".txt" || ext == ".log" || ext == ".ini"},
			OpenWithAppOption{ID: "win_mspaint", Name: "Paint (Windows)", ExecPath: "mspaint.exe", Category: "Windows", Recommended: ext == ".png" || ext == ".jpg" || ext == ".bmp"},
			OpenWithAppOption{ID: "win_explorer", Name: "Проводник / Приложение по умолчанию", ExecPath: "explorer.exe", Category: "Windows", Recommended: true},
		)
	}
	if InstalledAppsLookupHook != nil {
		installed := InstalledAppsLookupHook()
		seen := map[string]bool{}
		for _, it := range list {
			seen[strings.ToLower(it.Name)] = true
		}
		for _, app := range installed {
			k := strings.ToLower(app.Name)
			if seen[k] || app.ExecPath == "" {
				continue
			}
			seen[k] = true
			list = append(list, app)
			if len(list) >= 48 {
				break
			}
		}
	}
	return list
}

func launchWithHandler(filePath, execPath string) error {
	if strings.HasPrefix(execPath, "luma://") {
		return nil // handled inside Luma OS UI window
	}
	if runtime.GOOS == "windows" {
		if strings.EqualFold(execPath, "explorer.exe") || execPath == "" {
			cmd := exec.Command("cmd.exe", "/c", "start", "", filePath)
			hideCmdWindow(cmd)
			return cmd.Start()
		}
		cmd := exec.Command(execPath, filePath)
		hideCmdWindow(cmd)
		return cmd.Start()
	}
	if execPath == "" {
		return exec.Command("xdg-open", filePath).Start()
	}
	return exec.Command(execPath, filePath).Start()
}

// RegisterExplorerOpenWithRoutes mounts GET/POST /api/kernel/explorer/open-with.
func RegisterExplorerOpenWithRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/explorer/open-with", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			filePath := strings.TrimSpace(r.URL.Query().Get("path"))
			ext := strings.ToLower(filepath.Ext(filePath))
			if ext == "" {
				ext = strings.ToLower(strings.TrimSpace(r.URL.Query().Get("ext")))
			}
			assocMu.Lock()
			savedDefault := loadAssocLocked()[ext]
			assocMu.Unlock()
			apps := builtinOpenWithCandidates(ext)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":            true,
				"ext":           ext,
				"saved_default": savedDefault,
				"apps":          apps,
			})
			return
		}
		if r.Method == http.MethodPost {
			var req struct {
				FilePath string `json:"file_path"`
				ExecPath string `json:"exec_path"`
				AppName  string `json:"app_name"`
				Remember bool   `json:"remember"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			ext := strings.ToLower(filepath.Ext(req.FilePath))
			if req.Remember && ext != "" && req.ExecPath != "" {
				assocMu.Lock()
				m := loadAssocLocked()
				m[ext] = req.ExecPath
				saveAssocLocked()
				assocMu.Unlock()
			}
			if !strings.HasPrefix(req.ExecPath, "luma://") && req.FilePath != "" {
				_ = launchWithHandler(req.FilePath, req.ExecPath)
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":       true,
				"ext":      ext,
				"remember": req.Remember,
				"exec":     req.ExecPath,
			})
			return
		}
		w.WriteHeader(http.StatusMethodNotAllowed)
	})
}
