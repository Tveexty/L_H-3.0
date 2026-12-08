//go:build windows

package core

import (
	"encoding/base64"
	"math"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"unsafe"
)

// ==================== LUMA OS BETA H26.12.3: ZERO-FLICKER WIN32 ISLAND WINDOW MANAGER ====================
// Implements a fixed-canvas topmost Win32 layered overlay (WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED)
// spanning 640x320 px at the top of the primary monitor so spring overshoot and Compact<->Expanded transitions
// NEVER resize the Win32 HWND (zero DWM frame flicker!).
// Dynamic WM_NCHITTEST maps clicks strictly inside the animated capsule & detached dual-bubble (HTCLIENT)
// while passing every pixel outside straight through to Windows applications (HTTRANSPARENT).

const (
	isl2CanvasW       = 640
	isl2CanvasH       = 320
	isl2HtTransparent = ^uintptr(0) // -1
	isl2DriveRemov    = 2
	isl2WmSync        = 0x8000 + 61
	isl2WmToggleHide  = 0x8000 + 62
	isl2TimerID       = 792
)

var (
	isl2Shell32DLL                     = syscall.NewLazyDLL("shell32.dll")
	procIsl2SHQueryUserNotifState      = isl2Shell32DLL.NewProc("SHQueryUserNotificationState")
	procIsl2GetLogicalDrives           = islKernel32.NewProc("GetLogicalDrives")
	procIsl2GetDriveTypeW              = islKernel32.NewProc("GetDriveTypeW")
	procIsl2GetClassNameW              = islUser32DLL.NewProc("GetClassNameW")
	procIsl2GetWindowTextW             = islUser32DLL.NewProc("GetWindowTextW")
	procIsl2GetWindowThreadProcessId   = islUser32DLL.NewProc("GetWindowThreadProcessId")
	procIsl2ScreenToClient             = islUser32DLL.NewProc("ScreenToClient")

	// Strictly ONE permanent package-level callback singleton
	isl2WndProcCb = syscall.NewCallback(isl2WndProc)
)

type isl2ManagerState struct {
	mu           sync.RWMutex
	started      bool
	active       atomic.Bool
	tempHidden   atomic.Bool
	hwnd         uintptr
	cfg          IslandV2Config
	syncState    IslandV2OverlaySync
	winLeft      int32
	winTop       int32
	// Live hit-test bounds in client coordinates
	capLeft      int32
	capTop       int32
	capRight     int32
	capBottom    int32
	bubActive    bool
	bubCX        int32
	bubCY        int32
	bubR         int32
	// Cursor tracking inside overlay for Liquid Glass sheen
	mouseIn      bool
	mouseX       int32
	mouseY       int32
	phase        float64
	dibDC        uintptr
	dibBmp       uintptr
	dibOld       uintptr
	dibBits      unsafe.Pointer
}

var isl2Mgr = &isl2ManagerState{
	cfg: defaultIslandV2Config(),
}

func isl2ParseHexRGB(hexStr string, defR, defG, defB uint8) (uint8, uint8, uint8) {
	s := strings.TrimPrefix(strings.TrimSpace(hexStr), "#")
	if len(s) != 6 {
		return defR, defG, defB
	}
	v, err := strconv.ParseUint(s, 16, 32)
	if err != nil {
		return defR, defG, defB
	}
	return uint8((v >> 16) & 0xff), uint8((v >> 8) & 0xff), uint8(v & 0xff)
}

func syncIslandV2NativeOverlayOS(cfg IslandV2Config, st IslandV2OverlaySync) bool {
	isl2Mgr.mu.Lock()
	isl2Mgr.cfg = cfg
	isl2Mgr.syncState = st
	needStart := cfg.Enabled && cfg.NativeOverlayEnabled && !isl2Mgr.started
	hwnd := isl2Mgr.hwnd
	isl2Mgr.mu.Unlock()

	if needStart {
		isl2Mgr.startLoop()
		return true
	}
	if hwnd != 0 {
		_, _, _ = procIslPostMessageW.Call(hwnd, isl2WmSync, 0, 0)
	}
	return isl2Mgr.active.Load()
}

