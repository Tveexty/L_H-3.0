//go:build windows

package system

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
)

func firstExistingFile(paths []string) string {
	for _, p := range paths {
		if p == "" {
			continue
		}
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}

func detectInstalledBrowsers() []DetectedBrowser {
	pf := os.Getenv("ProgramFiles")
	pf86 := os.Getenv("ProgramFiles(x86)")
	local := os.Getenv("LOCALAPPDATA")

	defs := []struct {
		id    string
		name  string
		icon  string
		paths []string
	}{
		{
			id: "chrome", name: "Google Chrome", icon: "Chrome",
			paths: []string{
				filepath.Join(pf, "Google", "Chrome", "Application", "chrome.exe"),
				filepath.Join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
				filepath.Join(local, "Google", "Chrome", "Application", "chrome.exe"),
			},
		},
		{
			id: "edge", name: "Microsoft Edge", icon: "Globe",
			paths: []string{
				filepath.Join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
				filepath.Join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
			},
		},
		{
			id: "firefox", name: "Mozilla Firefox", icon: "Flame",
			paths: []string{
				filepath.Join(pf, "Mozilla Firefox", "firefox.exe"),
				filepath.Join(pf86, "Mozilla Firefox", "firefox.exe"),
				filepath.Join(local, "Mozilla Firefox", "firefox.exe"),
			},
		},
		{
			id: "yandex", name: "Яндекс Браузер", icon: "Compass",
			paths: []string{
				filepath.Join(local, "Yandex", "YandexBrowser", "Application", "browser.exe"),
				filepath.Join(pf, "Yandex", "YandexBrowser", "Application", "browser.exe"),
				filepath.Join(pf86, "Yandex", "YandexBrowser", "Application", "browser.exe"),
			},
		},
		{
			id: "brave", name: "Brave", icon: "Shield",
			paths: []string{
				filepath.Join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
				filepath.Join(pf86, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
				filepath.Join(local, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
			},
		},
		{
			id: "opera", name: "Opera", icon: "Globe",
			paths: []string{
				filepath.Join(local, "Programs", "Opera", "opera.exe"),
				filepath.Join(local, "Programs", "Opera", "launcher.exe"),
				filepath.Join(pf, "Opera", "opera.exe"),
			},
		},
		{
			id: "opera_gx", name: "Opera GX", icon: "Gamepad2",
			paths: []string{
				filepath.Join(local, "Programs", "Opera GX", "opera.exe"),
				filepath.Join(local, "Programs", "Opera GX", "launcher.exe"),
			},
		},
		{
			id: "vivaldi", name: "Vivaldi", icon: "Globe",
			paths: []string{
				filepath.Join(local, "Vivaldi", "Application", "vivaldi.exe"),
				filepath.Join(pf, "Vivaldi", "Application", "vivaldi.exe"),
			},
		},
		{
			id: "arc", name: "Arc", icon: "Sparkles",
			paths: []string{
				filepath.Join(local, "Microsoft", "WindowsApps", "Arc.exe"),
			},
		},
	}

	lumaExe := ""
	lumaCandidates := []string{}
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		lumaCandidates = append(lumaCandidates,
			filepath.Join(dir, "LumaBrowser.exe"),
			filepath.Join(dir, "apps", "luma_browser", "LumaBrowser.exe"),
		)
	}
	lumaCandidates = append(lumaCandidates,
		filepath.Join(local, "LumaBrowser", "LumaBrowser.exe"),
		filepath.Join(os.Getenv("APPDATA"), "LumaOS", "apps", "luma_browser", "LumaBrowser.exe"),
		"LumaBrowser.exe",
	)
	lumaExe = firstExistingFile(lumaCandidates)

	out := []DetectedBrowser{
		{ID: "luma_browser", Name: "Luma Browser 2.1.1 (Отдельное приложение)", ExecPath: lumaExe, Installed: true, IsBuiltin: true, Icon: "Globe"},
		{ID: "system_default", Name: "Браузер Windows по умолчанию", ExecPath: "", Installed: true, IsBuiltin: false, Icon: "ExternalLink"},
	}
	for _, d := range defs {
		hit := firstExistingFile(d.paths)
		out = append(out, DetectedBrowser{
			ID:        d.id,
			Name:      d.name,
			ExecPath:  hit,
			Installed: hit != "",
			IsBuiltin: false,
			Icon:      d.icon,
		})
	}
	return out
}

func openURLWithExternalBrowser(urlStr, exePath string) error {
	if exePath != "" {
		cmd := exec.Command(exePath, urlStr)
		return cmd.Start()
	}
	cmd := exec.Command("rundll32", "url.dll,FileProtocolHandler", urlStr)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Start()
}

func openWindowsDefaultAppsSettings() error {
	cmd := exec.Command("cmd.exe", "/c", "start", "", "ms-settings:defaultapps")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Start()
}
