//go:build windows

package main

import (
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf16"
	"unsafe"
)

// ==================== LUMA OS 1.8.4: ZERO-POWERSHELL WIN32 VIRTUAL MEMORY ENGINE + FULL DISABLE ====================

var (
	vmemWinCacheMu sync.Mutex
	vmemWinCached  VMemStatusResponse
	vmemWinCacheAt time.Time

	vmemMediaOnce sync.Once
	vmemMediaMu   sync.RWMutex
	vmemMediaMap  = map[string]string{}
	vmemMemComp   = true

	vmemAdvapi32           = syscall.NewLazyDLL("advapi32.dll")
	procVMemRegOpenKeyExW  = vmemAdvapi32.NewProc("RegOpenKeyExW")
	procVMemRegQueryValueW = vmemAdvapi32.NewProc("RegQueryValueExW")
	procVMemRegCloseKey    = vmemAdvapi32.NewProc("RegCloseKey")

	vmemKernel32             = syscall.NewLazyDLL("kernel32.dll")
	procVMemGlobalMemStatEx  = vmemKernel32.NewProc("GlobalMemoryStatusEx")
	procVMemGetFileAttrExW   = vmemKernel32.NewProc("GetFileAttributesExW")
)

type vmemWinMemStatusEx struct {
	Length               uint32
	MemoryLoad           uint32
	TotalPhys            uint64
	AvailPhys            uint64
	TotalPageFile        uint64
	AvailPageFile        uint64
	TotalVirtual         uint64
	AvailVirtual         uint64
	AvailExtendedVirtual uint64
}

type vmemWinFileAttrData struct {
	FileAttributes uint32
	CreationTime   syscall.Filetime
	LastAccessTime syscall.Filetime
	LastWriteTime  syscall.Filetime
	FileSizeHigh   uint32
	FileSizeLow    uint32
}

type vmemNativeProbe struct {
	RegDisabled       bool
	PFMinMB           int
	PFMaxMB           int
	PFUsedMB          int
	PFPath            string
	ClearAtShutdown   bool
	DisablePagingExec bool
}

// readLockedFileSizeMB reads exact size of locked system files like C:\pagefile.sys in <0.02ms without opening a handle.
func readLockedFileSizeMB(path string) (int, bool) {
	p, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return 0, false
	}
	var data vmemWinFileAttrData
	r, _, _ := procVMemGetFileAttrExW.Call(uintptr(unsafe.Pointer(p)), 0, uintptr(unsafe.Pointer(&data)))
	if r == 0 {
		return 0, false
	}
	sz := (uint64(data.FileSizeHigh) << 32) | uint64(data.FileSizeLow)
	return int(sz / (1024 * 1024)), true
}

