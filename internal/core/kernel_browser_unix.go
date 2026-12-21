//go:build !windows

package core

func isLumaBrowserNativeSupported() bool {
	return false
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
