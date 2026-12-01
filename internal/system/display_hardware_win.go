//go:build windows

package system

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"unsafe"
)

// ==================== WINDOWS NATIVE HARDWARE DISPLAY CONTROL ====================
// 1. Laptop internal displays: WMI WmiMonitorBrightness / WmiMonitorBrightnessMethods (real backlight PWM!)
// 2. External monitors: dxva2.dll GetPhysicalMonitorsFromHMONITOR + GetMonitorBrightness / SetMonitorBrightness (DDC/CI!)
// 3. Universal hardware fallback + Eye Care warmth: gdi32.dll SetDeviceGammaRamp across EVERY active display DC!
// 4. Refresh rate: user32.dll EnumDisplaySettingsW + ChangeDisplaySettingsW!
// 5. Smart Stay Keep-Awake: kernel32.dll SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED)!

var (
	dispDxva2DLL       = syscall.NewLazyDLL("dxva2.dll")
	procGetNumPhysMon  = dispDxva2DLL.NewProc("GetNumberOfPhysicalMonitorsFromHMONITOR")
	procGetPhysMon     = dispDxva2DLL.NewProc("GetPhysicalMonitorsFromHMONITOR")
	procDestroyPhysMon = dispDxva2DLL.NewProc("DestroyPhysicalMonitors")
	procGetMonBright   = dispDxva2DLL.NewProc("GetMonitorBrightness")
	procSetMonBright   = dispDxva2DLL.NewProc("SetMonitorBrightness")

	dispGdi32DLL      = syscall.NewLazyDLL("gdi32.dll")
	procCreateDCW     = dispGdi32DLL.NewProc("CreateDCW")
	procDeleteDC      = dispGdi32DLL.NewProc("DeleteDC")
	procSetGammaRamp  = dispGdi32DLL.NewProc("SetDeviceGammaRamp")

	dispUser32DLL            = syscall.NewLazyDLL("user32.dll")
	procDispEnumMonitors     = dispUser32DLL.NewProc("EnumDisplayMonitors")
	procDispEnumDevicesW     = dispUser32DLL.NewProc("EnumDisplayDevicesW")
	procDispEnumSettingsW    = dispUser32DLL.NewProc("EnumDisplaySettingsW")
	procDispChangeSettingsW  = dispUser32DLL.NewProc("ChangeDisplaySettingsW")

	dispKernel32DLL       = syscall.NewLazyDLL("kernel32.dll")
	procSetThreadExecSt   = dispKernel32DLL.NewProc("SetThreadExecutionState")

	hmonCollectMu   sync.Mutex
	hmonCollected   []uintptr
	hmonCollectCb   = syscall.NewCallback(enumHMonCallback)

	hwGammaMu         sync.Mutex
	hwGammaBrightness = 100 // used only when monitor lacks WMI + DDC/CI
	hwGammaWarmth     = 0
	hwGammaProfile    = "standard"
	hwGammaEbook      = false
)

type physicalMonitor struct {
	Handle      uintptr
	Description [128]uint16
}

type dispDeviceW struct {
	Cb           uint32
	DeviceName   [32]uint16
	DeviceString [128]uint16
	StateFlags   uint32
	DeviceID     [128]uint16
	DeviceKey    [128]uint16
}

type hwDispDevModeW struct {
	DeviceName       [32]uint16
	SpecVersion      uint16
	DriverVersion    uint16
	Size             uint16
	DriverExtra      uint16
	Fields           uint32
	PosX             int32
	PosY             int32
	DisplayOrient    uint32
	DisplayFixedOut  uint32
	Color            int16
	Duplex           int16
	YResolution      int16
	TTOption         int16
	Collate          int16
	FormName         [32]uint16
	LogPixels        uint16
	BitsPerPel       uint32
	PelsWidth        uint32
	PelsHeight       uint32
	DisplayFlags     uint32
	DisplayFrequency uint32
	ICMMethod        uint32
	ICMIntent        uint32
	MediaType        uint32
	DitherType       uint32
	Reserved1        uint32
	Reserved2        uint32
	PanningWidth     uint32
	PanningHeight    uint32
}

func enumHMonCallback(hMon uintptr, _ uintptr, _ uintptr, _ uintptr) uintptr {
	hmonCollected = append(hmonCollected, hMon)
	return 1
}

func listAllHMonitors() []uintptr {
	hmonCollectMu.Lock()
	defer hmonCollectMu.Unlock()
	hmonCollected = hmonCollected[:0]
	_, _, _ = procDispEnumMonitors.Call(0, 0, hmonCollectCb, 0)
	out := make([]uintptr, len(hmonCollected))
	copy(out, hmonCollected)
	return out
}

