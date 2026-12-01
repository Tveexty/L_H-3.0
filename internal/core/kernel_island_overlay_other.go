//go:build !windows

package core

func startNativeIslandOverlayEngine() {}

func stopNativeIslandOverlayEngine() {}

func applyNativeIslandOverlayConfig(_ IslandOverlayConfig) {}

func notifyNativeIslandOverlayRedraw() {}

func isNativeIslandOverlayActive() bool {
	return false
}
