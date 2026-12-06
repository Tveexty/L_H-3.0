//go:build windows

package system

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

var (
	weAdvapi32           = syscall.NewLazyDLL("advapi32.dll")
	weProcRegOpenKeyExW  = weAdvapi32.NewProc("RegOpenKeyExW")
	weProcRegQueryValExW = weAdvapi32.NewProc("RegQueryValueExW")
	weProcRegCloseKey    = weAdvapi32.NewProc("RegCloseKey")

	weUser32               = syscall.NewLazyDLL("user32.dll")
	weProcFindWindowW      = weUser32.NewProc("FindWindowW")
	weProcFindWindowExW    = weUser32.NewProc("FindWindowExW")
	weProcGetWindowRect    = weUser32.NewProc("GetWindowRect")
	weProcPrintWindow      = weUser32.NewProc("PrintWindow")
	weProcGetDC            = weUser32.NewProc("GetDC")
	weProcReleaseDC        = weUser32.NewProc("ReleaseDC")
	weProcGetWindowPID     = weUser32.NewProc("GetWindowThreadProcessId")

	weGdi32                = syscall.NewLazyDLL("gdi32.dll")
	weProcCreateCompatDC   = weGdi32.NewProc("CreateCompatibleDC")
	weProcCreateCompatBmp  = weGdi32.NewProc("CreateCompatibleBitmap")
	weProcSelectObject     = weGdi32.NewProc("SelectObject")
	weProcDeleteObject     = weGdi32.NewProc("DeleteObject")
	weProcDeleteDC         = weGdi32.NewProc("DeleteDC")
	weProcGetDIBits        = weGdi32.NewProc("GetDIBits")
)

func readSteamPathFromRegistry() string {
	const hkeyCurrentUser = 0x80000001
	const keyQueryValue = 0x0001
	sub, _ := syscall.UTF16PtrFromString(`Software\Valve\Steam`)
	var hKey uintptr
	r, _, _ := weProcRegOpenKeyExW.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(sub)), 0, keyQueryValue, uintptr(unsafe.Pointer(&hKey)))
	if r != 0 || hKey == 0 {
		return ""
	}
	defer weProcRegCloseKey.Call(hKey)
	valName, _ := syscall.UTF16PtrFromString("SteamPath")
	var buf [520]uint16
	sz := uint32(len(buf) * 2)
	r2, _, _ := weProcRegQueryValExW.Call(hKey, uintptr(unsafe.Pointer(valName)), 0, 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&sz)))
	if r2 != 0 {
		return ""
	}
	return filepath.Clean(syscall.UTF16ToString(buf[:]))
}

func discoverWallpaperEnginePaths(customPath string) (exePath string, weRoot string, steamRoots []string) {
	candidates := []string{}
	if regSteam := readSteamPathFromRegistry(); regSteam != "" {
		candidates = append(candidates, regSteam)
	}
	for _, drv := range []string{"C:", "D:", "E:", "F:", "G:"} {
		candidates = append(candidates,
			filepath.Join(drv, `Program Files (x86)`, "Steam"),
			filepath.Join(drv, `Program Files`, "Steam"),
			filepath.Join(drv, "Steam"),
			filepath.Join(drv, "SteamLibrary"),
			filepath.Join(drv, "Games", "SteamLibrary"),
		)
	}

	seen := map[string]bool{}
	for _, c := range candidates {
		for _, lib := range parseSteamLibraryDirs(c) {
			low := strings.ToLower(lib)
			if !seen[low] {
				seen[low] = true
				steamRoots = append(steamRoots, lib)
			}
		}
	}

	checkWE := func(dir string) bool {
		if dir == "" {
			return false
		}
		for _, bin := range []string{"wallpaper64.exe", "wallpaper32.exe"} {
			p := filepath.Join(dir, bin)
			if st, err := os.Stat(p); err == nil && !st.IsDir() {
				exePath = p
				weRoot = dir
				return true
			}
		}
		return false
	}

	if customPath != "" && checkWE(customPath) {
		return
	}
	for _, sr := range steamRoots {
		if checkWE(filepath.Join(sr, "steamapps", "common", "wallpaper_engine")) {
			return
		}
	}
	return
}

func isWallpaperEngineRunningNative() bool {
	cmd := exec.Command("tasklist.exe", "/FI", "IMAGENAME eq wallpaper64.exe", "/FI", "IMAGENAME eq wallpaper32.exe", "/NH")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.Output()
	if err != nil {
		return false
	}
	s := strings.ToLower(string(out))
	return strings.Contains(s, "wallpaper64.exe") || strings.Contains(s, "wallpaper32.exe")
}

