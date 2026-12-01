//go:build !windows

package system

import (
	"errors"
	"os/exec"
)

func runHiddenPowerShell(_ string) (string, error) {
	return "", errors.New("powershell is only available on Windows")
}

func hideCmdWindow(_ *exec.Cmd) {}

func isProcessElevatedWin() bool {
	return false
}

// RestoreWindowsTaskbarEmergency is a no-op on non-Windows platforms.
func RestoreWindowsTaskbarEmergency() {}