func hideIslandV2NativeOverlayTempOS(hide bool) {
	isl2Mgr.tempHidden.Store(hide)
	isl2Mgr.mu.RLock()
	hwnd := isl2Mgr.hwnd
	isl2Mgr.mu.RUnlock()
	if hwnd != 0 {
		if hide {
			_, _, _ = procIslShowWindow.Call(hwnd, islSwHide)
		} else {
			_, _, _ = procIslPostMessageW.Call(hwnd, isl2WmSync, 0, 0)
		}
	}
}

func isIslandV2NativeOverlayActiveOS() bool {
	return isl2Mgr.active.Load()
}

func (m *isl2ManagerState) startLoop() {
	m.mu.Lock()
	if m.started {
		m.mu.Unlock()
		return
	}
	m.started = true
	m.mu.Unlock()

	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()

		hInst, _, _ := procIslGetModuleHandleW.Call(0)
		clsName, _ := syscall.UTF16PtrFromString("LumaDynamicIslandV2ZeroFlicker")
		arrowCur, _, _ := procIslLoadCursorW.Call(0, islIdcArrow)

		wc := islWndClassExW{
			CbSize:        uint32(unsafe.Sizeof(islWndClassExW{})),
			LpfnWndProc:   isl2WndProcCb,
			HInstance:     hInst,
			HCursor:       arrowCur,
			LpszClassName: clsName,
		}
		_, _, _ = procIslRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

		scrW, _, _ := procIslGetSystemMetrics.Call(0)
		if scrW == 0 {
			scrW = 1920
		}
		left := int32((int(scrW) - isl2CanvasW) / 2)
		top := int32(0)

		exStyle := uintptr(islWsExTopmost | islWsExToolWindow | islWsExNoActivate | islWsExLayered)
		hwnd, _, _ := procIslCreateWindowExW.Call(
			exStyle,
			uintptr(unsafe.Pointer(clsName)),
			0,
			uintptr(islWsPopup),
			uintptr(left), uintptr(top),
			uintptr(isl2CanvasW), uintptr(isl2CanvasH),
			0, 0, hInst, 0,
		)
		if hwnd == 0 {
			m.mu.Lock()
			m.started = false
			m.mu.Unlock()
			return
		}

		// Allocate ONE permanent fixed-size 32-bit BGRA DIBSection (640x320) — NEVER reallocated!
		scrDC, _, _ := procIslGetDC.Call(0)
		memDC, _, _ := procIslCreateCompatibleDC.Call(scrDC)
		_, _, _ = procIslReleaseDC.Call(0, scrDC)

		var bi struct {
			Header islBitmapInfoHeader
			Colors [1]uint32
		}
		bi.Header.BiSize = uint32(unsafe.Sizeof(islBitmapInfoHeader{}))
		bi.Header.BiWidth = isl2CanvasW
		bi.Header.BiHeight = -isl2CanvasH // top-down DIB
		bi.Header.BiPlanes = 1
		bi.Header.BiBitCount = 32
		bi.Header.BiCompression = islBiRGB

		var bitsPtr unsafe.Pointer
		hBmp, _, _ := procIslCreateDIBSection.Call(
			memDC,
			uintptr(unsafe.Pointer(&bi)),
			islDibRGBColors,
			uintptr(unsafe.Pointer(&bitsPtr)),
			0, 0,
		)
		oldBmp, _, _ := procIslSelectObject.Call(memDC, hBmp)

		m.mu.Lock()
		m.hwnd = hwnd
		m.winLeft = left
		m.winTop = top
		m.dibDC = memDC
		m.dibBmp = hBmp
		m.dibOld = oldBmp
		m.dibBits = bitsPtr
		m.mu.Unlock()

		// 30ms (~33 FPS smooth equalizer & glass sheen over external Windows apps, zero CPU spike)
		_, _, _ = procIslSetTimer.Call(hwnd, isl2TimerID, 33, 0)
		m.renderFrame(hwnd)

		var msg islMsg
		for {
			ret, _, _ := procIslGetMessageW.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
			if int32(ret) <= 0 {
				break
			}
			_, _, _ = procIslTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
			_, _, _ = procIslDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
		}

		_, _, _ = procIslKillTimer.Call(hwnd, isl2TimerID)
		if oldBmp != 0 {
			_, _, _ = procIslSelectObject.Call(memDC, oldBmp)
		}
		if hBmp != 0 {
			_, _, _ = procIslDeleteObject.Call(hBmp)
		}
		if memDC != 0 {
			_, _, _ = procIslDeleteDC.Call(memDC)
		}
		m.active.Store(false)
	}()
}

