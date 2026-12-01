//go:build windows

package system

import (
	"os"
	"strings"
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
	hSelf, _, _ := procOptGetCurrentProcess.Call()
	if hSelf != 0 {
		_, _, _ = procOptK32EmptyWorkingSet.Call(hSelf)
	}
}

// isSkipTrimProcess184 skips critical kernel/audio/display/messenger/browser/Qt processes so Telegram, browsers & games NEVER crash or stutter.
func isSkipTrimProcess184(exeLow string) bool {
	switch exeLow {
	case "", "system", "registry", "smss.exe", "csrss.exe", "wininit.exe", "services.exe",
		"lsass.exe", "winlogon.exe", "dwm.exe", "audiodg.exe", "fontdrvhost.exe", "sihost.exe",
		"ntoskrnl.exe", "memcompression", "explorer.exe", "shellexperiencehost.exe",
		// Protect messengers, Qt/ANGLE apps, browsers, and launchers from working-set eviction crashes
		"telegram.exe", "ayugram.exe", "kotatogram.exe", "unigram.exe",
		"discord.exe", "whatsapp.exe", "viber.exe", "slack.exe", "teams.exe",
		"steam.exe", "steamwebhelper.exe", "epicgameslauncher.exe",
		"chrome.exe", "msedge.exe", "msedgewebview2.exe", "firefox.exe", "opera.exe", "brave.exe", "browser.exe",
		"code.exe", "obs64.exe", "spotify.exe", "vlc.exe":
		return true
	}
	if strings.HasPrefix(exeLow, "lumaos_") || strings.Contains(exeLow, "telegram") {
		return true
	}
	return false
}

// trimWorkingSetsNative safely trims cold pages from Luma OS and background user processes via Win32 K32EmptyWorkingSet.
func trimWorkingSetsNative(includeApps bool) (trimmedCount int, approxFreedMB int) {
	// Identify current foreground window PID so active game/app is NEVER touched!
	var fgPID uint32
	if fg, _, _ := procOptGetFg.Call(); fg != 0 {
		_, _, _ = procOptGetWinPID.Call(fg, uintptr(unsafe.Pointer(&fgPID)))
	}
	selfPID := uint32(os.Getpid())

	// Always trim Luma OS's own idle pages first
	hSelf, _, _ := procOptGetCurrentProcess.Call()
	var freedBytes uint64
	if hSelf != 0 {
		var before, after optProcMemCounters
		before.CB = uint32(unsafe.Sizeof(before))
		after.CB = uint32(unsafe.Sizeof(after))
		_, _, _ = procOptK32GetProcMemInfo.Call(hSelf, uintptr(unsafe.Pointer(&before)), uintptr(before.CB))
		if ok, _, _ := procOptK32EmptyWorkingSet.Call(hSelf); ok != 0 {
			trimmedCount++
			_, _, _ = procOptK32GetProcMemInfo.Call(hSelf, uintptr(unsafe.Pointer(&after)), uintptr(after.CB))
			if before.WorkingSetSize > after.WorkingSetSize {
				freedBytes += uint64(before.WorkingSetSize - after.WorkingSetSize)
			}
		}
	}

	if !includeApps {
		return trimmedCount, int(freedBytes / (1024 * 1024))
	}

	const (
		snapProcess               = uintptr(0x00000002)
		processQueryLimitedInfo   = uintptr(0x1000)
		processSetQuota           = uintptr(0x0100)
	)
	hSnap, _, _ := procOptCreateToolhelp32.Call(snapProcess, 0)
	if hSnap == 0 || hSnap == ^uintptr(0) {
		return trimmedCount, int(freedBytes / (1024 * 1024))
	}
	defer procOptCloseHandle.Call(hSnap)

	type optWinProcessEntry32W struct {
		Size              uint32
		Usage             uint32
		ProcessID         uint32
		DefaultHeapID     uintptr
		ModuleID          uint32
		Threads           uint32
		ParentProcessID   uint32
		PriorityClassBase int32
		Flags             uint32
		ExeFile           [260]uint16
	}
	var pe optWinProcessEntry32W
	pe.Size = uint32(unsafe.Sizeof(pe))
	r, _, _ := procOptProcess32FirstW.Call(hSnap, uintptr(unsafe.Pointer(&pe)))
	for r != 0 {
		pid := pe.ProcessID
		exe := strings.ToLower(strings.TrimSpace(syscall.UTF16ToString(pe.ExeFile[:])))
		if pid > 4 && pid != selfPID && pid != fgPID && !isSkipTrimProcess184(exe) {
			hProc, _, _ := procOptOpenProcess.Call(processQueryLimitedInfo|processSetQuota, 0, uintptr(pid))
			if hProc != 0 {
				var before, after optProcMemCounters
				before.CB = uint32(unsafe.Sizeof(before))
				after.CB = uint32(unsafe.Sizeof(after))
				_, _, _ = procOptK32GetProcMemInfo.Call(hProc, uintptr(unsafe.Pointer(&before)), uintptr(before.CB))
				// Only trim background processes holding > 25 MB working set
				if before.WorkingSetSize > 25*1024*1024 {
					if ok, _, _ := procOptK32EmptyWorkingSet.Call(hProc); ok != 0 {
						trimmedCount++
						_, _, _ = procOptK32GetProcMemInfo.Call(hProc, uintptr(unsafe.Pointer(&after)), uintptr(after.CB))
						if before.WorkingSetSize > after.WorkingSetSize {
							freedBytes += uint64(before.WorkingSetSize - after.WorkingSetSize)
						}
					}
				}
				procOptCloseHandle.Call(hProc)
			}
		}
		r, _, _ = procOptProcess32NextW.Call(hSnap, uintptr(unsafe.Pointer(&pe)))
	}

	return trimmedCount, int(freedBytes / (1024 * 1024))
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
