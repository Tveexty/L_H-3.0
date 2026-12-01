//go:build windows

package core

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os/exec"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

// ==================== LUMA OS 2.0: NATIVE WINRT UserNotificationListener BRIDGE ====================
// Uses official Windows.UI.Notifications.Management.UserNotificationListener API:
//   - Requests access via RequestAccessAsync() once at startup (and on user demand)
//   - Subscribes to NotificationChanged + polls GetNotificationsAsync(NotificationKinds.Toast) every 400ms
//   - Extracts notification.Id, AppInfo.DisplayInfo.DisplayName, AppInfo.DisplayInfo.GetLogo(48x48),
//     ToastGeneric GetTextElements()[0] (Title/Sender) and [1..] (Message Body)
//   - Supports live RemoveNotification(id) & ClearNotifications() synchronized with Windows Action Center
//   - Supports native Win32 window focusing when user clicks a notification card in Control Center!

var (
	winrtNotifMu     sync.Mutex
	winrtNotifStatus = "unspecified"
	winrtNotifActive = false
	winrtNotifStdin  io.WriteCloser

	notifProcShowWindow     = notifUser32.NewProc("ShowWindow")
	notifProcSetForeground  = notifUser32.NewProc("SetForegroundWindow")
	notifProcAllowSetFg     = notifUser32.NewProc("AllowSetForegroundWindow")
	notifProcIsIconic       = notifUser32.NewProc("IsIconic")
)

type winrtBridgeEvent struct {
	Type     string `json:"type"`   // status | toast | error
	Status   string `json:"status"` // allowed | denied | unspecified
	ID       uint32 `json:"id"`
	App      string `json:"app"`
	AUMID    string `json:"aumid"`
	IconData string `json:"icon_data"`
	Title    string `json:"title"`
	Body     string `json:"body"`
	TsMs     int64  `json:"ts_ms"`
}

const winrtListenerPS = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`1" + `'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
  $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  $netTask.Wait(4000) | Out-Null
  return $netTask.Result
}

[void][Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType=WindowsRuntime]
[void][Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus, Windows.UI.Notifications, ContentType=WindowsRuntime]
[void][Windows.UI.Notifications.NotificationKinds, Windows.UI.Notifications, ContentType=WindowsRuntime]
[void][Windows.UI.Notifications.KnownNotificationBindings, Windows.UI.Notifications, ContentType=WindowsRuntime]
[void][Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType=WindowsRuntime]
[void][Windows.Foundation.Size, Windows.Foundation, ContentType=WindowsRuntime]

$listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
if ($null -eq $listener) {
  Write-Output '{"type":"status","status":"unavailable"}'
  exit 0
}

$status = $listener.GetAccessStatus()
if ($status.ToString() -eq 'Unspecified') {
  try {
    $status = Await-WinRT ($listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])
  } catch {}
}
$stStr = $status.ToString().ToLower()
Write-Output (@{ type='status'; status=$stStr } | ConvertTo-Json -Compress)