func isl2WndProc(hwnd, msg, wParam, lParam uintptr) uintptr {
	switch uint32(msg) {
	case islWmMouseActivate:
		return islMaNoActivate
	case islWmNcHitTest:
		sx := int32(int16(lParam & 0xffff))
		sy := int32(int16((lParam >> 16) & 0xffff))
		pt := islPoint{X: sx, Y: sy}
		_, _, _ = procIsl2ScreenToClient.Call(hwnd, uintptr(unsafe.Pointer(&pt)))

		isl2Mgr.mu.RLock()
		inCap := pt.X >= isl2Mgr.capLeft && pt.X <= isl2Mgr.capRight && pt.Y >= isl2Mgr.capTop && pt.Y <= isl2Mgr.capBottom
		inBub := false
		if isl2Mgr.bubActive {
			dx := pt.X - isl2Mgr.bubCX
			dy := pt.Y - isl2Mgr.bubCY
			inBub = dx*dx+dy*dy <= isl2Mgr.bubR*isl2Mgr.bubR
		}
		isl2Mgr.mu.RUnlock()

		if inCap || inBub {
			return islHtClient
		}
		return isl2HtTransparent
	case islWmMouseMove:
		cx := int32(int16(lParam & 0xffff))
		cy := int32(int16((lParam >> 16) & 0xffff))
		isl2Mgr.mu.Lock()
		isl2Mgr.mouseIn = true
		isl2Mgr.mouseX = cx
		isl2Mgr.mouseY = cy
		isl2Mgr.mu.Unlock()
		return 0
	case islWmLButtonUp:
		// Toggle media play/pause cleanly on native overlay click over external apps
		_, _, _ = procIslKeybdEvent.Call(islVkMediaPlayPause, 0, 0, 0)
		_, _, _ = procIslKeybdEvent.Call(islVkMediaPlayPause, 0, islKeyEventKeyUp, 0)
		return 0
	case islWmTimer, isl2WmSync:
		isl2Mgr.renderFrame(hwnd)
		return 0
	case islWmDestroy:
		_, _, _ = procIslPostQuitMessage.Call(0)
		return 0
	}
	ret, _, _ := procIslDefWindowProcW.Call(hwnd, msg, wParam, lParam)
	return ret
}