func forEachPhysicalMonitor(fn func(hPhys uintptr)) int {
	if err := dispDxva2DLL.Load(); err != nil {
		return 0
	}
	hmons := listAllHMonitors()
	count := 0
	for _, hm := range hmons {
		var num uint32
		r, _, _ := procGetNumPhysMon.Call(hm, uintptr(unsafe.Pointer(&num)))
		if r == 0 || num == 0 || num > 16 {
			continue
		}
		arr := make([]physicalMonitor, num)
		r2, _, _ := procGetPhysMon.Call(hm, uintptr(num), uintptr(unsafe.Pointer(&arr[0])))
		if r2 == 0 {
			continue
		}
		for i := uint32(0); i < num; i++ {
			if arr[i].Handle != 0 {
				fn(arr[i].Handle)
				count++
			}
		}
		_, _, _ = procDestroyPhysMon.Call(uintptr(num), uintptr(unsafe.Pointer(&arr[0])))
	}
	return count
}

func getHardwareBrightnessNative() (int, string, bool) {
	// 1. Try DDC/CI first (instant pure Win32 < 2ms, works on external desktop monitors!)
	foundDDC := false
	ddcVal := 80
	forEachPhysicalMonitor(func(hPhys uintptr) {
		if foundDDC {
			return
		}
		var minB, curB, maxB uint32
		r, _, _ := procGetMonBright.Call(hPhys, uintptr(unsafe.Pointer(&minB)), uintptr(unsafe.Pointer(&curB)), uintptr(unsafe.Pointer(&maxB)))
		if r != 0 && maxB > minB {
			pct := int(math.Round(float64(curB-minB) * 100.0 / float64(maxB-minB)))
			if pct < 0 {
				pct = 0
			}
			if pct > 100 {
				pct = 100
			}
			ddcVal = pct
			foundDDC = true
		}
	})
	if foundDDC {
		return ddcVal, "ddc_ci", true
	}

	// 2. Try WMI WmiMonitorBrightness (internal laptop backlight panel!)
	ps := `(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1).CurrentBrightness`
	if out, err := runHiddenPowerShell(ps); err == nil {
		if v, e2 := strconv.Atoi(strings.TrimSpace(out)); e2 == nil && v >= 0 && v <= 100 {
			return v, "wmi_backlight", true
		}
	}
	return 80, "hardware_gamma", false
}

func setHardwareBrightnessNative(pct int) (string, bool, string) {
	if pct < 10 {
		pct = 10
	}
	if pct > 100 {
		pct = 100
	}

	// 1. Apply to all external DDC/CI monitors immediately via Win32 dxva2.dll
	ddcApplied := 0
	forEachPhysicalMonitor(func(hPhys uintptr) {
		var minB, curB, maxB uint32
		r, _, _ := procGetMonBright.Call(hPhys, uintptr(unsafe.Pointer(&minB)), uintptr(unsafe.Pointer(&curB)), uintptr(unsafe.Pointer(&maxB)))
		if r != 0 && maxB > minB {
			target := minB + uint32(math.Round(float64(maxB-minB)*float64(pct)/100.0))
			if r2, _, _ := procSetMonBright.Call(hPhys, uintptr(target)); r2 != 0 {
				ddcApplied++
			}
		}
	})

	// 2. Apply to internal laptop backlight panel via WMI WmiMonitorBrightnessMethods
	wmiApplied := false
	ps := fmt.Sprintf(`
$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue
if ($m) {
  foreach ($x in $m) { Invoke-CimMethod -InputObject $x -MethodName WmiSetBrightness -Arguments @{ Brightness = [byte]%d; Timeout = [uint32]1 } -ErrorAction SilentlyContinue | Out-Null }
  'OK'
}
`, pct)
	if out, err := runHiddenPowerShell(ps); err == nil && strings.Contains(out, "OK") {
		wmiApplied = true
	}

	if wmiApplied || ddcApplied > 0 {
		// Reset gamma brightness scale to 100% since physical backlight / DDC handled it natively!
		hwGammaMu.Lock()
		hwGammaBrightness = 100
		warmth := hwGammaWarmth
		profile := hwGammaProfile
		ebook := hwGammaEbook
		hwGammaMu.Unlock()
		if warmth > 0 || profile != "standard" || ebook {
			_, _ = applyHardwareGammaRampLocked(100, warmth, profile, ebook)
		}
		if wmiApplied && ddcApplied > 0 {
			return "wmi_and_ddc", true, fmt.Sprintf("Аппаратная яркость матрицы и монитора: %d%%", pct)
		}
		if wmiApplied {
			return "wmi_backlight", true, fmt.Sprintf("Аппаратная подсветка экрана ноутбука: %d%%", pct)
		}
		return "ddc_ci", true, fmt.Sprintf("Аппаратная яркость монитора (DDC/CI): %d%%", pct)
	}

	// 3. Universal OS-wide hardware display gamma luminance fallback (works on ANY desktop GPU/monitor without DDC/CI!)
	hwGammaMu.Lock()
	hwGammaBrightness = pct
	warmth := hwGammaWarmth
	profile := hwGammaProfile
	ebook := hwGammaEbook
	hwGammaMu.Unlock()
	ok, _ := applyHardwareGammaRampLocked(pct, warmth, profile, ebook)
	if ok {
		return "hardware_gamma", true, fmt.Sprintf("Системная яркость дисплея (GPU LUT): %d%%", pct)
	}
	return "hardware_gamma", false, fmt.Sprintf("Яркость %d%% (драйвер не поддерживает DDC/CI)", pct)
}