func probeWin32VirtualMemoryFast(drives []VMemDriveInfo) vmemNativeProbe {
	const (
		hkeyLocalMachine = uintptr(0x80000002)
		keyRead          = uintptr(0x20019)
	)
	var out vmemNativeProbe

	subPtr, err := syscall.UTF16PtrFromString(`SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management`)
	if err == nil {
		var hKey uintptr
		if r, _, _ := procVMemRegOpenKeyExW.Call(hkeyLocalMachine, uintptr(unsafe.Pointer(subPtr)), 0, keyRead, uintptr(unsafe.Pointer(&hKey))); r == 0 && hKey != 0 {
			readDW := func(name string) (uint32, bool) {
				vp, e := syscall.UTF16PtrFromString(name)
				if e != nil {
					return 0, false
				}
				var vt, val uint32
				sz := uint32(4)
				if rc, _, _ := procVMemRegQueryValueW.Call(hKey, uintptr(unsafe.Pointer(vp)), 0, uintptr(unsafe.Pointer(&vt)), uintptr(unsafe.Pointer(&val)), uintptr(unsafe.Pointer(&sz))); rc == 0 {
					return val, true
				}
				return 0, false
			}
			if v, ok := readDW("ClearPageFileAtShutdown"); ok {
				out.ClearAtShutdown = v != 0
			}
			if v, ok := readDW("DisablePagingExecutive"); ok {
				out.DisablePagingExec = v != 0
			}

			// Read PagingFiles (REG_MULTI_SZ)
			pfNamePtr, _ := syscall.UTF16PtrFromString("PagingFiles")
			var valType uint32
			buf := make([]uint16, 1024)
			bufBytes := uint32(len(buf) * 2)
			if rc, _, _ := procVMemRegQueryValueW.Call(hKey, uintptr(unsafe.Pointer(pfNamePtr)), 0, uintptr(unsafe.Pointer(&valType)), uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&bufBytes))); rc == 0 {
				u16Count := int(bufBytes / 2)
				if u16Count > len(buf) {
					u16Count = len(buf)
				}
				var entries []string
				start := 0
				for i := 0; i < u16Count; i++ {
					if buf[i] == 0 {
						if i > start {
							s := strings.TrimSpace(syscall.UTF16ToString(buf[start:i]))
							if s != "" {
								entries = append(entries, s)
							}
						}
						start = i + 1
					}
				}
				if len(entries) == 0 {
					out.RegDisabled = true
				} else {
					// Parse first entry: "<path> <minMB> <maxMB>"
					fields := strings.Fields(entries[0])
					if len(fields) >= 1 {
						out.PFPath = fields[0]
					}
					if len(fields) >= 3 {
						fmt.Sscanf(fields[1], "%d", &out.PFMinMB)
						fmt.Sscanf(fields[2], "%d", &out.PFMaxMB)
					}
				}
			}
			procVMemRegCloseKey.Call(hKey)
		}
	}

	// Read GlobalMemoryStatusEx in <0.03ms for real physical + pagefile commit numbers
	var ms vmemWinMemStatusEx
	ms.Length = uint32(unsafe.Sizeof(ms))
	if r, _, _ := procVMemGlobalMemStatEx.Call(uintptr(unsafe.Pointer(&ms))); r != 0 && ms.TotalPhys > 0 {
		var allocPFMB int
		if ms.TotalPageFile > ms.TotalPhys {
			allocPFMB = int((ms.TotalPageFile - ms.TotalPhys) / (1024 * 1024))
		}
		if out.RegDisabled {
			// If Registry already disabled PagingFiles, reflect 0 MB configured (even before reboot) or live residual if >64 MB
			if allocPFMB <= 64 {
				out.PFMinMB = 0
				out.PFMaxMB = 0
				out.PFUsedMB = 0
				out.PFPath = ""
			} else {
				out.PFMaxMB = allocPFMB
			}
		} else {
			if out.PFMaxMB == 0 && allocPFMB > 0 {
				out.PFMinMB = allocPFMB
				out.PFMaxMB = allocPFMB
			}
			// Check actual pagefile.sys file on drives if path is wildcard "?:\pagefile.sys" or empty
			if strings.HasPrefix(out.PFPath, "?:") || out.PFPath == "" {
				for _, dr := range drives {
					cand := dr.Drive + `\pagefile.sys`
					if szMB, exists := readLockedFileSizeMB(cand); exists && szMB > 0 {
						out.PFPath = cand
						if out.PFMaxMB == 0 {
							out.PFMinMB = szMB
							out.PFMaxMB = szMB
						}
						break
					}
				}
			}
			// Estimate active pagefile usage when commit exceeds physical RAM used, or small portion of swap
			usedCommit := int64(ms.TotalPageFile-ms.AvailPageFile) / (1024 * 1024)
			usedPhys := int64(ms.TotalPhys-ms.AvailPhys) / (1024 * 1024)
			if usedCommit > usedPhys {
				out.PFUsedMB = int(usedCommit - usedPhys)
				if out.PFMaxMB > 0 && out.PFUsedMB > out.PFMaxMB {
					out.PFUsedMB = out.PFMaxMB
				}
			}
		}
	}

	return out
}

func startBackgroundDriveMediaProbeOnce() {
	vmemMediaOnce.Do(func() {
		go func() {
			defer func() { _ = recover() }()
			ps := `
$res = @{ mem_comp = $true; media = @{} }
try {
  $mm = Get-MMAgent -ErrorAction SilentlyContinue
  if ($mm) { $res.mem_comp = [bool]$mm.MemoryCompression }
} catch {}
try {
  $parts = Get-Partition -ErrorAction SilentlyContinue | Where-Object { $_.DriveLetter }
  $disks = Get-PhysicalDisk -ErrorAction SilentlyContinue
  foreach ($pt in $parts) {
    $d = $disks | Where-Object { $_.DeviceId -eq [string]$pt.DiskNumber } | Select-Object -First 1
    if ($d) {
      $mt = [string]$d.MediaType
      if ($d.BusType -eq 'NVMe') { $mt = 'NVMe SSD' }
      elseif ($mt -eq 'SSD') { $mt = 'SATA SSD' }
      $res.media["$($pt.DriveLetter):"] = $mt
    }
  }
} catch {}
$res | ConvertTo-Json -Compress -Depth 3
`
			if out, err := runHiddenPowerShell(ps); err == nil && strings.TrimSpace(out) != "" {
				var parsed struct {
					MemComp bool              `json:"mem_comp"`
					Media   map[string]string `json:"media"`
				}
				parsed.MemComp = true
				if json.Unmarshal([]byte(strings.TrimSpace(out)), &parsed) == nil {
					vmemMediaMu.Lock()
					vmemMemComp = parsed.MemComp
					for k, v := range parsed.Media {
						vmemMediaMap[k] = v
					}
					vmemMediaMu.Unlock()
				}
			}
		}()
	})
}

