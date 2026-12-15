//go:build windows

package core

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"unsafe"
)

// ==================== WINDOWS NATIVE SYSTEM TRAY HIDDEN ICONS ENGINE ====================
// Discovers real resident tray apps & hidden notification-area icons on Windows:
//  1. Scans Shell_TrayWnd / NotifyIconOverflowWindow & hidden tray-resident application windows
//  2. Matches well-known Windows system tray / background desktop apps (Steam, Discord, Telegram,
//     Spotify, OBS, OneDrive, Wallpaper Engine, NVIDIA, Logitech, Razer, VPNs, Security, etc.)
//  3. Extracts native .ico PNG icons via buildAppIconURL (reuses Luma's Win32 icon cache!)
//  4. Supports restoring minimized-to-tray windows, closing processes, AND opening the native
//     Windows NotifyIconOverflowWindow (Win+B / chevron click) on demand!

var (
	trayUser32            = syscall.NewLazyDLL("user32.dll")
	procTrayFindWindowW   = trayUser32.NewProc("FindWindowW")
	procTrayFindWindowExW = trayUser32.NewProc("FindWindowExW")
	procTrayPostMessageW  = trayUser32.NewProc("PostMessageW")
	procTrayShowWindow    = trayUser32.NewProc("ShowWindow")
	procTraySetForeground = trayUser32.NewProc("SetForegroundWindow")
	procTrayKeybdEvent    = trayUser32.NewProc("keybd_event")
)

var knownWindowsTrayApps = map[string]string{
	"telegram.exe":              "Telegram",
	"discord.exe":               "Discord",
	"steam.exe":                 "Steam",
	"spotify.exe":               "Spotify",
	"obs64.exe":                 "OBS Studio",
	"onedrive.exe":              "Microsoft OneDrive",
	"wallpaper32.exe":           "Wallpaper Engine",
	"wallpaper64.exe":           "Wallpaper Engine",
	"ui32.exe":                  "Wallpaper Engine UI",
	"epicgameslauncher.exe":     "Epic Games",
	"riotclientservices.exe":    "Riot Client",
	"vgtray.exe":                "Riot Vanguard",
	"battle.net.exe":            "Battle.net",
	"lghub.exe":                 "Logitech G HUB",
	"lghub_system_tray.exe":     "Logitech G HUB",
	"razer central.exe":         "Razer Central",
	"rzsynapse.exe":             "Razer Synapse",
	"steelseriesgg.exe":         "SteelSeries GG",
	"nvidia overlay.exe":        "NVIDIA App",
	"nvcontainer.exe":           "NVIDIA Settings",
	"nvtray.exe":                "NVIDIA Control Panel",
	"radeonsoftware.exe":        "AMD Adrenalin",
	"msiafterburner.exe":        "MSI Afterburner",
	"rtss.exe":                  "RivaTuner (RTSS)",
	"securityhealthsystray.exe": "Безопасность Windows",
	"sharex.exe":                "ShareX",
	"lightshot.exe":             "Lightshot",
	"everything.exe":            "Everything Search",
	"qbittorrent.exe":           "qBittorrent",
	"utorrent.exe":              "uTorrent",
	"amneziavpn.exe":            "AmneziaVPN",
	"wireguard.exe":             "WireGuard",
	"v2rayn.exe":                "v2rayN",
	"nekoray.exe":               "NekoRay",
	"hiddify.exe":               "Hiddify",
	"viber.exe":                 "Viber",
	"whatsapp.exe":              "WhatsApp",
	"skype.exe":                 "Skype",
	"teams.exe":                 "Microsoft Teams",
	"ms-teams.exe":              "Microsoft Teams",
	"zoom.exe":                  "Zoom",
	"yandexmusic.exe":           "Яндекс Музыка",
	"yandexdisk2.exe":           "Яндекс Диск",
	"dropbox.exe":               "Dropbox",
	"googledrivefs.exe":         "Google Диск",
	"powertoys.exe":             "PowerToys",
	"translucenttb.exe":         "TranslucentTB",
	"eartrumpet.exe":            "EarTrumpet",
	"voicemeeter.exe":           "VoiceMeeter",
	"voicemeeterpro.exe":        "VoiceMeeter Banana",
	"flameshot.exe":             "Flameshot",
	"autohotkey.exe":            "AutoHotkey",
	"realtek audio console.exe": "Realtek Audio",
	"ravcpl64.exe":              "Realtek HD Audio",
	"bluetooth.exe":             "Bluetooth",
	"phoneexperiencehost.exe":   "Связь с телефоном",
	"yourphone.exe":             "Связь с телефоном",
	"circlexsearch.exe":         "CircleX Search",
}

