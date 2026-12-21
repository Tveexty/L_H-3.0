//go:build !windows

package core

import (
	"os"
	"strings"
)

func isCircleXNativePanelVisible() bool {
	return false
}

func notifyRustIslandTempHide(_ bool) {}

func captureBehindLumaWindow() (string, int, int, error) {
	return captureFullScreenPNG()
}

func handleCircleXNativePanelAction(action, targetURL string, _, _, _, _ int) map[string]interface{} {
	return map[string]interface{}{
		"ok":        true,
		"supported": false,
		"open":      false,
		"action":    action,
		"url":       targetURL,
	}
}

func closeCircleXNativePanel() {}

func resolveLumaHostExe() (string, error) {
	if host := strings.TrimSpace(os.Getenv("LUMA_HOST_EXE")); host != "" {
		if st, err := os.Stat(host); err == nil && !st.IsDir() {
			return host, nil
		}
	}
	return os.Executable()
}
