//go:build !windows

package system

import (
	"os"
	"os/exec"
	"strconv"
	"syscall"
)

func isProcessAliveNative(pid int) bool {
	if pid <= 0 {
		return false
	}
	p, err := os.FindProcess(pid)
	if err != nil {
		return false
	}
	return p.Signal(syscall.Signal(0)) == nil
}

func terminateHungProcessNative(pid int) {
	if pid <= 0 {
		return
	}
	if p, err := os.FindProcess(pid); err == nil {
		_ = p.Kill()
	}
}

func spawnDetachedWatchdogNative(exePath string, targetPID int, httpPort int) (int, error) {
	cmd := exec.Command(
		exePath,
		"-watchdog-monitor",
		"-watch-pid", strconv.Itoa(targetPID),
		"-watch-port", strconv.Itoa(httpPort),
		"-watch-exe", exePath,
	)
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