func listSystemTrayOverflowIcons(kernel *LumaKernel) ([]SystemTrayIconItem, bool) {
	if kernel == nil || kernel.probe == nil {
		return []SystemTrayIconItem{}, true
	}

	selfPID := os.Getpid()
	procs := kernel.probe.TopProcesses(260)
	visibleWins := kernel.probe.ListOpenWindows()

	visiblePIDSet := make(map[int]HostWindowItem, len(visibleWins))
	for _, w := range visibleWins {
		visiblePIDSet[w.PID] = w
	}

	seenExe := make(map[string]bool)
	out := make([]SystemTrayIconItem, 0, 24)

	// 1. Prioritize known tray / resident background desktop applications (even when minimized to tray with HasWindow == false!)
	for _, p := range procs {
		if p.PID == selfPID || p.IsSelf {
			continue
		}
		exeLow := strings.ToLower(strings.TrimSpace(p.Name))
		if exeLow == "" || strings.Contains(exeLow, "lumaos") || strings.Contains(exeLow, "luma_subsystems") {
			continue
		}
		friendly, isKnownTray := knownWindowsTrayApps[exeLow]
		// Also include user-installed background apps that have a real exe path outside System32 and aren't already shown as visible taskbar tabs
		exePathLow := strings.ToLower(p.ExePath)
		isUserBgApp := !isKnownTray &&
			p.ExePath != "" &&
			!strings.Contains(exePathLow, `\windows\system32\`) &&
			!strings.Contains(exePathLow, `\windows\syswow64\`) &&
			!strings.Contains(exePathLow, `svchost`) &&
			!strings.Contains(exePathLow, `conhost`) &&
			!strings.Contains(exePathLow, `runtimebroker`) &&
			!strings.Contains(exePathLow, `msedgewebview2`) &&
			!strings.Contains(exePathLow, `crashpad`) &&
			!strings.Contains(exePathLow, `updater`) &&
			p.Category == "app" &&
			p.MemMB >= 12.0

		if !isKnownTray && !isUserBgApp {
			continue
		}
		if seenExe[exeLow] {
			continue
		}
		seenExe[exeLow] = true

		if friendly == "" {
			friendly = strings.TrimSpace(p.FriendlyName)
		}
		if friendly == "" {
			friendly = strings.TrimSuffix(p.Name, filepath.Ext(p.Name))
		}

		winInfo, hasVisible := visiblePIDSet[p.PID]
		tooltip := friendly
		if p.Title != "" && !strings.EqualFold(p.Title, friendly) {
			tooltip = friendly + " — " + p.Title
		} else if winInfo.Title != "" && !strings.EqualFold(winInfo.Title, friendly) {
			tooltip = friendly + " — " + winInfo.Title
		}

		iconURL := ""
		if p.ExePath != "" {
			iconURL = buildAppIconURL(p.ExePath)
		} else if winInfo.IconURL != "" {
			iconURL = winInfo.IconURL
		}

		src := "tray_overflow"
		if !isKnownTray {
			src = "resident_app"
		}

		out = append(out, SystemTrayIconItem{
			ID:           fmt.Sprintf("tray_%d_%s", p.PID, exeLow),
			PID:          p.PID,
			HWND:         winInfo.Hwnd,
			ProcessName:  p.Name,
			FriendlyName: friendly,
			Tooltip:      tooltip,
			ExePath:      p.ExePath,
			IconURL:      iconURL,
			MemMB:        p.MemMB,
			Source:       src,
			HasWindow:    hasVisible || p.HasWindow,
		})
	}

	sort.Slice(out, func(i, j int) bool {
		if out[i].Source != out[j].Source {
			return out[i].Source == "tray_overflow"
		}
		return strings.ToLower(out[i].FriendlyName) < strings.ToLower(out[j].FriendlyName)
	})

	if len(out) > 28 {
		out = out[:28]
	}
	return out, true
}

func performSystemTrayIconAction(kernel *LumaKernel, action string, pid int, hwnd uint64, exePath string) error {
	switch action {
	case "open_native_overflow":
		// Trigger native Windows Notification Area Chevron (Win+B then Enter/Space, or click TrayShowDesktop / Chevron)
		trayClass, _ := syscall.UTF16PtrFromString("Shell_TrayWnd")
		trayHwnd, _, _ := procTrayFindWindowW.Call(uintptr(unsafe.Pointer(trayClass)), 0)
		if trayHwnd != 0 {
			notifyClass, _ := syscall.UTF16PtrFromString("TrayNotifyWnd")
			notifyHwnd, _, _ := procTrayFindWindowExW.Call(trayHwnd, 0, uintptr(unsafe.Pointer(notifyClass)), 0)
			if notifyHwnd != 0 {
				btnClass, _ := syscall.UTF16PtrFromString("Button")
				btnHwnd, _, _ := procTrayFindWindowExW.Call(notifyHwnd, 0, uintptr(unsafe.Pointer(btnClass)), 0)
				if btnHwnd != 0 {
					const bmClick = 0x00F5
					_, _, _ = procTrayPostMessageW.Call(btnHwnd, bmClick, 0, 0)
					return nil
				}
			}
		}
		// Fallback on Windows 11 XAML taskbar: send Win+B then Enter
		const vkLWin = 0x5B
		const vkB = 0x42
		const vkReturn = 0x0D
		const keyUp = 0x0002
		_, _, _ = procTrayKeybdEvent.Call(vkLWin, 0, 0, 0)
		_, _, _ = procTrayKeybdEvent.Call(vkB, 0, 0, 0)
		_, _, _ = procTrayKeybdEvent.Call(vkB, 0, keyUp, 0)
		_, _, _ = procTrayKeybdEvent.Call(vkLWin, 0, keyUp, 0)
		_, _, _ = procTrayKeybdEvent.Call(vkReturn, 0, 0, 0)
		_, _, _ = procTrayKeybdEvent.Call(vkReturn, 0, keyUp, 0)
		return nil

	case "focus", "open":
		if hwnd != 0 {
			const swRestore = 9
			_, _, _ = procTrayShowWindow.Call(uintptr(hwnd), swRestore)
			_, _, _ = procTraySetForeground.Call(uintptr(hwnd))
			return nil
		}
		if pid > 0 && kernel != nil && kernel.probe != nil {
			if err := kernel.probe.FocusWindowWithHWND(pid, 0); err == nil {
				return nil
			}
		}
		// Many tray apps (Telegram, Discord, Steam, Spotify) bring their window forward when their exe is re-invoked!
		if strings.TrimSpace(exePath) != "" {
			if _, err := os.Stat(exePath); err == nil {
				cmd := exec.Command(exePath)
				cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: false}
				return cmd.Start()
			}
		}
		return fmt.Errorf("window not found for tray app")

	case "close":
		if hwnd != 0 {
			const wmClose = 0x0010
			_, _, _ = procTrayPostMessageW.Call(uintptr(hwnd), wmClose, 0, 0)
			return nil
		}
		if pid <= 0 {
			return fmt.Errorf("invalid pid")
		}
		if kernel != nil && kernel.probe != nil {
			return kernel.probe.KillProcess(pid, false)
		}
		return fmt.Errorf("kernel probe unavailable")
	default:
		return fmt.Errorf("unsupported tray action: %s", action)
	}
}
