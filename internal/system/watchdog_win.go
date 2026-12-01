//go:build windows

package system

import (
	"os/exec"
	"strconv"
	"syscall"
	"unsafe"
)

var (
	wdKernel32DLL           = syscall.NewLazyDLL("kernel32.dll")
	wdProcOpenProcess       = wdKernel32DLL.NewProc("OpenProcess")
	wdProcGetExitCodeProc   = wdKernel32DLL.NewProc("GetExitCodeProcess")
	wdProcTerminateProcess  = wdKernel32DLL.NewProc("TerminateProcess")
	wdProcCloseHandle       = wdKernel32DLL.NewProc("CloseHandle")
)

const (
	wdProcessQueryLimitedInfo = 0x1000
	wdProcessTerminate        = 0x0001
	wdStillActive             = 259
	wdCreateNoWindow          = 0x08000000
	wdDetachedProcess         = 0x00000008
)

func isProcessAliveNative(pid int) bool {
	if pid <= 0 {
		return false
	}
	h, _, _ := wdProcOpenProcess.Call(wdProcessQueryLimitedInfo, 0, uintptr(pid))
	if h == 0 {
		return false
	}
	defer wdProcCloseHandle.Call(h)
	var code uint32
	r, _, _ := wdProcGetExitCodeProc.Call(h, uintptr(unsafe.Pointer(&code)))
	return r != 0 && code == wdStillActive
}

func terminateHungProcessNative(pid int) {
	if pid <= 0 {
		return
	}
	h, _, _ := wdProcOpenProcess.Call(wdProcessTerminate, 0, uintptr(pid))
	if h == 0 {
		return
	}
	defer wdProcCloseHandle.Call(h)
	_, _, _ = wdProcTerminateProcess.Call(h, 1)
}

func spawnDetachedWatchdogNative(exePath string, targetPID int, httpPort int) (int, error) {
	cmd := exec.Command(
		exePath,
		"-watchdog-monitor",
		"-watch-pid", strconv.Itoa(targetPID),
		"-watch-port", strconv.Itoa(httpPort),
		"-watch-exe", exePath,
	)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: wdCreateNoWindow | wdDetachedProcess,
	}
	if err := cmd.Start(); err != nil {
		return 0, err
	}
	pid := 0
	if cmd.Process != nil {
		pid = cmd.Process.Pid
		_ = cmd.Process.Release()
	}
	return pid, nil
}

func spawnRecoveredShellNative(exePath string) (int, error) {
	cmd := exec.Command(exePath, "-watchdog-recovered")
	cmd.SysProcAttr = &syscall.SysProcAttr{
		CreationFlags: wdDetachedProcess,
	}
	if err := cmd.Start(); err != nil {
		return 0, err
	}
	pid := 0
	if cmd.Process != nil {
		pid = cmd.Process.Pid
		_ = cmd.Process.Release()
	}
	return pid, nil
}
