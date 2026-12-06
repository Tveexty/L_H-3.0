package system

import (
	"encoding/json"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// RegisterSettingsBackupRoutes exposes full export & import of all persisted Luma OS kernel JSON configs
// stored under %APPDATA%/LumaOS (excluding WebView2 browser cache, DPAPI hardware biometrics, and binary backups).
func RegisterSettingsBackupRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/settings/backup", handleSettingsBackup)
}

func lumaConfigRootDir() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || strings.TrimSpace(cfgDir) == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o755)
	return dir
}

func isAllowedBackupRelPath(rel string) bool {
	clean := filepath.ToSlash(filepath.Clean(strings.TrimSpace(rel)))
	if clean == "" || clean == "." || strings.HasPrefix(clean, "/") || strings.HasPrefix(clean, "..") || strings.Contains(clean, "/../") {
		return false
	}
	low := strings.ToLower(clean)
	if !strings.HasSuffix(low, ".json") {
		return false
	}
	// Never export or overwrite browser profile, binary rollback archives, or hardware-bound DPAPI secrets
	forbiddenPrefixes := []string{
		"webview2/",
		"backups/",
		"uninstaller_backups/",
		"rollback/",
		"faceid",
		"vault",
		"clipboard_cache",
	}
	for _, p := range forbiddenPrefixes {
		if strings.HasPrefix(low, p) || strings.Contains(low, "/"+p) {
			return false
		}
	}
	return true
}

func categorizeKernelConfigFile(rel string) string {
	low := strings.ToLower(filepath.ToSlash(rel))
	switch {
	case strings.Contains(low, "wallpaper"):
		return "appearance"
	case strings.Contains(low, "shell") || strings.Contains(low, "monitor") || strings.Contains(low, "hotkey") || strings.Contains(low, "touchpad") || strings.Contains(low, "snap") || strings.Contains(low, "watchdog") || strings.Contains(low, "vmem"):
		return "system"
	case strings.Contains(low, "broadcast") || strings.Contains(low, "app_store") || strings.Contains(low, "notes") || strings.Contains(low, "ai") || strings.Contains(low, "gamepad") || strings.Contains(low, "vpn") || strings.Contains(low, "connect"):
		return "apps"
	default:
		return "desktop"
	}
}

func handleSettingsBackup(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	root := lumaConfigRootDir()

	if r.Method == http.MethodGet {
		files := map[string]json.RawMessage{}
		fileList := make([]string, 0, 16)

		_ = filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			rel, relErr := filepath.Rel(root, p)
			if relErr != nil || rel == "." {
				return nil
			}
			relSlash := filepath.ToSlash(rel)
			low := strings.ToLower(relSlash)

			if d.IsDir() {
				if low == "webview2" || low == "backups" || low == "uninstaller_backups" || low == "rollback" || strings.HasPrefix(low, "faceid") {
					return filepath.SkipDir
				}
				return nil
			}
			if !isAllowedBackupRelPath(relSlash) {
				return nil
			}
			info, statErr := d.Info()
			if statErr != nil || info.Size() == 0 || info.Size() > 2*1024*1024 {
				return nil
			}
			raw, readErr := os.ReadFile(p)
			if readErr != nil || !json.Valid(raw) {
				return nil
			}
			files[relSlash] = json.RawMessage(raw)
			fileList = append(fileList, relSlash)
			return nil
		})

		sort.Strings(fileList)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":           true,
			"schema":       "luma_os_full_settings_v2",
			"exported_at":  time.Now().UTC().Format(time.RFC3339),
			"config_dir":   root,
			"file_count":   len(files),
			"file_names":   fileList,
			"kernel_files": files,
		})
		return
	}

	if r.Method == http.MethodPost {
		var payload struct {
			KernelFiles map[string]json.RawMessage `json:"kernel_files"`
			Categories  map[string]bool            `json:"categories"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024*1024)).Decode(&payload); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": "Неверный формат файла настроек: " + err.Error()})
			return
		}

		restored := make([]string, 0, len(payload.KernelFiles))
		hasCatFilter := len(payload.Categories) > 0

		for rel, raw := range payload.KernelFiles {
			if !isAllowedBackupRelPath(rel) || len(raw) == 0 || len(raw) > 2*1024*1024 || !json.Valid(raw) {
				continue
			}
			if hasCatFilter {
				cat := categorizeKernelConfigFile(rel)
				if enabled, ok := payload.Categories[cat]; ok && !enabled {
					continue
				}
			}
			dst := filepath.Join(root, filepath.FromSlash(rel))
			// Extra containment check
			absRoot, err1 := filepath.Abs(root)
			absDst, err2 := filepath.Abs(dst)
			if err1 != nil || err2 != nil || !strings.HasPrefix(absDst, absRoot+string(os.PathSeparator)) {
				continue
			}
			_ = os.MkdirAll(filepath.Dir(dst), 0o755)
			// Keep automatic .bak copy of previous config before overwriting
			if prev, errRead := os.ReadFile(dst); errRead == nil && len(prev) > 0 {
				_ = os.WriteFile(dst+".bak", prev, 0o600)
			}
			if errWrite := os.WriteFile(dst, raw, 0o644); errWrite == nil {
				restored = append(restored, rel)
			}
		}

		sort.Strings(restored)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":             true,
			"restored_count": len(restored),
			"restored_files": restored,
		})
		return
	}

	w.WriteHeader(http.StatusMethodNotAllowed)
}
