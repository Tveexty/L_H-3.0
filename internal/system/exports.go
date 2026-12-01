package system

import "net/http"

// Public package facade for internal/core and internal/ui_bridge.

func RegisterEthernetRoutes(mux *http.ServeMux) { registerEthernet183Routes(mux) }
func RegisterMiracastRoutes(mux *http.ServeMux) { registerMiracast174Routes(mux) }
func RegisterLockRoutes(mux *http.ServeMux)     { registerLock181Routes(mux) }

func IsWinLToLumaEnabled() bool            { return isWinLToLumaEnabled() }
func CleanupWinLockPolicy()                { cleanupWinLockPolicy() }
func TriggerNativeWindowsLockTemporarily() { triggerNativeWindowsLockTemporarily() }

func GetGamepadStudioSnapshot() map[string]interface{} { return getGamepadStudioSnapshot() }
func UpsertGamepadProfile(p GamepadProfile, activate bool) map[string]interface{} {
	return upsertGamepadProfile(p, activate)
}
func DeleteGamepadProfile(id string) map[string]interface{} { return deleteGamepadProfile(id) }
func SelectGamepadProfile(id string) map[string]interface{} { return selectGamepadProfile(id) }
func ApplyNativeGamepadLightbar(index int, r, g, b uint8, brightness int) map[string]interface{} {
	return applyNativeGamepadLightbar(index, r, g, b, brightness)
}
func ApplyNativeGamepadRumble(index int, left, right uint8, durationMs int) map[string]interface{} {
	return applyNativeGamepadRumble(index, left, right, durationMs)
}
func SetGamepadEmulationMode(enabled bool) map[string]interface{} {
	return setGamepadEmulationMode(enabled)
}
func ParseHexRGB(hexStr string) (uint8, uint8, uint8) { return parseHexRGB(hexStr) }

func SetWindowsTouchpadGesturesDisabled(disable bool) { setWindowsTouchpadGesturesDisabled(disable) }
func RestoreWindowsTouchpadGestures()                 { restoreWindowsTouchpadGestures() }
func IsWindowsTouchpadGesturesDisabled() bool         { return isWindowsTouchpadGesturesDisabled() }

func GetVirtualMemoryStatus(snapFn HostSnapshotFunc, force bool) VMemStatusResponse {
	return getVirtualMemoryStatus(snapFn, force)
}
func ConfigureVirtualMemory(req VMemConfigureRequest, snapFn HostSnapshotFunc) map[string]interface{} {
	return configureVirtualMemory(req, snapFn)
}

func InitKernelOptimizer(snapFn HostSnapshotFunc) { initKernelOptimizer184(snapFn) }
func RunSystemOptimization(req SystemOptimizeRequest184, snapFn HostSnapshotFunc) SystemOptimizeResult184 {
	return runSystemOptimization184(req, snapFn)
}
func RegisterOptimizerRoutes(mux *http.ServeMux, snapFn HostSnapshotFunc) {
	registerOptimizer184Routes(mux, snapFn)
}
func WrapWithTurboGzip(next http.Handler) http.Handler { return wrapWithTurboGzip184(next) }
