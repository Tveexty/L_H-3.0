//go:build windows

package system

import (
	"bytes"
	"context"
	"os/exec"
	"syscall"
	"time"
	"unsafe"
)

var (
	sysAdvapi32DLL           = syscall.NewLazyDLL("advapi32.dll")
	sysProcOpenProcessToken  = sysAdvapi32DLL.NewProc("OpenProcessToken")
	sysProcGetTokenInfo      = sysAdvapi32DLL.NewProc("GetTokenInformation")
	sysKernel32DLL           = syscall.NewLazyDLL("kernel32.dll")
	sysProcGetCurrentProcess = sysKernel32DLL.NewProc("GetCurrentProcess")
	sysUser32DLL             = syscall.NewLazyDLL("user32.dll")
	sysProcFindWindowW       = sysUser32DLL.NewProc("FindWindowW")
	sysProcShowWindow        = sysUser32DLL.NewProc("ShowWindow")
)

const (
	sysTokenQuery     = 0x0008
	sysTokenElevation = 20
	sysSwShow         = 5
)

func runHiddenPowerShell(script string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", script)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	err := cmd.Run()
	return out.String(), err
}

func hideCmdWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}

func isProcessElevatedWin() bool {
	hProc, _, _ := sysProcGetCurrentProcess.Call()
	if hProc == 0 {
		return false
	}
	var token syscall.Handle
	r, _, _ := sysProcOpenProcessToken.Call(hProc, sysTokenQuery, uintptr(unsafe.Pointer(&token)))
	if r == 0 || token == 0 {
		return false
	}
	defer syscall.CloseHandle(token)
	var elevation uint32
	var retLen uint32
	r2, _, _ := sysProcGetTokenInfo.Call(
		uintptr(token),
		sysTokenElevation,
		uintptr(unsafe.Pointer(&elevation)),
		uintptr(unsafe.Sizeof(elevation)),
		uintptr(unsafe.Pointer(&retLen)),
	)
	return r2 != 0 && elevation != 0
}

// RestoreWindowsTaskbarEmergency restores Windows Shell_TrayWnd if Watchdog or Lock Recovery triggers.
func RestoreWindowsTaskbarEmergency() {
	for _, cls := range []string{"Shell_TrayWnd", "Shell_SecondaryTrayWnd"} {
		if ptr, err := syscall.UTF16PtrFromString(cls); err == nil {
			hwnd, _, _ := sysProcFindWindowW.Call(uintptr(unsafe.Pointer(ptr)), 0)
			if hwnd != 0 {
				_, _, _ = sysProcShowWindow.Call(hwnd, sysSwShow)
			}
		}
	}
}
