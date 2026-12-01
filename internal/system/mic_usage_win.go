//go:build windows

package system

import (
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

// detectRealMicInUseNative checks HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone
// (both Packaged UWP apps and NonPackaged Win32 apps) in pure Win32 Registry API (~0.2ms, zero PowerShell!).
// Windows sets LastUsedTimeStop = 0 ONLY while an application is actively capturing audio from the microphone.
func detectRealMicInUseNative() (bool, []string) {
	const basePath = `SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone`
	active := make([]string, 0, 4)
	seen := make(map[string]bool)

	checkSubtree := func(subPath string, nonPackaged bool) {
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
			if okStart && startVal > 0 && okStop && stopVal == 0 {
				label := cleanMicAppLabel(childName, nonPackaged)
				if !seen[label] {
					seen[label] = true
					active = append(active, label)
				}
			}
		}
	}

	checkSubtree(basePath, false)
	checkSubtree(basePath+`\NonPackaged`, true)

	return len(active) > 0, active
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
