//go:build !windows

package system

import (
	"fmt"
	"os"
	"path/filepath"
)

func discoverWallpaperEnginePaths(customPath string) (exePath string, weRoot string, steamRoots []string) {
	home, _ := os.UserHomeDir()
	for _, cand := range []string{
		customPath,
		filepath.Join(home, ".steam", "steam"),
		filepath.Join(home, ".local", "share", "Steam"),
	} {
		if cand == "" {
			continue
		}
		for _, lib := range parseSteamLibraryDirs(cand) {
			steamRoots = append(steamRoots, lib)
		}
	}
	return "", customPath, steamRoots
}

func isWallpaperEngineRunningNative() bool {
	return false
}

func runWallpaperEngineControlNative(exePath string, action string, wallpaperDir string) error {
	return fmt.Errorf("Wallpaper Engine CLI доступен в Windows")
}

func captureWallpaperEngineWorkerWFrameNative() ([]byte, error) {
	return nil, fmt.Errorf("WorkerW доступен только в Windows")
}