func (m *isl2ManagerState) renderFrame(hwnd uintptr) {
	m.mu.Lock()
	cfg := m.cfg
	st := m.syncState
	bits := m.dibBits
	memDC := m.dibDC
	m.phase += 0.16
	phase := m.phase
	mouseX, mouseY, mouseIn := m.mouseX, m.mouseY, m.mouseIn
	m.mu.Unlock()

	if bits == nil || memDC == 0 {
		return
	}

	// Hide automatically when disabled, temp-hidden for 1-frame screenshot, inside Luma foreground, or fullscreen game!
	shouldShow := cfg.Enabled && cfg.NativeOverlayEnabled && !m.tempHidden.Load() && st.Visible
	if shouldShow && cfg.GameAutoHide && !cfg.ShowInFullscreen && detectFullscreenGameOS() {
		shouldShow = false
	}
	if !shouldShow {
		if m.active.Load() {
			_, _, _ = procIslShowWindow.Call(hwnd, islSwHide)
			m.active.Store(false)
		}
		return
	}

	// Clear 640x320 fixed canvas to 100% transparent
	pixels := unsafe.Slice((*uint32)(bits), isl2CanvasW*isl2CanvasH)
	for i := range pixels {
		pixels[i] = 0
	}

	// Compute capsule rect inside fixed 640x320 canvas (never resizing HWND!)
	cw := int(math.Round(st.CapsuleW))
	ch := int(math.Round(st.CapsuleH))
	if cw < 90 {
		cw = int(math.Round(cfg.IdleWidth))
	}
	if ch < 24 {
		ch = int(math.Round(cfg.IdleHeight))
	}
	if cw > isl2CanvasW-96 {
		cw = isl2CanvasW - 96
	}
	if ch > isl2CanvasH-32 {
		ch = isl2CanvasH - 32
	}
	rad := st.CapsuleRadius
	if rad <= 0 {
		rad = cfg.CornerRadius
	}
	if rad > float64(ch)/2.0 {
		rad = float64(ch) / 2.0
	}

	topY := int(math.Round(cfg.TopMargin))
	if topY < 2 {
		topY = 2
	}
	if topY > 80 {
		topY = 80
	}
	cx := isl2CanvasW / 2
	if st.BubbleActive {
		cx -= 22
	}
	x0 := cx - cw/2
	y0 := topY
	x1 := x0 + cw
	y1 := y0 + ch

	// Border & accent RGB
	accHex := st.DominantHex
	if cfg.BorderMode == "static" {
		accHex = cfg.BorderColor
	} else if accHex == "" {
		accHex = "#38bdf8"
	}
	if st.UrgentRed {
		accHex = "#ef4444"
	}
	ar, ag, ab := isl2ParseHexRGB(accHex, 56, 189, 248)
	isGlass := cfg.Material == "liquid_glass"

	// Anti-aliased SDF rounded rectangle + optional Liquid Glass cursor sheen
	drawCapsulePixel := func(px, py int, d float64) {
		if d > 1.2 {
			return
		}
		cov := 1.0
		if d > -0.5 {
			cov = math.Max(0, math.Min(1, 0.5-d))
		}
		var br, bg, bb, ba float64
		if isGlass {
			br, bg, bb, ba = 22, 26, 38, 0.78
			// Subtle inner edge rim
			if d > -2.2 {
				rim := (d + 2.2) / 2.2
				br += 55 * rim
				bg += 62 * rim
				bb += 78 * rim
				ba = math.Min(0.95, ba+0.15*rim)
			}
			// Cursor-tracking colored specular sheen
			if cfg.GlassSheenEnabled && mouseIn {
				dist := math.Hypot(float64(px-int(mouseX)), float64(py-int(mouseY)))
				if dist < 90 {
					glow := (1.0 - dist/90.0)
					glow *= glow * 0.42
					br = br*(1-glow) + float64(ar)*glow
					bg = bg*(1-glow) + float64(ag)*glow
					bb = bb*(1-glow) + float64(ab)*glow
				}
			}
		} else {
			// Classic Pitch Black #0A0A0C + configurable border
			br, bg, bb, ba = 10, 10, 12, 0.96
			bw := cfg.BorderWidth
			if bw <= 0 {
				bw = 1.0
			}
			if d > -(bw + 0.6) {
				br = float64(ar)
				bg = float64(ag)
				bb = float64(ab)
				ba = 0.88
			}
		}
		a := uint32(math.Round(ba * cov * 255.0))
		if a == 0 {
			return
		}
		// Premultiplied BGRA for UpdateLayeredWindow
		pr := uint32(math.Min(255, br) * float64(a) / 255.0)
		pg := uint32(math.Min(255, bg) * float64(a) / 255.0)
		pb := uint32(math.Min(255, bb) * float64(a) / 255.0)
		pixels[py*isl2CanvasW+px] = (a << 24) | (pr << 16) | (pg << 8) | pb
	}

	// Render Primary Capsule
	halfW := float64(cw) / 2.0
	halfH := float64(ch) / 2.0
	fCX := float64(x0) + halfW
	fCY := float64(y0) + halfH
	for py := maxInt(0, y0-2); py < minInt(isl2CanvasH, y1+2); py++ {
		for px := maxInt(0, x0-2); px < minInt(isl2CanvasW, x1+2); px++ {
			qx := math.Abs(float64(px)+0.5-fCX) - (halfW - rad)
			qy := math.Abs(float64(py)+0.5-fCY) - (halfH - rad)
			d := math.Hypot(math.Max(qx, 0), math.Max(qy, 0)) + math.Min(math.Max(qx, qy), 0) - rad
			drawCapsulePixel(px, py, d)
		}
	}

	// Render Detached Second Bubble (Dual Activity)
	bubR := int32(ch / 2)
	if bubR > 20 {
		bubR = 20
	}
	bubCX := int32(x1) + 10 + bubR
	bubCY := int32(y0) + int32(ch/2)
	if st.BubbleActive {
		for py := maxInt(0, int(bubCY-bubR)-2); py < minInt(isl2CanvasH, int(bubCY+bubR)+2); py++ {
			for px := maxInt(0, int(bubCX-bubR)-2); px < minInt(isl2CanvasW, int(bubCX+bubR)+2); px++ {
				d := math.Hypot(float64(px)+0.5-float64(bubCX), float64(py)+0.5-float64(bubCY)) - float64(bubR)
				drawCapsulePixel(px, py, d)
			}
		}
	}

	// Draw 5-bar animated equalizer on right side when playing music
	if st.IsPlaying {
		for b := 0; b < 5; b++ {
			amp := 0.35 + 0.65*math.Abs(math.Sin(phase+float64(b)*0.95))
			bh := int(math.Round(float64(ch-14) * amp))
			if bh < 4 {
				bh = 4
			}
			bx := x1 - 24 + b*4
			by0 := y0 + (ch-bh)/2
			for py := by0; py < by0+bh && py < isl2CanvasH; py++ {
				for px := bx; px < bx+2 && px < isl2CanvasW; px++ {
					pixels[py*isl2CanvasW+px] = (255 << 24) | (uint32(ar) << 16) | (uint32(ag) << 8) | uint32(ab)
				}
			}
		}
	}

	// Update live hit-test bounds atomically
	m.mu.Lock()
	m.capLeft = int32(x0)
	m.capTop = int32(y0)
	m.capRight = int32(x1)
	m.capBottom = int32(y1)
	m.bubActive = st.BubbleActive
	m.bubCX = bubCX
	m.bubCY = bubCY
	m.bubR = bubR
	m.mu.Unlock()

	scrW, _, _ := procIslGetSystemMetrics.Call(0)
	if scrW == 0 {
		scrW = 1920
	}
	winPt := islPoint{
		X: int32((int(scrW)-isl2CanvasW)/2) + int32(math.Round(cfg.OffsetX)),
		Y: 0,
	}
	winSz := islSize{CX: isl2CanvasW, CY: isl2CanvasH}
	srcPt := islPoint{X: 0, Y: 0}
	var bf struct {
		BlendOp             byte
		BlendFlags          byte
		SourceConstantAlpha byte
		AlphaFormat         byte
	}
	bf.BlendOp = islAcSrcOver
	bf.SourceConstantAlpha = 255
	bf.AlphaFormat = islAcSrcAlpha

	scrDC, _, _ := procIslGetDC.Call(0)
	_, _, _ = procIslUpdateLayeredWindow.Call(
		hwnd,
		scrDC,
		uintptr(unsafe.Pointer(&winPt)),
		uintptr(unsafe.Pointer(&winSz)),
		memDC,
		uintptr(unsafe.Pointer(&srcPt)),
		0,
		uintptr(unsafe.Pointer(&bf)),
		islUlwAlpha,
	)
	_, _, _ = procIslReleaseDC.Call(0, scrDC)

	if !m.active.Load() {
		_, _, _ = procIslShowWindow.Call(hwnd, islSwShowNA)
		m.active.Store(true)
	}
}


