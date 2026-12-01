//go:build !windows

package system

import "fmt"

func getHardwareBrightnessNative() (int, string, bool) {
	hwDispMu.RLock()
	defer hwDispMu.RUnlock()
	return hwDispState.Brightness, "simulated", false
}

func setHardwareBrightnessNative(pct int) (string, bool, string) {
	return "simulated", true, fmt.Sprintf("Яркость устройства установлена на %d%%", pct)
}

func applyHardwareGammaNative(warmth int, profile string, ebook bool) (bool, string) {
	return true, fmt.Sprintf("Профиль экрана: %s (теплота %d%%)", profile, warmth)
}

func getDisplayRefreshRatesNative() (int, []int) {
	return 60, []int{60, 120}
}

func setDisplayRefreshRateNative(targetHz int) (bool, string, int) {
	if targetHz <= 0 {
		targetHz = 120
	}
	return true, fmt.Sprintf("Частота обновления: %d Гц", targetHz), targetHz
}

func setDisplayKeepAwakeNative(active bool) bool {
	return true
}
