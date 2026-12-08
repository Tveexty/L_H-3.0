//go:build !windows

package core

// Unix/Linux stubs for Dynamic Island 2.0 OS-native providers & Zero-Flicker Overlay.

func fetchWindowsGSMTCThumbnailOS() []byte {
	return nil
}

func detectFullscreenGameOS() bool {
	return false
}

func listRemovableDriveLettersOS() []string {
	return nil
}

func syncIslandV2NativeOverlayOS(_ IslandV2Config, _ IslandV2OverlaySync) bool {
	return false
}

func hideIslandV2NativeOverlayTempOS(_ bool) {}

func isIslandV2NativeOverlayActiveOS() bool {
	return false
}