$seenIds = @{}
$logoCache = @{}
$listType = [System.Collections.Generic.IReadOnlyList` + "`1" + `[Windows.UI.Notifications.UserNotification]]

function Read-AppLogo($appInfo) {
  try {
    $aumid = [string]$appInfo.AppUserModelId
    if ($aumid -and $logoCache.ContainsKey($aumid)) { return $logoCache[$aumid] }
    $sz = New-Object Windows.Foundation.Size(48, 48)
    $logoRef = $appInfo.DisplayInfo.GetLogo($sz)
    if ($null -eq $logoRef) { return '' }
    $stream = Await-WinRT ($logoRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    if ($null -eq $stream) { return '' }
    $len = [int]$stream.Size
    if ($len -le 0 -or $len -gt 98304) { return '' }
    $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
    $loadOp = $reader.LoadAsync([uint32]$len)
    $asTaskU32 = $asTaskGeneric.MakeGenericMethod([uint32]).Invoke($null, @($loadOp))
    $asTaskU32.Wait(2000) | Out-Null
    $bytes = New-Object byte[] $len
    $reader.ReadBytes($bytes)
    $b64 = 'data:image/png;base64,' + [Convert]::ToBase64String($bytes)
    if ($aumid) { $logoCache[$aumid] = $b64 }
    return $b64
  } catch { return '' }
}

function Poll-Toasts() {
  try {
    $curStatus = $listener.GetAccessStatus().ToString().ToLower()
    if ($curStatus -ne 'allowed') { return }
    $notifs = Await-WinRT ($listener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) $listType
    if ($null -eq $notifs) { return }
    foreach ($n in $notifs) {
      $nid = [uint32]$n.Id
      if ($seenIds.ContainsKey($nid)) { continue }
      $seenIds[$nid] = $true
      $appName = ''
      $aumid = ''
      $iconData = ''
      try {
        if ($null -ne $n.AppInfo) {
          $appName = [string]$n.AppInfo.DisplayInfo.DisplayName
          $aumid = [string]$n.AppInfo.AppUserModelId
          $iconData = Read-AppLogo $n.AppInfo
        }
      } catch {}
      $title = ''
      $body = ''
      try {
        $binding = $n.Notification.Visual.GetBinding([Windows.UI.Notifications.KnownNotificationBindings]::ToastGeneric)
        if ($null -ne $binding) {
          $els = $binding.GetTextElements()
          if ($els.Count -gt 0) { $title = [string]$els[0].Text }
          if ($els.Count -gt 1) {
            $parts = @()
            for ($i = 1; $i -lt $els.Count; $i++) {
              $txt = [string]$els[$i].Text
              if ($txt) { $parts += $txt }
            }
            $body = ($parts -join "` + "`n" + `")
          }
        }
      } catch {}
      if (-not $title -and -not $body) { continue }
      $tsMs = [int64]([DateTimeOffset]$n.CreationTime).ToUnixTimeMilliseconds()
      $obj = @{
        type='toast'; id=$nid; app=$appName; aumid=$aumid; icon_data=$iconData;
        title=$title; body=$body; ts_ms=$tsMs
      }
      Write-Output ($obj | ConvertTo-Json -Compress)
    }
  } catch {}
}

# Subscribe to NotificationChanged event in addition to 400ms reliability poll
try {
  Register-ObjectEvent -InputObject $listener -EventName NotificationChanged -SourceIdentifier 'LumaWinRTNotifChanged' | Out-Null
} catch {}

# Non-blocking async stdin reader for REMOVE / CLEAR / REQUEST_ACCESS commands from Go
$stdinTask = [Console]::In.ReadLineAsync()

while ($true) {
  Poll-Toasts
  while ($stdinTask.IsCompleted) {
    $line = $stdinTask.Result
    if ($null -eq $line) { exit 0 }
    $line = $line.Trim()
    if ($line -match '^REMOVE\s+(\d+)$') {
      try { $listener.RemoveNotification([uint32]$Matches[1]) } catch {}
    } elseif ($line -eq 'CLEAR') {
      try { $listener.ClearNotifications() } catch {}
    } elseif ($line -eq 'REQUEST_ACCESS') {
      try {
        $st2 = Await-WinRT ($listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])
        Write-Output (@{ type='status'; status=$st2.ToString().ToLower() } | ConvertTo-Json -Compress)
      } catch {}
    }
    $stdinTask = [Console]::In.ReadLineAsync()
  }
  # Drain event queue if NotificationChanged fired
  $ev = Get-Event -SourceIdentifier 'LumaWinRTNotifChanged' -ErrorAction SilentlyContinue
  if ($ev) {
    Remove-Event -SourceIdentifier 'LumaWinRTNotifChanged' -ErrorAction SilentlyContinue
    Poll-Toasts
  }
  Start-Sleep -Milliseconds 400
}
`

func (b *OSNotificationBridge) startWinActionCenterFallbackPoller() {
	go func() {
		defer func() { _ = recover() }()
		for {
			b.runWinRTListenerWorkerOnce()
			time.Sleep(15 * time.Second)
		}
	}()
}

func (b *OSNotificationBridge) runWinRTListenerWorkerOnce() {
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", winrtListenerPS)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return
	}
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return
	}
	if err := cmd.Start(); err != nil {
		return
	}

	winrtNotifMu.Lock()
	winrtNotifStdin = stdin
	winrtNotifActive = true
	winrtNotifMu.Unlock()

	defer func() {
		winrtNotifMu.Lock()
		winrtNotifActive = false
		winrtNotifStdin = nil
		winrtNotifMu.Unlock()
		_ = stdin.Close()
		_ = cmd.Wait()
	}()

	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 0, 64*1024), 512*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if !strings.HasPrefix(line, "{") {
			continue
		}
		var ev winrtBridgeEvent
		if err := json.Unmarshal([]byte(line), &ev); err != nil {
			continue
		}
		switch ev.Type {
		case "status":
			winrtNotifMu.Lock()
			if ev.Status != "" {
				winrtNotifStatus = ev.Status
			}
			winrtNotifMu.Unlock()
		case "toast":
			appName := strings.TrimSpace(ev.App)
			_, appKey := detectMessengerApp(appName + " " + ev.AUMID + " " + ev.Title + " " + ev.Body)
			if appName == "" {
				appName = "Windows"
			}
			title := strings.TrimSpace(ev.Title)
			body := strings.TrimSpace(ev.Body)
			if title == "" && body == "" {
				continue
			}
			sender, chat := splitSenderAndChat(title)
			if sender == "" {
				sender = appName
			}
			ts := ev.TsMs
			if ts <= 0 {
				ts = time.Now().UnixMilli()
			}
			t := time.UnixMilli(ts)
			b.pushUniqueRealMessage(OSNotificationItem{
				ID:         fmt.Sprintf("winrt_%d", ev.ID),
				WinNotifID: ev.ID,
				App:        appName,
				AppKey:     appKey,
				AppAUMID:   ev.AUMID,
				AppIcon:    ev.IconData,
				Sender:     truncateUTF8(sender, 64),
				Chat:       truncateUTF8(chat, 64),
				Title:      truncateUTF8(title, 96),
				Body:       truncateUTF8(body, 480),
				AvatarURL:  ev.IconData,
				Direction:  "incoming",
				Level:      "info",
				Source:     "winrt_listener",
				Time:       t.Format("15:04"),
				DateLabel:  t.Format("02.01.2006"),
				Timestamp:  ts,
			})
		}
	}
}

func winGetWinRTListenerStatus() (string, bool) {
	winrtNotifMu.Lock()
	defer winrtNotifMu.Unlock()
	return winrtNotifStatus, winrtNotifActive
}

func winRemoveOSNotification(winID uint32) {
	if winID == 0 {
		return
	}
	winrtNotifMu.Lock()
	in := winrtNotifStdin
	winrtNotifMu.Unlock()
	if in != nil {
		_, _ = fmt.Fprintf(in, "REMOVE %d\n", winID)
	}
}

func winClearOSNotifications() {
	winrtNotifMu.Lock()
	in := winrtNotifStdin
	winrtNotifMu.Unlock()
	if in != nil {
		_, _ = fmt.Fprintln(in, "CLEAR")
	}
}

func winRequestNotificationAccess() {
	winrtNotifMu.Lock()
	in := winrtNotifStdin
	winrtNotifMu.Unlock()
	if in != nil {
		_, _ = fmt.Fprintln(in, "REQUEST_ACCESS")
	}
}

// winFocusNotificationApp brings the notification's source app (Telegram, Chrome, Discord, WhatsApp, etc.) to foreground!
func winFocusNotificationApp(appName, appKey, aumid, title string) bool {
	targetExes := []string{}
	low := strings.ToLower(appName + " " + appKey + " " + aumid)
	switch {
	case strings.Contains(low, "telegram") || strings.Contains(low, "ayugram"):
		targetExes = []string{"telegram.exe", "ayugram.exe", "unigram.exe"}
	case strings.Contains(low, "discord"):
		targetExes = []string{"discord.exe", "discordptb.exe", "discordcanary.exe"}
	case strings.Contains(low, "whatsapp"):
		targetExes = []string{"whatsapp.exe"}
	case strings.Contains(low, "chrome"):
		targetExes = []string{"chrome.exe"}
	case strings.Contains(low, "edge") || strings.Contains(low, "msedge"):
		targetExes = []string{"msedge.exe"}
	case strings.Contains(low, "firefox"):
		targetExes = []string{"firefox.exe"}
	case strings.Contains(low, "yandex"):
		targetExes = []string{"browser.exe"}
	case strings.Contains(low, "opera"):
		targetExes = []string{"opera.exe"}
	case strings.Contains(low, "steam"):
		targetExes = []string{"steam.exe"}
	case strings.Contains(low, "slack"):
		targetExes = []string{"slack.exe"}
	case strings.Contains(low, "viber"):
		targetExes = []string{"viber.exe"}
	case strings.Contains(low, "vk"):
		targetExes = []string{"vk.exe", "vkmessenger.exe"}
	}

	var matchedHWND uintptr
	var fallbackHWND uintptr
	lowApp := strings.ToLower(strings.TrimSpace(appName))
	lowTitle := strings.ToLower(strings.TrimSpace(title))

	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		if matchedHWND != 0 {
			return 0
		}
		vis, _, _ := notifProcIsVis.Call(hwnd)
		iconic, _, _ := notifProcIsIconic.Call(hwnd)
		if vis == 0 && iconic == 0 {
			return 1
		}
		var pid uint32
		_, _, _ = notifProcGetWinPID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
		if pid == 0 {
			return 1
		}
		exe := winProcessBaseName(pid)
		winTxt := strings.ToLower(winGetText(hwnd))
		if winTxt == "" {
			return 1
		}
		for _, te := range targetExes {
			if exe == te {
				matchedHWND = hwnd
				return 0
			}
		}
		if fallbackHWND == 0 && lowApp != "" && len(lowApp) >= 3 {
			if strings.Contains(exe, lowApp) || strings.Contains(winTxt, lowApp) {
				fallbackHWND = hwnd
			}
		}
		if fallbackHWND == 0 && lowTitle != "" && len(lowTitle) >= 4 && strings.Contains(winTxt, lowTitle) {
			fallbackHWND = hwnd
		}
		return 1
	})

	_, _, _ = notifProcEnumWindows.Call(cb, 0)
	target := matchedHWND
	if target == 0 {
		target = fallbackHWND
	}
	if target == 0 {
		return false
	}
	const swRestore = 9
	const asfwAny = ^uintptr(0)
	_, _, _ = notifProcAllowSetFg.Call(asfwAny)
	iconic, _, _ := notifProcIsIconic.Call(target)
	if iconic != 0 {
		_, _, _ = notifProcShowWindow.Call(target, swRestore)
	}
	_, _, _ = notifProcSetForeground.Call(target)
	return true
}
