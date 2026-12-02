//go:build windows

package system

import (
	"fmt"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var (
	privModKernel32        = syscall.NewLazyDLL("kernel32.dll")
	privModWinmm           = syscall.NewLazyDLL("winmm.dll")
	privProcGetTickCount64 = privModKernel32.NewProc("GetTickCount64")
	privProcWaveInNumDevs  = privModWinmm.NewProc("waveInGetNumDevs")
	privProcWaveInDevCapsW = privModWinmm.NewProc("waveInGetDevCapsW")
)

type waveInCapsW struct {
	Mid           uint16
	Pid           uint16
	DriverVersion uint32
	Pname         [32]uint16
	Formats       uint32
	Channels      uint16
	Reserved1     uint16
}

// windowsFiletimeNow returns current UTC time in Windows FILETIME ticks (100-ns intervals since 1601-01-01).
func windowsFiletimeNow() uint64 {
	const epochDiffSec = 11644473600
	now := time.Now().UTC()
	return uint64(now.Unix()+epochDiffSec)*10000000 + uint64(now.Nanosecond()/100)
}

func windowsBootFiletime() uint64 {
	nowFT := windowsFiletimeNow()
	ms, _, _ := privProcGetTickCount64.Call()
	uptimeTicks := uint64(ms) * 10000
	if nowFT > uptimeTicks {
		return nowFT - uptimeTicks
	}
	return 0
}

// snapshotRunningProcs returns map[lowercase_exe]pid using pure Win32 CreateToolhelp32Snapshot (~0.4ms).
func snapshotRunningProcs() map[string]uint32 {
	out := make(map[string]uint32, 128)
	snap, err := syscall.CreateToolhelp32Snapshot(syscall.TH32CS_SNAPPROCESS, 0)
	if err != nil || snap == 0 {
		return out
	}
	defer syscall.CloseHandle(snap)

	var pe syscall.ProcessEntry32
	pe.Size = uint32(unsafe.Sizeof(pe))
	if err := syscall.Process32First(snap, &pe); err != nil {
		return out
	}
	for {
		exe := strings.ToLower(strings.TrimSpace(syscall.UTF16ToString(pe.ExeFile[:])))
		if exe != "" {
			if _, exists := out[exe]; !exists {
				out[exe] = pe.ProcessID
			}
		}
		if err := syscall.Process32Next(snap, &pe); err != nil {
			break
		}
	}
	return out
}

func enumerateAudioInputDevices() []string {
	n, _, _ := privProcWaveInNumDevs.Call()
	count := int(n)
	if count <= 0 || count > 32 {
		return []string{}
	}
	out := make([]string, 0, count)
	seen := make(map[string]bool)
	for i := 0; i < count; i++ {
		var caps waveInCapsW
		r, _, _ := privProcWaveInDevCapsW.Call(uintptr(i), uintptr(unsafe.Pointer(&caps)), unsafe.Sizeof(caps))
		if r == 0 {
			name := strings.TrimSpace(syscall.UTF16ToString(caps.Pname[:]))
			if name != "" && !seen[name] {
				seen[name] = true
				out = append(out, name)
			}
		}
	}
	return out
}

// detectPrivacySensorsNative inspects Windows ConsentStore for microphone, webcam, and location,
// strictly cross-checking NonPackaged Win32 executables against currently running PIDs & current boot time
// so stale/crashed apps NEVER show a false-positive microphone icon!
func detectPrivacySensorsNative() (mic SensorChannelState, cam SensorChannelState, loc SensorChannelState) {
	running := snapshotRunningProcs()
	nowFT := windowsFiletimeNow()
	bootFT := windowsBootFiletime()

	scanCategory := func(cat string, ignoreSelf bool) []SensorAppUsage {
		basePath := `SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\` + cat
		apps := make([]SensorAppUsage, 0, 4)
		seen := make(map[string]bool)

		scanSub := func(subPath string, nonPackaged bool) {
			sk, err := syscall.UTF16PtrFromString(subPath)
			if err != nil {
				return
			}
			var hKey syscall.Handle
			if syscall.RegOpenKeyEx(syscall.HKEY_CURRENT_USER, sk, 0, syscall.KEY_READ, &hKey) != nil {
				return
			}
			defer syscall.RegCloseKey(hKey)

			for idx := uint32(0); idx < 256; idx++ {
				var nameBuf [256]uint16
				nameLen := uint32(len(nameBuf))
				err := syscall.RegEnumKeyEx(hKey, idx, &nameBuf[0], &nameLen, nil, nil, nil, nil)
				if err != nil {
					break
				}
				childName := syscall.UTF16ToString(nameBuf[:nameLen])
				if childName == "" || strings.EqualFold(childName, "NonPackaged") {
					continue
				}
				childPath := subPath + `\` + childName
				startVal, okStart := readRegQwordHKCU(childPath, "LastUsedTimeStart")
				stopVal, okStop := readRegQwordHKCU(childPath, "LastUsedTimeStop")
				if !okStart || startVal == 0 || !okStop || stopVal != 0 {
					continue
				}
				// Reject stale entries left over from before the current Windows boot!
				if bootFT > 0 && startVal < bootFT {
					continue
				}

				var durationSec int64
				if nowFT > startVal {
					durationSec = int64((nowFT - startVal) / 10000000)
				}

				exeName := ""
				var pid uint32
				if nonPackaged {
					full := strings.ReplaceAll(childName, "#", `\`)
					exeName = strings.ToLower(filepath.Base(full))
					// CRITICAL: verify executable is genuinely running right now!
					livePID, isAlive := running[exeName]
					if !isAlive {
						continue
					}
					// Skip background Windows audio host / shell itself for microphone so no ghost badge!
					if ignoreSelf && isPhantomMicProcess(exeName) {
						continue
					}
					pid = livePID
				} else {
					// For Packaged UWP apps, ignore stale entries older than 6 hours without live host
					if durationSec > 6*3600 {
						continue
					}
				}

				label := cleanMicAppLabel(childName, nonPackaged)
				lowKey := strings.ToLower(label)
				if seen[lowKey] {
					continue
				}
				seen[lowKey] = true
				apps = append(apps, SensorAppUsage{
					Name:        label,
					Exe:         exeName,
					PID:         pid,
					DurationSec: durationSec,
					Packaged:    !nonPackaged,
				})
			}
		}

		scanSub(basePath, false)
		scanSub(basePath+`\NonPackaged`, true)
		return apps
	}

	micApps := scanCategory("microphone", true)
	micDevs := enumerateAudioInputDevices()
	micSummary := "Не используется"
	if len(micApps) > 0 {
		micSummary = fmt.Sprintf("Используется: %s", micApps[0].Name)
	}
	mic = SensorChannelState{
		Active:  len(micApps) > 0,
		Apps:    micApps,
		Devices: micDevs,
		Summary: micSummary,
	}

	camApps := scanCategory("webcam", false)
	camSummary := "Камера не активна"
	if len(camApps) > 0 {
		camSummary = fmt.Sprintf("Активна: %s", camApps[0].Name)
	}
	cam = SensorChannelState{
		Active:  len(camApps) > 0,
		Apps:    camApps,
		Devices: []string{},
		Summary: camSummary,
	}

	locApps := scanCategory("location", false)
	locSummary := "Геолокация в ожидании"
	if len(locApps) > 0 {
		locSummary = fmt.Sprintf("Запрос: %s", locApps[0].Name)
	}
	loc = SensorChannelState{
		Active:  len(locApps) > 0,
		Apps:    locApps,
		Devices: []string{"Windows Location Service"},
		Summary: locSummary,
	}
	return mic, cam, loc
}

func isPhantomMicProcess(exe string) bool {
	low := strings.ToLower(strings.TrimSpace(exe))
	if strings.HasPrefix(low, "lumaos_") {
		return true
	}
	switch low {
	case "audiodg.exe", "svchost.exe", "shellexperiencehost.exe", "searchhost.exe",
		"msedgewebview2.exe",
		"nvidia broadcast.exe", "nvcontainer.exe", "razerappengine.exe", "steelseriesgg.exe":
		return true
	}
	return false
}

func readRegQwordHKCU(subKey, valName string) (uint64, bool) {
	sk, err := syscall.UTF16PtrFromString(subKey)
	if err != nil {
		return 0, false
	}
	var hKey syscall.Handle
	if syscall.RegOpenKeyEx(syscall.HKEY_CURRENT_USER, sk, 0, syscall.KEY_READ, &hKey) != nil {
		return 0, false
	}
	defer syscall.RegCloseKey(hKey)

	vn, err := syscall.UTF16PtrFromString(valName)
	if err != nil {
		return 0, false
	}
	var valType uint32
	var val uint64
	bufLen := uint32(unsafe.Sizeof(val))
	if syscall.RegQueryValueEx(hKey, vn, nil, &valType, (*byte)(unsafe.Pointer(&val)), &bufLen) != nil {
		return 0, false
	}
	if valType != syscall.REG_QWORD && valType != syscall.REG_DWORD {
		return 0, false
	}
	return val, true
}

func cleanMicAppLabel(raw string, nonPackaged bool) string {
	s := strings.TrimSpace(raw)
	if nonPackaged {
		s = strings.ReplaceAll(s, "#", `\`)
		base := filepath.Base(s)
		base = strings.TrimSuffix(base, ".exe")
		base = strings.TrimSuffix(base, ".EXE")
		if base != "" && base != "." {
			return base
		}
	}
	if idx := strings.Index(s, "_"); idx > 0 {
		s = s[:idx]
	}
	if s == "" {
		return "Приложение"
	}
	return s
}
