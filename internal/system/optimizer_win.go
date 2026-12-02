//go:build windows

package system

import (
	"syscall"
	"unsafe"
)

// ==================== LUMA OS 1.8.4: WINDOWS NATIVE WORKING-SET RAM TRIMMER & FAST DNS FLUSH ====================

var (
	optKernel32DLL               = syscall.NewLazyDLL("kernel32.dll")
	procOptGetCurrentProcess     = optKernel32DLL.NewProc("GetCurrentProcess")
	procOptSetPriorityClass      = optKernel32DLL.NewProc("SetPriorityClass")
	procOptK32EmptyWorkingSet    = optKernel32DLL.NewProc("K32EmptyWorkingSet")
	procOptK32GetProcMemInfo     = optKernel32DLL.NewProc("K32GetProcessMemoryInfo")
	procOptCreateToolhelp32      = optKernel32DLL.NewProc("CreateToolhelp32Snapshot")
	procOptProcess32FirstW       = optKernel32DLL.NewProc("Process32FirstW")
	procOptProcess32NextW        = optKernel32DLL.NewProc("Process32NextW")
	procOptOpenProcess           = optKernel32DLL.NewProc("OpenProcess")
	procOptCloseHandle           = optKernel32DLL.NewProc("CloseHandle")

	optDnsapiDLL                 = syscall.NewLazyDLL("dnsapi.dll")
	procOptDnsFlushResolverCache = optDnsapiDLL.NewProc("DnsFlushResolverCache")
	procOptGetFg                 = sysUser32DLL.NewProc("GetForegroundWindow")
	procOptGetWinPID             = sysUser32DLL.NewProc("GetWindowThreadProcessId")
)

type optProcMemCounters struct {
	CB                         uint32
	PageFaultCount             uint32
	PeakWorkingSetSize         uintptr
	WorkingSetSize             uintptr
	QuotaPeakPagedPoolUsage    uintptr
	QuotaPagedPoolUsage        uintptr
	QuotaPeakNonPagedPoolUsage uintptr
	QuotaNonPagedPoolUsage     uintptr
	PagefileUsage              uintptr
	PeakPagefileUsage          uintptr
}

func readLivePhysicalRAMGBNative(snapFn HostSnapshotFunc) (totalGB float64, usedGB float64) {
	var ms vmemWinMemStatusEx
	ms.Length = uint32(unsafe.Sizeof(ms))
	if r, _, _ := procVMemGlobalMemStatEx.Call(uintptr(unsafe.Pointer(&ms))); r != 0 && ms.TotalPhys > 0 {
		totalGB = float64(ms.TotalPhys) / (1024.0 * 1024.0 * 1024.0)
		usedGB = float64(ms.TotalPhys-ms.AvailPhys) / (1024.0 * 1024.0 * 1024.0)
		return totalGB, usedGB
	}
	if snapFn != nil {
		s := snapFn()
		return s.RAMTotalGB, s.RAMUsedGB
	}
	return 16.0, 6.0
}

func trimSelfWorkingSetNative() {
	// Intentionally a safe no-op: Go runtime's debug.FreeOSMemory() already returns unused heap spans
	// via VirtualFree(MEM_DECOMMIT) without forcing destructive K32EmptyWorkingSet page-fault storms!
}

// isSkipTrimProcess184 kept for backwards compatibility; Luma OS 2.0.0 NEVER evicts working sets of external Windows processes.
func isSkipTrimProcess184(exeLow string) bool {
	return true
}

// trimWorkingSetsNative safely releases only Luma OS's own Go heap memory (handled via runtime.GC + debug.FreeOSMemory)
// and NEVER calls K32EmptyWorkingSet on third-party Windows apps (prevents memory-read & out-of-memory crashes across browsers, games, and messengers).
func trimWorkingSetsNative(includeApps bool) (trimmedCount int, approxFreedMB int) {
	_ = includeApps
	return 0, 0
}

func flushDNSCacheFastNative() bool {
	if err := optDnsapiDLL.Load(); err == nil {
		if r, _, _ := procOptDnsFlushResolverCache.Call(); r != 0 {
			return true
		}
	}
	return false
}

func applyProcessOptimizationModeNative(mode string) {
	const (
		normalPriorityClass      = uintptr(0x00000020)
		aboveNormalPriorityClass = uintptr(0x00008000)
		belowNormalPriorityClass = uintptr(0x00004000)
	)
	hSelf, _, _ := procOptGetCurrentProcess.Call()
	if hSelf == 0 {
		return
	}
	switch mode {
	case "turbo":
		_, _, _ = procOptSetPriorityClass.Call(hSelf, aboveNormalPriorityClass)
	case "eco":
		_, _, _ = procOptSetPriorityClass.Call(hSelf, belowNormalPriorityClass)
	default:
		_, _, _ = procOptSetPriorityClass.Call(hSelf, normalPriorityClass)
	}
}
