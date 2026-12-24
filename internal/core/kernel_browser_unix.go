//go:build !windows

package core

import (
	"fmt"
	"os"
	"path/filepath"
)

func isLumaBrowserNativeSupported() bool {
	return false
}

func isLumaBrowserNativeVisible() bool {
	return false
}

func findStandaloneLumaBrowserExe() string {
	candidates := []string{
		"LumaBrowser.exe",
		filepath.Join("apps", "luma_browser", "LumaBrowser.exe"),
	}
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		candidates = append([]string{
			filepath.Join(dir, "LumaBrowser.exe"),
			filepath.Join(dir, "apps", "luma_browser", "LumaBrowser.exe"),
		}, candidates...)
	}
	for _, p := range candidates {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			if abs, err := filepath.Abs(p); err == nil {
				return abs
			}
			return p
		}
	}
	return ""
}

func standaloneLumaBrowserInstallTarget() string {
	if dir, err := os.UserConfigDir(); err == nil && dir != "" {
		return filepath.Join(dir, "LumaBrowser", "LumaBrowser.exe")
	}
	return filepath.Join(os.TempDir(), "LumaBrowser", "LumaBrowser.exe")
}

func launchStandaloneLumaBrowser(targetURL string, openImport bool, private ...bool) (int, string, bool, error) {
	return 0, findStandaloneLumaBrowserExe(), false, fmt.Errorf("отдельное окно LumaBrowser.exe запускается на Windows")
}

func handleLumaBrowserNativeAction(action, targetURL string, adShield bool, x, y, w, h int) map[string]interface{} {
	return map[string]interface{}{
		"ok":        false,
		"supported": false,
		"open":      false,
		"url":       targetURL,
		"ad_shield": adShield,
		"detail":    "Нативный движок Chromium WebView2 доступен на Windows",
	}
}

func closeLumaBrowserNativeWindow() {}