func applyHardwareGammaNative(warmth int, profile string, ebook bool) (bool, string) {
	hwGammaMu.Lock()
	hwGammaWarmth = warmth
	hwGammaProfile = profile
	hwGammaEbook = ebook
	bScale := hwGammaBrightness
	hwGammaMu.Unlock()
	return applyHardwareGammaRampLocked(bScale, warmth, profile, ebook)
}

// applyHardwareGammaRampLocked pushes a real 256x3 16-bit hardware LUT to every active Windows display DC via gdi32 SetDeviceGammaRamp.
func applyHardwareGammaRampLocked(brightPct, warmthPct int, profile string, ebook bool) (bool, string) {
	var ramp [3][256]uint16

	bMult := float64(brightPct) / 100.0
	if bMult < 0.20 {
		bMult = 0.20
	}
	if bMult > 1.0 {
		bMult = 1.0
	}

	// Eye Care blue-light reduction curve (real Kelvin warmth shift across whole Windows screen!)
	wNorm := float64(warmthPct) / 100.0
	if wNorm < 0 {
		wNorm = 0
	}
	if wNorm > 1 {
		wNorm = 1
	}
	rScale := 1.0
	gScale := 1.0 - wNorm*0.18
	bScale := 1.0 - wNorm*0.52

	// Subtle gamma curve for color profiles
	gammaExp := 1.0
	switch strings.ToLower(profile) {
	case "vivid":
		gammaExp = 0.95
	case "srgb":
		gammaExp = 1.04
	}
	if ebook {
		// Soft paper-like contrast & slight warm tint for reading comfort
		gScale *= 0.97
		bScale *= 0.90
		gammaExp = 1.06
	}

	for i := 0; i < 256; i++ {
		norm := float64(i) / 255.0
		curved := math.Pow(norm, gammaExp)
		rv := curved * bMult * rScale * 65535.0
		gv := curved * bMult * gScale * 65535.0
		bv := curved * bMult * bScale * 65535.0
		if rv > 65535 {
			rv = 65535
		}
		if gv > 65535 {
			gv = 65535
		}
		if bv > 65535 {
			bv = 65535
		}
		ramp[0][i] = uint16(rv)
		ramp[1][i] = uint16(gv)
		ramp[2][i] = uint16(bv)
	}

	applied := 0
	const displayDeviceActive = 0x00000001
	var dd dispDeviceW
	dd.Cb = uint32(unsafe.Sizeof(dd))
	driverPtr, _ := syscall.UTF16PtrFromString("DISPLAY")
	for devNum := uint32(0); devNum < 16; devNum++ {
		r, _, _ := procDispEnumDevicesW.Call(0, uintptr(devNum), uintptr(unsafe.Pointer(&dd)), 0)
		if r == 0 {
			break
		}
		if (dd.StateFlags & displayDeviceActive) == 0 {
			continue
		}
		hdc, _, _ := procCreateDCW.Call(uintptr(unsafe.Pointer(driverPtr)), uintptr(unsafe.Pointer(&dd.DeviceName[0])), 0, 0)
		if hdc != 0 {
			ok, _, _ := procSetGammaRamp.Call(hdc, uintptr(unsafe.Pointer(&ramp[0][0])))
			if ok != 0 {
				applied++
			}
			_, _, _ = procDeleteDC.Call(hdc)
		}
	}

	if applied == 0 {
		// Fallback to primary desktop DC
		hdc, _, _ := procCreateDCW.Call(uintptr(unsafe.Pointer(driverPtr)), 0, 0, 0)
		if hdc != 0 {
			if ok, _, _ := procSetGammaRamp.Call(hdc, uintptr(unsafe.Pointer(&ramp[0][0]))); ok != 0 {
				applied++
			}
			_, _, _ = procDeleteDC.Call(hdc)
		}
	}

	if applied > 0 {
		return true, fmt.Sprintf("Цветовой профиль и фильтр дисплея применены (экранов: %d)", applied)
	}
	return false, "Драйвер видеокарты заблокировал изменение таблицы гаммы"
}

