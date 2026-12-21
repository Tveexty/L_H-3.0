//go:build !windows

package system

import "os/exec"

func detectInstalledBrowsers() []DetectedBrowser {
	out := []DetectedBrowser{
		{ID: "luma_browser", Name: "Luma Browser (Chromium)", ExecPath: "", Installed: true, IsBuiltin: true, Icon: "Globe"},
		{ID: "system_default", Name: "Системный браузер по умолчанию", ExecPath: "", Installed: true, IsBuiltin: false, Icon: "ExternalLink"},
	}
	candidates := []struct {
		id, name, icon, bin string
	}{
		{"chrome", "Google Chrome", "Chrome", "google-chrome"},
		{"firefox", "Mozilla Firefox", "Flame", "firefox"},
		{"edge", "Microsoft Edge", "Globe", "microsoft-edge"},
		{"brave", "Brave", "Shield", "brave-browser"},
		{"opera", "Opera", "Globe", "opera"},
		{"vivaldi", "Vivaldi", "Globe", "vivaldi"},
	}
	for _, c := range candidates {
		path, err := exec.LookPath(c.bin)
		out = append(out, DetectedBrowser{
			ID:        c.id,
			Name:      c.name,
			ExecPath:  path,
			Installed: err == nil && path != "",
			IsBuiltin: false,
			Icon:      c.icon,
		})
	}
	return out
}

func openURLWithExternalBrowser(urlStr, exePath string) error {
	if exePath != "" {
		return exec.Command(exePath, urlStr).Start()
	}
	return exec.Command("xdg-open", urlStr).Start()
}

func openWindowsDefaultAppsSettings() error {
	return nil
}
