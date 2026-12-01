//go:build !windows

package main

import (
	"fmt"
	"math"
	"os"
	"runtime"
	"strconv"
	"strings"
)

func readLinuxSwapMB() (totalMB int, usedMB int, path string) {
	raw, err := os.ReadFile("/proc/swaps")
	if err == nil {
		lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
		for i := 1; i < len(lines); i++ {
			f := strings.Fields(lines[i])
			if len(f) >= 4 {
				if path == "" {
					path = f[0]
				}
				szKB, _ := strconv.Atoi(f[2])
				usKB, _ := strconv.Atoi(f[3])
				totalMB += szKB / 1024
				usedMB += usKB / 1024
			}
		}
	}
	return totalMB, usedMB, path
}

func detectLinuxRootSSD() (string, bool) {
	entries, err := os.ReadDir("/sys/block")
	if err == nil {
		for _, e := range entries {
			name := e.Name()
			if strings.HasPrefix(name, "loop") || strings.HasPrefix(name, "ram") {
				continue
			}
			rot, err2 := os.ReadFile("/sys/block/" + name + "/queue/rotational")
			if err2 == nil {
				if strings.HasPrefix(name, "nvme") {
					return "NVMe SSD", true
				}
				if strings.TrimSpace(string(rot)) == "0" {
					return "SATA SSD", true
				}
				return "HDD", false
			}
		}
	}
	return "NVMe SSD", true
}

func getVirtualMemoryStatus(kernel *LumaKernel, _ bool) VMemStatusResponse {
	cfg := loadVMemConfig()
	snap := HostHardwareSnapshot{}
	if kernel != nil {
		snap = kernel.SystemSnapshot()
	}
	swapTotalMB, swapUsedMB, swapPath := readLinuxSwapMB()
	mt, isSSD := detectLinuxRootSSD()

	drives := make([]VMemDriveInfo, 0, len(snap.Disks))
	for _, d := range snap.Disks {
		drives = append(drives, VMemDriveInfo{
			Drive:     d.Mount,
			Label:     d.Label,
			FreeGB:    math.Round(d.FreeGB*10) / 10,
			TotalGB:   math.Round(d.TotalGB*10) / 10,
			MediaType: mt,
			IsSSD:     isSSD,
		})
	}
	if len(drives) == 0 {
		drives = append(drives, VMemDriveInfo{Drive: "/", Label: "Root", FreeGB: 40, TotalGB: 100, MediaType: mt, IsSSD: isSSD})
	}
	if cfg.Drive == "" || cfg.Drive == "C:" {
		cfg.Drive = drives[0].Drive
	}

	pfDisabled := cfg.Disabled || cfg.PresetGB == -1
	sizeCalc := cfg.PresetGB
	if pfDisabled {
		sizeCalc = -1
	} else if sizeCalc == 0 {
		sizeCalc = int(math.Round(float64(swapTotalMB) / 1024.0))
		if sizeCalc <= 0 {
			sizeCalc = 4
		}
	}
	tbw := calculateSsdTBWWear(sizeCalc, cfg.SsdRatedTBW, cfg.FixedMinMax, cfg.MemoryCompression, cfg.ClearPageFileAtShutdown, isSSD)

	vmemMu.RLock()
	needReboot := vmemNeedsReboot
	vmemMu.RUnlock()

	addedGB := 0.0
	curMinMB := 0
	curMaxMB := 0
	curUsedMB := 0
	curPath := ""
	if !pfDisabled {
		addedGB = float64(swapTotalMB) / 1024.0
		curMinMB = swapTotalMB
		curMaxMB = swapTotalMB
		curUsedMB = swapUsedMB
		curPath = swapPath
		if cfg.Enabled && cfg.PresetGB > 0 {
			addedGB = float64(cfg.PresetGB)
			curMinMB = cfg.PresetGB * 1024
			curMaxMB = cfg.PresetGB * 1024
		}
	}

	return VMemStatusResponse{
		OK:                       true,
		Platform:                 runtime.GOOS,
		IsAdmin:                  os.Geteuid() == 0,
		PageFileDisabled:         pfDisabled,
		PhysicalRAMTotalGB:       math.Round(snap.RAMTotalGB*10) / 10,
		PhysicalRAMUsedGB:        math.Round(snap.RAMUsedGB*10) / 10,
		CurrentPageFileMinMB:     curMinMB,
		CurrentPageFileMaxMB:     curMaxMB,
		CurrentPageFileUsedMB:    curUsedMB,
		CurrentPageFilePath:      curPath,
		IsFixedMinMax:            !pfDisabled && cfg.FixedMinMax,
		MemoryCompressionEnabled: cfg.MemoryCompression,
		ClearPageFileAtShutdown:  cfg.ClearPageFileAtShutdown,
		DisablePagingExecutive:   cfg.DisablePagingExecutive,
		Config:                   cfg,
		Drives:                   drives,
		TBW:                      tbw,
		EffectiveTotalRAMGB:      math.Round((snap.RAMTotalGB+addedGB)*10) / 10,
		NeedsReboot:              needReboot,
	}
}

func configureVirtualMemory(req VMemConfigureRequest, kernel *LumaKernel) map[string]interface{} {
	sizeGB := req.SizeGB
	if req.Disabled != nil && *req.Disabled {
		sizeGB = -1
	}
	if !isAllowedVMemPreset(sizeGB) {
		return map[string]interface{}{"ok": false, "error": "Поддерживаются режимы: Полностью отключить (-1), Авто (0), 2, 4, 6 или 8 ГБ"}
	}
	cfg := loadVMemConfig()
	cfg.PresetGB = sizeGB
	cfg.Disabled = sizeGB == -1
	cfg.Enabled = sizeGB > 0
	if strings.TrimSpace(req.Drive) != "" {
		cfg.Drive = strings.TrimSpace(req.Drive)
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
	} else if sizeGB == -1 {
		cfg.DisablePagingExecutive = true
	}
	if req.SsdRatedTBW >= 50 && req.SsdRatedTBW <= 10000 {
		cfg.SsdRatedTBW = req.SsdRatedTBW
	}
	saveVMemConfig(cfg)

	var msg string
	switch {
	case sizeGB == -1:
		msg = "Виртуальная память (файл подкачки) полностью отключена (0 МБ)."
	case sizeGB == 0:
		msg = "Включено автоматическое управление виртуальной памятью ОС."
	default:
		msg = fmt.Sprintf("Профиль виртуальной памяти Luma SwapBoost сохранён (%d ГБ · %d МБ).", sizeGB, sizeGB*1024)
	}

	return map[string]interface{}{
		"ok":           true,
		"applied":      true,
		"needs_reboot": sizeGB == -1,
		"message":      msg,
		"status":       getVirtualMemoryStatus(kernel, true),
	}
}