// ---------- Real Windows GSMTC Album Cover Thumbnail ----------

func fetchWindowsGSMTCThumbnailOS() []byte {
	ps := `
$ErrorActionPreference='SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`1" + `' })[0]
function Await($op, $t) { $t2 = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $t2.Wait(2800) | Out-Null; if ($t2.IsCompleted) { return $t2.Result }; return $null }
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
if (-not $mgr) { exit }
$sess = $null
$all = $mgr.GetSessions()
if ($all) {
  foreach ($cand in $all) {
    $pb = $cand.GetPlaybackInfo()
    if ($pb -and ($pb.PlaybackStatus -eq 4 -or $pb.PlaybackStatus.ToString() -eq 'Playing')) { $sess = $cand; break }
  }
}
if (-not $sess) { $sess = $mgr.GetCurrentSession() }
if (-not $sess -and $all -and $all.Count -gt 0) { $sess = $all[0] }
if (-not $sess) { exit }
$props = Await ($sess.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
if (-not $props -or -not $props.Thumbnail) { exit }
$stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
if (-not $stream) { exit }
$netStream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
$ms = New-Object System.IO.MemoryStream
$netStream.CopyTo($ms)
[Convert]::ToBase64String($ms.ToArray())
`
	out, err := runHiddenPowerShell(ps)
	if err != nil {
		return nil
	}
	trimmed := strings.TrimSpace(out)
	if len(trimmed) < 64 {
		return nil
	}
	raw, err := base64.StdEncoding.DecodeString(trimmed)
	if err != nil {
		return nil
	}
	return raw
}

// ---------- Real Windows Fullscreen Game / App Detector ----------
// CRITICAL FIX (H26.12.3): Exclude Luma OS's own fullscreen shell / WebView2 / browser window
// so Dynamic Island 2.0 NEVER hides itself while the user is using Luma OS!

func isLumaOrDesktopWindow(hwnd uintptr) bool {
	if hwnd == 0 {
		return true
	}
	// 1. Exclude our own Luma OS Go/WebView2 process
	var pid uint32
	_, _, _ = procIsl2GetWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	if pid != 0 && int(pid) == os.Getpid() {
		return true
	}
	// 2. Exclude Windows shell / desktop / Dynamic Island classes
	var clsBuf [128]uint16
	n, _, _ := procIsl2GetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&clsBuf[0])), uintptr(len(clsBuf)))
	if n > 0 {
		cls := syscall.UTF16ToString(clsBuf[:n])
		switch cls {
		case "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd",
			"LumaDynamicIslandV2ZeroFlicker", "TaskListThumbnailWnd",
			"Windows.UI.Core.CoreWindow", "XamlExplorerHostIslandWindow",
			"ApplicationManager_DesktopShellWindow":
			return true
		}
	}
	// 3. Exclude any Edge/Chrome/WebView2 window hosting Luma OS UI (fullscreen desktop mode!)
	var titleBuf [256]uint16
	tn, _, _ := procIsl2GetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&titleBuf[0])), uintptr(len(titleBuf)))
	if tn > 0 {
		lowTitle := strings.ToLower(syscall.UTF16ToString(titleBuf[:tn]))
		if strings.Contains(lowTitle, "luma os") ||
			strings.Contains(lowTitle, "luma_os") ||
			strings.Contains(lowTitle, "luma horizon") ||
			strings.Contains(lowTitle, "127.0.0.1:") ||
			strings.Contains(lowTitle, "localhost:") {
			return true
		}
	}
	return false
}

func detectFullscreenGameOS() bool {
	fg, _, _ := procIslGetForegroundWindow.Call()
	if isLumaOrDesktopWindow(fg) {
		return false
	}

	// Authoritative Windows Shell check: QUNS_RUNNING_D3D_FULL_SCREEN (3) = true exclusive Direct3D/Vulkan game!
	var quns uint32
	if hr, _, _ := procIsl2SHQueryUserNotifState.Call(uintptr(unsafe.Pointer(&quns))); hr == 0 {
		if quns == 3 {
			return true
		}
		// QUNS_ACCEPTS_NOTIFICATIONS (5) means normal desktop state, unless a borderless game covers full screen
		if quns == 5 {
			// Check if foreground is a borderless fullscreen game (exclude normal browsers/Explorer)
			var clsBuf [128]uint16
			cn, _, _ := procIsl2GetClassNameW.Call(fg, uintptr(unsafe.Pointer(&clsBuf[0])), uintptr(len(clsBuf)))
			if cn > 0 {
				cls := syscall.UTF16ToString(clsBuf[:cn])
				if cls == "Chrome_WidgetWin_1" || cls == "MozillaWindowClass" || cls == "CabinetWClass" || cls == "ApplicationFrameWindow" {
					return false
				}
			}
		}
	}

	var r islRect
	ok, _, _ := procIslGetWindowRect.Call(fg, uintptr(unsafe.Pointer(&r)))
	if ok == 0 {
		return false
	}
	scrW, _, _ := procIslGetSystemMetrics.Call(0)
	scrH, _, _ := procIslGetSystemMetrics.Call(1)
	if scrW == 0 || scrH == 0 {
		return false
	}
	w := int(r.Right - r.Left)
	h := int(r.Bottom - r.Top)
	// Fullscreen coverage check (within 4px tolerance) for non-Luma borderless fullscreen games
	return r.Left <= 2 && r.Top <= 2 && w >= int(scrW)-4 && h >= int(scrH)-4
}

// ---------- Real Windows USB Removable Drive Detector ----------

func listRemovableDriveLettersOS() []string {
	mask, _, _ := procIsl2GetLogicalDrives.Call()
	if mask == 0 {
		return nil
	}
	var drives []string
	for i := 0; i < 26; i++ {
		if (mask & (1 << uint(i))) == 0 {
			continue
		}
		letter := string(rune('A'+i)) + ":\\"
		ptr, _ := syscall.UTF16PtrFromString(letter)
		dt, _, _ := procIsl2GetDriveTypeW.Call(uintptr(unsafe.Pointer(ptr)))
		if dt == isl2DriveRemov {
			drives = append(drives, string(rune('A'+i))+":")
		}
	}
	return drives
}
