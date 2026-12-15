//go:build !windows

package core

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

func listSystemTrayOverflowIcons(kernel *LumaKernel) ([]SystemTrayIconItem, bool) {
	if kernel == nil || kernel.probe == nil {
		return []SystemTrayIconItem{}, false
	}
	selfPID := os.Getpid()
	procs := kernel.probe.TopProcesses(80)
	out := make([]SystemTrayIconItem, 0, 12)
	seen := make(map[string]bool)
	for _, p := range procs {
		if p.PID == selfPID || p.IsSelf || p.Name == "" {
			continue
		}
		low := strings.ToLower(p.Name)
		if seen[low] || strings.Contains(low, "luma") {
			continue
		}
		if p.Category != "app" && p.MemMB < 20 {
			continue
		}
		seen[low] = true
		friendly := p.FriendlyName
		if friendly == "" {
			friendly = strings.TrimSuffix(p.Name, filepath.Ext(p.Name))
		}
		out = append(out, SystemTrayIconItem{
			ID:           fmt.Sprintf("tray_%d_%s", p.PID, low),
			PID:          p.PID,
			ProcessName:  p.Name,
			FriendlyName: friendly,
			Tooltip:      friendly,
			ExePath:      p.ExePath,
			MemMB:        p.MemMB,
			Source:       "resident_app",
			HasWindow:    p.HasWindow,
		})
		if len(out) >= 12 {
			break
		}
	}
	return out, false
}

func performSystemTrayIconAction(kernel *LumaKernel, action string, pid int, hwnd uint64, exePath string) error {
	switch action {
	case "open_native_overflow":
		return nil
	case "focus", "open":
		if pid > 0 && kernel != nil && kernel.probe != nil {
			return kernel.probe.FocusWindowWithHWND(pid, uintptr(hwnd))
		}
		return nil
	case "close":
		if pid > 0 && kernel != nil && kernel.probe != nil {
			return kernel.probe.KillProcess(pid, false)
		}
		return fmt.Errorf("invalid pid")
	default:
		return fmt.Errorf("unsupported tray action: %s", action)
	}
}