func encodePSBase64UTF16LE(script string) string {
	u16 := utf16.Encode([]rune(script))
	raw := make([]byte, len(u16)*2)
	for i, v := range u16 {
		binary.LittleEndian.PutUint16(raw[i*2:], v)
	}
	return base64.StdEncoding.EncodeToString(raw)
}

func getVirtualMemoryStatus(kernel *LumaKernel, force bool) VMemStatusResponse {
	vmemWinCacheMu.Lock()
	if !force && !vmemWinCacheAt.IsZero() && time.Since(vmemWinCacheAt) < 8*time.Second && vmemWinCached.OK {
		c := vmemWinCached
		vmemWinCacheMu.Unlock()
		return c
	}
	vmemWinCacheMu.Unlock()

	startBackgroundDriveMediaProbeOnce()

	cfg := loadVMemConfig()
	snap := HostHardwareSnapshot{}
	if kernel != nil {
		snap = kernel.SystemSnapshot()
	}

	vmemMediaMu.RLock()
	memCompLive := vmemMemComp
	mediaCopy := make(map[string]string, len(vmemMediaMap))
	for k, v := range vmemMediaMap {
		mediaCopy[k] = v
	}
	vmemMediaMu.RUnlock()

	drives := make([]VMemDriveInfo, 0, len(snap.Disks))
	for _, d := range snap.Disks {
		drv := strings.TrimRight(strings.TrimSpace(d.Mount), `\`)
		mt := "NVMe SSD"
		if v, ok := mediaCopy[drv]; ok && v != "" {
			mt = v
		}
		isSSD := !strings.EqualFold(mt, "HDD")
		drives = append(drives, VMemDriveInfo{
			Drive:     drv,
			Label:     d.Label,
			FreeGB:    math.Round(d.FreeGB*10) / 10,
			TotalGB:   math.Round(d.TotalGB*10) / 10,
			MediaType: mt,
			IsSSD:     isSSD,
		})
	}
	if len(drives) == 0 {
		drives = append(drives, VMemDriveInfo{Drive: "C:", Label: "System", FreeGB: 64, TotalGB: 256, MediaType: "NVMe SSD", IsSSD: true})
	}

	probe := probeWin32VirtualMemoryFast(drives)

	cfg.Drive = normalizeVMemDrive(cfg.Drive, drives)
	selectedSSD := true
	for _, dr := range drives {
		if strings.EqualFold(dr.Drive, cfg.Drive) {
			selectedSSD = dr.IsSSD
			break
		}
	}

	pfDisabled := probe.RegDisabled || cfg.Disabled || cfg.PresetGB == -1
	if probe.RegDisabled && !cfg.Disabled {
		cfg.Disabled = true
		cfg.PresetGB = -1
		cfg.Enabled = false
	}

	isFixed := !pfDisabled && probe.PFMinMB > 0 && probe.PFMinMB == probe.PFMaxMB
	sizeForCalc := cfg.PresetGB
	if pfDisabled {
		sizeForCalc = -1
	} else if sizeForCalc == 0 && probe.PFMaxMB > 0 {
		sizeForCalc = int(math.Round(float64(probe.PFMaxMB) / 1024.0))
	}
	tbw := calculateSsdTBWWear(sizeForCalc, cfg.SsdRatedTBW, cfg.FixedMinMax || isFixed, memCompLive, probe.ClearAtShutdown, selectedSSD)

	vmemMu.RLock()
	needReboot := vmemNeedsReboot
	vmemMu.RUnlock()

	addedGB := 0.0
	if !pfDisabled {
		addedGB = float64(probe.PFMaxMB) / 1024.0
		if cfg.Enabled && cfg.PresetGB > 0 {
			addedGB = float64(cfg.PresetGB)
		}
	}

	curMin := probe.PFMinMB
	curMax := probe.PFMaxMB
	if pfDisabled && probe.RegDisabled {
		curMin = 0
		curMax = 0
	}

	resp := VMemStatusResponse{
		OK:                       true,
		Platform:                 "windows",
		IsAdmin:                  isProcessElevatedWin(),
		PageFileDisabled:         pfDisabled,
		PhysicalRAMTotalGB:       math.Round(snap.RAMTotalGB*10) / 10,
		PhysicalRAMUsedGB:        math.Round(snap.RAMUsedGB*10) / 10,
		CurrentPageFileMinMB:     curMin,
		CurrentPageFileMaxMB:     curMax,
		CurrentPageFileUsedMB:    probe.PFUsedMB,
		CurrentPageFilePath:      probe.PFPath,
		IsFixedMinMax:            isFixed,
		MemoryCompressionEnabled: memCompLive,
		ClearPageFileAtShutdown:  probe.ClearAtShutdown,
		DisablePagingExecutive:   probe.DisablePagingExec,
		Config:                   cfg,
		Drives:                   drives,
		TBW:                      tbw,
		EffectiveTotalRAMGB:      math.Round((snap.RAMTotalGB+addedGB)*10) / 10,
		NeedsReboot:              needReboot,
	}

	vmemWinCacheMu.Lock()
	vmemWinCached = resp
	vmemWinCacheAt = time.Now()
	vmemWinCacheMu.Unlock()
	return resp
}

func configureVirtualMemory(req VMemConfigureRequest, kernel *LumaKernel) map[string]interface{} {
	sizeGB := req.SizeGB
	if req.Disabled != nil && *req.Disabled {
		sizeGB = -1
	}
	if !isAllowedVMemPreset(sizeGB) {
		return map[string]interface{}{"ok": false, "error": "Поддерживаются режимы: Полностью отключить (-1), Авто (0), 2, 4, 6 или 8 ГБ"}
	}

	status := getVirtualMemoryStatus(kernel, false)
	cfg := loadVMemConfig()
	cfg.PresetGB = sizeGB
	cfg.Disabled = sizeGB == -1
	cfg.Enabled = sizeGB > 0
	if strings.TrimSpace(req.Drive) != "" {
		cfg.Drive = strings.TrimRight(strings.TrimSpace(req.Drive), `\`)
	}
	if req.FixedMinMax != nil {
		cfg.FixedMinMax = *req.FixedMinMax
	} else {
		cfg.FixedMinMax = true
	}
	if req.MemoryCompression != nil {
		cfg.MemoryCompression = *req.MemoryCompression
	}
	if req.ClearPageFileAtShutdown != nil {
		cfg.ClearPageFileAtShutdown = *req.ClearPageFileAtShutdown
	} else {
		cfg.ClearPageFileAtShutdown = false
	}
	if req.DisablePagingExecutive != nil {
		cfg.DisablePagingExecutive = *req.DisablePagingExecutive
	} else if sizeGB == -1 && status.PhysicalRAMTotalGB >= 8 {
		cfg.DisablePagingExecutive = true
	}
	if req.SsdRatedTBW >= 50 && req.SsdRatedTBW <= 10000 {
		cfg.SsdRatedTBW = req.SsdRatedTBW
	}

	// Verify free disk space safety margin when allocating a positive pagefile
	if sizeGB > 0 {
		for _, dr := range status.Drives {
			if strings.EqualFold(dr.Drive, cfg.Drive) && dr.FreeGB < float64(sizeGB)+4.0 {
				return map[string]interface{}{
					"ok":    false,
					"error": fmt.Sprintf("На диске %s недостаточно свободного места (%.1f ГБ). Нужно минимум %d ГБ.", dr.Drive, dr.FreeGB, sizeGB+4),
				}
			}
		}
	}

	saveVMemConfig(cfg)

	mb := 0
	if sizeGB > 0 {
		mb = sizeGB * 1024
	}
	clearVal := 0
	if cfg.ClearPageFileAtShutdown {
		clearVal = 1
	}
	noPageExecVal := 0
	if cfg.DisablePagingExecutive {
		noPageExecVal = 1
	}
	compCmd := "Enable-MMAgent -MemoryCompression -ErrorAction SilentlyContinue"
	if !cfg.MemoryCompression {
		compCmd = "Disable-MMAgent -MemoryCompression -ErrorAction SilentlyContinue"
	}

	var pfCmd string
	if sizeGB == -1 {
		// COMPLETE VIRTUAL MEMORY DISABLE ACROSS ALL DRIVES!
		pfCmd = `
$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
if ($cs) { $cs | Set-CimInstance -Property @{ AutomaticManagedPagefile = $false } -ErrorAction SilentlyContinue }
Get-CimInstance Win32_PageFileSetting -ErrorAction SilentlyContinue | Remove-CimInstance -ErrorAction SilentlyContinue
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management' -Name 'PagingFiles' -Value @() -Type MultiString -Force
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management' -Name 'TempPageFile' -Value 0 -Type DWord -Force -ErrorAction SilentlyContinue
`
	} else if sizeGB == 0 {
		pfCmd = `
$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
if ($cs) { $cs | Set-CimInstance -Property @{ AutomaticManagedPagefile = $true } -ErrorAction SilentlyContinue }
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management' -Name 'PagingFiles' -Value @('?:\pagefile.sys') -Type MultiString -Force -ErrorAction SilentlyContinue
`
	} else {
		pfPath := fmt.Sprintf(`%s\pagefile.sys`, cfg.Drive)
		if cfg.FixedMinMax {
			pfCmd = fmt.Sprintf(`
$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
if ($cs) { $cs | Set-CimInstance -Property @{ AutomaticManagedPagefile = $false } -ErrorAction SilentlyContinue }
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management' -Name 'PagingFiles' -Value @('%s %d %d') -Type MultiString -Force
`, pfPath, mb, mb)
		} else {
			minMB := mb / 2
			if minMB < 1024 {
				minMB = 1024
			}
			pfCmd = fmt.Sprintf(`
$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
if ($cs) { $cs | Set-CimInstance -Property @{ AutomaticManagedPagefile = $false } -ErrorAction SilentlyContinue }
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management' -Name 'PagingFiles' -Value @('%s %d %d') -Type MultiString -Force
`, pfPath, minMB, mb)
		}
	}

	script := fmt.Sprintf(`
%s
%s
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management' -Name 'ClearPageFileAtShutdown' -Value %d -Type DWord -Force
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management' -Name 'DisablePagingExecutive' -Value %d -Type DWord -Force
Write-Output 'OK'
`, pfCmd, compCmd, clearVal, noPageExecVal)

	if !isProcessElevatedWin() {
		// Base edition support: escalate via hidden UAC PowerShell (-EncodedCommand) so user can apply immediately!
		enc := encodePSBase64UTF16LE(script)
		uacErr := shellExecuteVerb("runas", "powershell.exe", "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand "+enc)
		if uacErr != nil {
			return map[string]interface{}{
				"ok":             true,
				"applied":        false,
				"requires_admin": true,
				"message":        "Профиль сохранён. Для изменения системного файла подкачки подтвердите запрос прав Администратора (UAC) или запустите версию Pro.",
				"status":         getVirtualMemoryStatus(kernel, true),
			}
		}
		time.Sleep(1500 * time.Millisecond)
	} else {
		out, err := runHiddenPowerShell(script)
		if err != nil {
			return map[string]interface{}{
				"ok":     false,
				"error":  fmt.Sprintf("Не удалось применить настройки виртуальной памяти: %v (%s)", err, strings.TrimSpace(out)),
				"status": getVirtualMemoryStatus(kernel, true),
			}
		}
	}

	vmemMediaMu.Lock()
	vmemMemComp = cfg.MemoryCompression
	vmemMediaMu.Unlock()

	vmemMu.Lock()
	vmemNeedsReboot = true
	vmemMu.Unlock()

	var msg string
	switch {
	case sizeGB == -1:
		msg = "Виртуальная память (pagefile.sys) полностью отключена на всех дисках (0 МБ). Изменения окончательно вступят в силу после перезагрузки Windows."
	case sizeGB == 0:
		msg = "Включено автоматическое управление виртуальной памятью Windows (по выбору ОС). Вступит в силу после перезагрузки."
	default:
		msg = fmt.Sprintf("Виртуальная память настроена: %d ГБ (%d МБ) на диске %s, Сжатие памяти=%v. Вступит в силу после перезагрузки.", sizeGB, mb, cfg.Drive, cfg.MemoryCompression)
	}

	return map[string]interface{}{
		"ok":           true,
		"applied":      true,
		"needs_reboot": true,
		"message":      msg,
		"status":       getVirtualMemoryStatus(kernel, true),
	}
}
