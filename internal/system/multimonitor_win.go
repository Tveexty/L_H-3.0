//go:build windows

package system

import (
	"fmt"
	"syscall"
	"unsafe"
)

var (
	mmUser32                 = syscall.NewLazyDLL("user32.dll")
	procEnumDisplayMonitors  = mmUser32.NewProc("EnumDisplayMonitors")
	procGetMonitorInfoW      = mmUser32.NewProc("GetMonitorInfoW")
	procEnumDisplaySettingsW = mmUser32.NewProc("EnumDisplaySettingsW")
)

type mmRect struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}

type monitorInfoExW struct {
	Size    uint32
	Monitor mmRect
	Work    mmRect
	Flags   uint32
	Device  [32]uint16
}

type devModeW struct {
	DeviceName       [32]uint16
	SpecVersion      uint16
	DriverVersion    uint16
	Size             uint16
	DriverExtra      uint16
	Fields           uint32
	PositionX        int32
	PositionY        int32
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
	Padding          [32]byte
}

func queryMonitorHz(deviceName *[32]uint16) int {
	var dm devModeW
	dm.Size = uint16(unsafe.Sizeof(dm))
	const enumCurrentSettings = ^uint32(0) // 0xFFFFFFFF
	r, _, _ := procEnumDisplaySettingsW.Call(
		uintptr(unsafe.Pointer(deviceName)),
		uintptr(enumCurrentSettings),
		uintptr(unsafe.Pointer(&dm)),
	)
	if r != 0 && dm.DisplayFrequency >= 30 && dm.DisplayFrequency <= 500 {
		return int(dm.DisplayFrequency)
	}
	return 60
}

func enumerateMonitorsNative() []MonitorDisplay {
	result := make([]MonitorDisplay, 0, 4)
	cb := syscall.NewCallback(func(hMonitor uintptr, hdc uintptr, lprc uintptr, dwData uintptr) uintptr {
		var mi monitorInfoExW
		mi.Size = uint32(unsafe.Sizeof(mi))
		ok, _, _ := procGetMonitorInfoW.Call(hMonitor, uintptr(unsafe.Pointer(&mi)))
		if ok != 0 {
			dev := syscall.UTF16ToString(mi.Device[:])
			idx := len(result) + 1
			isPrimary := (mi.Flags & 1) != 0
			label := fmt.Sprintf("Дисплей %d", idx)
			if isPrimary {
				label = fmt.Sprintf("Дисплей %d (Основной)", idx)
			}
			result = append(result, MonitorDisplay{
				Index:      idx,
				ID:         dev,
				Name:       label,
				Primary:    isPrimary,
				X:          int(mi.Monitor.Left),
				Y:          int(mi.Monitor.Top),
				Width:      int(mi.Monitor.Right - mi.Monitor.Left),
				Height:     int(mi.Monitor.Bottom - mi.Monitor.Top),
				WorkX:      int(mi.Work.Left),
				WorkY:      int(mi.Work.Top),
				WorkWidth:  int(mi.Work.Right - mi.Work.Left),
				WorkHeight: int(mi.Work.Bottom - mi.Work.Top),
				RefreshHz:  queryMonitorHz(&mi.Device),
			})
		}
		return 1
	})
	_, _, _ = procEnumDisplayMonitors.Call(0, 0, cb, 0)
	// Ensure Primary monitor is index 1
	for i := range result {
		if result[i].Primary && i != 0 {
			result[0], result[i] = result[i], result[0]
			break
		}
	}
	for i := range result {
		result[i].Index = i + 1
		if result[i].Primary {
			result[i].Name = fmt.Sprintf("Дисплей %d (Основной)", i+1)
		} else {
			result[i].Name = fmt.Sprintf("Дисплей %d (Внешний)", i+1)
		}
	}
	return result
}
