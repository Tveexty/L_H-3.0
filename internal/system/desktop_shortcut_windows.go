package system

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"

	"github.com/Tveexty/L_H-3.0/products"
)

func programShortcut(id, path string, create bool) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return
	}
	dir = filepath.Join(dir, "Microsoft", "Windows", "Start Menu", "Programs", "Luma")
	link := filepath.Join(dir, products.Addons()[id].Name+".lnk")
	if !create {
		_ = os.Remove(link)
		return
	}
	if os.MkdirAll(dir, 0700) != nil {
		return
	}
	// Only trusted registry names and paths are used, passed as environment values.
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), "-NoProfile", "-NonInteractive", "-Command",
		"$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LUMA_LINK);$s.TargetPath=$env:LUMA_PROGRAM;$s.WorkingDirectory=[IO.Path]::GetDirectoryName($env:LUMA_PROGRAM);$s.Save()")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	cmd.Env = append(os.Environ(), "LUMA_LINK="+link, "LUMA_PROGRAM="+path)
	_ = cmd.Run()
}