func runWallpaperEngineControlNative(exePath string, action string, wallpaperDir string) error {
	if exePath == "" {
		return fmt.Errorf("wallpaper64.exe не найден")
	}
	var args []string
	switch action {
	case "open":
		if wallpaperDir == "" {
			return fmt.Errorf("не указана папка обоев")
		}
		args = []string{"-control", "openWallpaper", "-file", filepath.Join(wallpaperDir, "project.json")}
	case "pause":
		args = []string{"-control", "pause"}
	case "play":
		args = []string{"-control", "play"}
	case "mute":
		args = []string{"-control", "mute"}
	case "unmute":
		args = []string{"-control", "unmute"}
	case "stop":
		args = []string{"-control", "stop"}
	case "next":
		args = []string{"-control", "nextWallpaper"}
	default:
		return fmt.Errorf("неизвестная команда: %s", action)
	}
	cmd := exec.Command(exePath, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Start()
}

// findWallpaperEngineWorkerWHWND locates the Windows WorkerW surface where Wallpaper Engine paints 3D scenes.
func findWallpaperEngineWorkerWHWND() uintptr {
	workerCls, _ := syscall.UTF16PtrFromString("WorkerW")
	shellCls, _ := syscall.UTF16PtrFromString("SHELLDLL_DefView")
	var cur uintptr
	for {
		cur, _, _ = weProcFindWindowExW.Call(0, cur, uintptr(unsafe.Pointer(workerCls)), 0)
		if cur == 0 {
			break
		}
		// Check if this WorkerW hosts SHELLDLL_DefView; the sibling WorkerW right after it is Wallpaper Engine's canvas!
		defView, _, _ := weProcFindWindowExW.Call(cur, 0, uintptr(unsafe.Pointer(shellCls)), 0)
		if defView != 0 {
			sibling, _, _ := weProcFindWindowExW.Call(0, cur, uintptr(unsafe.Pointer(workerCls)), 0)
			if sibling != 0 {
				return sibling
			}
		}
	}
	progCls, _ := syscall.UTF16PtrFromString("Progman")
	prog, _, _ := weProcFindWindowW.Call(uintptr(unsafe.Pointer(progCls)), 0)
	return prog
}

// captureWallpaperEngineWorkerWFrameNative captures a fast downscaled JPEG frame of Wallpaper Engine's
// live GPU WorkerW surface via PrintWindow(PW_RENDERFULLCONTENT) so even .pkg 3D Scenes animate inside Luma OS!
func captureWallpaperEngineWorkerWFrameNative() ([]byte, error) {
	if !isWallpaperEngineRunningNative() {
		return nil, fmt.Errorf("not running")
	}
	hwnd := findWallpaperEngineWorkerWHWND()
	if hwnd == 0 {
		return nil, fmt.Errorf("WorkerW not found")
	}
	type rect struct{ Left, Top, Right, Bottom int32 }
	var rc rect
	if ok, _, _ := weProcGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&rc))); ok == 0 {
		return nil, fmt.Errorf("GetWindowRect failed")
	}
	w := int(rc.Right - rc.Left)
	h := int(rc.Bottom - rc.Top)
	if w < 160 || h < 90 || w > 7680 || h > 4320 {
		return nil, fmt.Errorf("invalid bounds")
	}

	hdcScr, _, _ := weProcGetDC.Call(hwnd)
	if hdcScr == 0 {
		return nil, fmt.Errorf("GetDC failed")
	}
	defer weProcReleaseDC.Call(hwnd, hdcScr)

	hdcMem, _, _ := weProcCreateCompatDC.Call(hdcScr)
	if hdcMem == 0 {
		return nil, fmt.Errorf("CreateCompatibleDC failed")
	}
	defer weProcDeleteDC.Call(hdcMem)

	hBmp, _, _ := weProcCreateCompatBmp.Call(hdcScr, uintptr(w), uintptr(h))
	if hBmp == 0 {
		return nil, fmt.Errorf("CreateCompatibleBitmap failed")
	}
	defer weProcDeleteObject.Call(hBmp)

	old, _, _ := weProcSelectObject.Call(hdcMem, hBmp)
	defer weProcSelectObject.Call(hdcMem, old)

	// PW_RENDERFULLCONTENT = 0x00000002 (captures DirectX/DWM composition of Wallpaper Engine!)
	const pwRenderFullContent = 2
	if ok, _, _ := weProcPrintWindow.Call(hwnd, hdcMem, pwRenderFullContent); ok == 0 {
		return nil, fmt.Errorf("PrintWindow failed")
	}

	type bmpInfoHeader struct {
		BiSize          uint32
		BiWidth         int32
		BiHeight        int32
		BiPlanes        uint16
		BiBitCount      uint16
		BiCompression   uint32
		BiSizeImage     uint32
		BiXPelsPerMeter int32
		BiYPelsPerMeter int32
		BiClrUsed       uint32
		BiClrImportant  uint32
	}
	hdr := bmpInfoHeader{
		BiSize:     40,
		BiWidth:    int32(w),
		BiHeight:   -int32(h), // top-down
		BiPlanes:   1,
		BiBitCount: 32,
	}
	raw := make([]byte, w*h*4)
	lines, _, _ := weProcGetDIBits.Call(hdcMem, hBmp, 0, uintptr(h), uintptr(unsafe.Pointer(&raw[0])), uintptr(unsafe.Pointer(&hdr)), 0)
	if lines == 0 {
		return nil, fmt.Errorf("GetDIBits failed")
	}

	// Downscale neatly to max 1280px wide for ultra-low CPU & instant local HTTP transfer
	step := 1
	if w > 1280 {
		step = (w + 1279) / 1280
	}
	ow := (w + step - 1) / step
	oh := (h + step - 1) / step
	img := image.NewRGBA(image.Rect(0, 0, ow, oh))
	for y := 0; y < oh; y++ {
		sy := y * step
		if sy >= h {
			sy = h - 1
		}
		rowOff := sy * w * 4
		for x := 0; x < ow; x++ {
			sx := x * step
			if sx >= w {
				sx = w - 1
			}
			p := rowOff + sx*4
			img.SetRGBA(x, y, color.RGBA{R: raw[p+2], G: raw[p+1], B: raw[p], A: 255})
		}
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: 78}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}
