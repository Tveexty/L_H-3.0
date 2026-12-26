//go:build windows

package core

import (
	"errors"
	"path/filepath"
	"syscall"
	"unsafe"

	"github.com/Tveexty/L_H-3.0/products"
	webview "github.com/jchv/go-webview2"
)

func appWindow(app products.Addon, profile, url string) error {
	// Independent taskbar grouping and a per-app WebView profile. No shell hooks.
	model, _ := syscall.UTF16PtrFromString("Luma.Desktop." + app.ID)
	syscall.NewLazyDLL("shell32.dll").NewProc("SetCurrentProcessExplicitAppUserModelID").Call(uintptr(unsafe.Pointer(model)))
	width, height := uint(1360), uint(870)
	if app.ID == "calculator" {
		width, height = 540, 730
	}
	for i, v := range []*uint{&width, &height} {
		screen, _, _ := procGetSystemMetrics.Call(uintptr(i))
		if screen > 200 && *v > uint(screen)-88 {
			*v = uint(screen) - 88
		}
	}
	w := webview.NewWithOptions(webview.WebViewOptions{
		DataPath: filepath.Join(profile, "WebView2"), AutoFocus: true,
		WindowOptions: webview.WindowOptions{Title: app.Name, Width: width, Height: height, IconId: 1, Center: true},
	})
	if w == nil {
		return errors.New("Не удалось открыть окно. Установите Microsoft Edge WebView2 Runtime.")
	}
	defer w.Destroy()
	w.Navigate(url)
	w.Run()
	return nil
}
func ShowAppError(err error) {
	title, _ := syscall.UTF16PtrFromString("Luma")
	msg, _ := syscall.UTF16PtrFromString(err.Error())
	user32WinDLL.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(msg)), uintptr(unsafe.Pointer(title)), 16)
}

func foregroundProcessID() uint32 {
	hwnd, _, _ := procGetForegroundWindow.Call()
	var pid uint32
	if hwnd != 0 {
		procGetWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	}
	return pid
}