func getDisplayRefreshRatesNative() (int, []int) {
	const enumCurrentSettings = ^uintptr(0) // (DWORD)-1
	var cur hwDispDevModeW
	cur.Size = uint16(unsafe.Sizeof(cur))
	curHz := 60
	var curW, curH, curBpp uint32
	if r, _, _ := procDispEnumSettingsW.Call(0, enumCurrentSettings, uintptr(unsafe.Pointer(&cur))); r != 0 {
		if cur.DisplayFrequency > 0 {
			curHz = int(cur.DisplayFrequency)
		}
		curW = cur.PelsWidth
		curH = cur.PelsHeight
		curBpp = cur.BitsPerPel
	}

	hzSet := map[int]bool{curHz: true}
	var mode hwDispDevModeW
	mode.Size = uint16(unsafe.Sizeof(mode))
	for i := uintptr(0); i < 512; i++ {
		r, _, _ := procDispEnumSettingsW.Call(0, i, uintptr(unsafe.Pointer(&mode)))
		if r == 0 {
			break
		}
		if mode.PelsWidth == curW && mode.PelsHeight == curH && (curBpp == 0 || mode.BitsPerPel == curBpp) {
			if mode.DisplayFrequency >= 30 && mode.DisplayFrequency <= 540 {
				hzSet[int(mode.DisplayFrequency)] = true
			}
		}
	}
	list := make([]int, 0, len(hzSet))
	for h := range hzSet {
		list = append(list, h)
	}
	sort.Ints(list)
	return curHz, list
}

func setDisplayRefreshRateNative(targetHz int) (bool, string, int) {
	curHz, list := getDisplayRefreshRatesNative()
	if targetHz <= 0 {
		// "auto" -> pick highest supported hardware refresh rate
		if len(list) > 0 {
			targetHz = list[len(list)-1]
		} else {
			targetHz = curHz
		}
	}
	// Snap to closest hardware-supported Hz
	bestHz := curHz
	bestDiff := 9999
	for _, h := range list {
		d := h - targetHz
		if d < 0 {
			d = -d
		}
		if d < bestDiff {
			bestDiff = d
			bestHz = h
		}
	}
	const (
		enumCurrentSettings = ^uintptr(0)
		dmDisplayFrequency  = 0x00400000
		cdsUpdateregistry   = 0x00000001
		dispChangeSuccess   = 0
	)
	var cur hwDispDevModeW
	cur.Size = uint16(unsafe.Sizeof(cur))
	if r, _, _ := procDispEnumSettingsW.Call(0, enumCurrentSettings, uintptr(unsafe.Pointer(&cur))); r == 0 {
		return false, "Не удалось прочитать текущий видеорежим дисплея", curHz
	}
	cur.DisplayFrequency = uint32(bestHz)
	cur.Fields = dmDisplayFrequency
	ret, _, _ := procDispChangeSettingsW.Call(uintptr(unsafe.Pointer(&cur)), cdsUpdateregistry)
	if int32(ret) == dispChangeSuccess {
		return true, fmt.Sprintf("Частота экрана переключена на %d Гц", bestHz), bestHz
	}
	return false, fmt.Sprintf("Монитор не поддерживает %d Гц (текущая: %d Гц)", targetHz, curHz), curHz
}

// setDisplayKeepAwakeNative prevents Windows screen timeout & sleep while Smart Stay sees the user looking at the screen!
func setDisplayKeepAwakeNative(active bool) bool {
	const (
		esContinuous      = uintptr(0x80000000)
		esSystemRequired  = uintptr(0x00000001)
		esDisplayRequired = uintptr(0x00000002)
	)
	flags := esContinuous
	if active {
		flags = esContinuous | esDisplayRequired | esSystemRequired
	}
	r, _, _ := procSetThreadExecSt.Call(flags)
	return r != 0
}
