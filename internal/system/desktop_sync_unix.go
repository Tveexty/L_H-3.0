//go:build !windows

package system

import (
	"os"
	"os/exec"
	"path/filepath"
)

func getWindowsDesktopDirs() (string, []string) {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		home = os.TempDir()
	}
	desk := filepath.Join(home, "Desktop")
	if st, err := os.Stat(desk); err == nil && st.IsDir() {
		return desk, []string{desk}
	}
	return desk, []string{}
}

func extractWindowsDesktopIconsBatch(paths []string) map[string]string {
	return map[string]string{}
}

func openDesktopPathNative(p string) error {
	return exec.Command("xdg-open", p).Start()
}

func revealDesktopPathNative(p string) error {
	return exec.Command("xdg-open", filepath.Dir(p)).Start()
}

func recycleDesktopPathNative(p string) error {
	return os.RemoveAll(p)
}
