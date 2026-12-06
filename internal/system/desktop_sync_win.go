//go:build windows

package system

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var (
	dsShell32DLL          = syscall.NewLazyDLL("shell32.dll")
	dsProcSHFileOperation = dsShell32DLL.NewProc("SHFileOperationW")
)

func getWindowsDesktopDirs() (string, []string) {
	dirs := make([]string, 0, 2)
	seen := map[string]bool{}
	add := func(p string) {
		p = strings.TrimSpace(p)
		if p == "" {
			return
		}
		clean := filepath.Clean(p)
		low := strings.ToLower(clean)
		if seen[low] {
			return
		}
		if st, err := os.Stat(clean); err == nil && st.IsDir() {
			seen[low] = true
			dirs = append(dirs, clean)
		}
	}

	userDesktop := ""
	// Check OneDrive Desktop redirection first if present, then standard %USERPROFILE%\Desktop
	if od := os.Getenv("OneDrive"); od != "" {
		cand := filepath.Join(od, "Desktop")
		if st, err := os.Stat(cand); err == nil && st.IsDir() {
			userDesktop = cand
			add(cand)
		}
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		cand := filepath.Join(home, "Desktop")
		if userDesktop == "" {
			userDesktop = cand
		}
		add(cand)
	}
	if up := os.Getenv("USERPROFILE"); up != "" {
		cand := filepath.Join(up, "Desktop")
		if userDesktop == "" {
			userDesktop = cand
		}
		add(cand)
	}
	if pub := os.Getenv("PUBLIC"); pub != "" {
		add(filepath.Join(pub, "Desktop"))
	} else {
		add(`C:\Users\Public\Desktop`)
	}
	return userDesktop, dirs
}

func extractWindowsDesktopIconsBatch(paths []string) map[string]string {
	out := map[string]string{}
	if len(paths) == 0 {
		return out
	}
	if len(paths) > 36 {
		paths = paths[:36]
	}
	rawJSON, err := json.Marshal(paths)
	if err != nil {
		return out
	}
	psScript := `$ErrorActionPreference='SilentlyContinue'
Add-Type -AssemblyName System.Drawing
$paths = ConvertFrom-Json $env:LUMA_DESK_ICON_PATHS
$res = @{}
foreach ($p in $paths) {
  try {
    if (Test-Path -LiteralPath $p) {
      $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($p)
      if ($ico -ne $null) {
        $bmp = $ico.ToBitmap()
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $b64 = [Convert]::ToBase64String($ms.ToArray())
        $res[$p.ToLower()] = "data:image/png;base64," + $b64
        $ms.Dispose(); $bmp.Dispose(); $ico.Dispose()
      }
    }
  } catch {}
}
$res | ConvertTo-Json -Compress`

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", psScript)
	cmd.Env = append(os.Environ(), "LUMA_DESK_ICON_PATHS="+string(rawJSON))
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	var stdout bytes.Buffer
	cmd.Stdout = &stdout
	if err := cmd.Run(); err != nil {
		return out
	}
	_ = json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &out)
	return out
}

func openDesktopPathNative(p string) error {
	cmd := exec.Command("cmd.exe", "/c", "start", "", p)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Start()
}

func revealDesktopPathNative(p string) error {
	cmd := exec.Command("explorer.exe", "/select,"+filepath.Clean(p))
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return cmd.Start()
}

// recycleDesktopPathNative moves a desktop file/folder safely into the Windows Recycle Bin (FOF_ALLOWUNDO).
func recycleDesktopPathNative(p string) error {
	type shFileOpStructW struct {
		Hwnd                  uintptr
		Func                  uint32
		From                  *uint16
		To                    *uint16
		Flags                 uint16
		AnyOperationsAborted  int32
		NameMappings          uintptr
		ProgressTitle         *uint16
	}
	const (
		foDelete           = 0x0003
		fofSilent          = 0x0004
		fofNoConfirmation  = 0x0010
		fofAllowUndo       = 0x0040
		fofNoErrorUI       = 0x0400
	)
	clean := filepath.Clean(p)
	u16, err := syscall.UTF16FromString(clean)
	if err != nil {
		return err
	}
	// SHFileOperationW requires double null termination!
	u16 = append(u16, 0)
	op := shFileOpStructW{
		Func:  foDelete,
		From:  &u16[0],
		Flags: fofAllowUndo | fofNoConfirmation | fofSilent | fofNoErrorUI,
	}
	ret, _, _ := dsProcSHFileOperation.Call(uintptr(unsafe.Pointer(&op)))
	if ret != 0 {
		// Fallback only if Recycle Bin API refused (e.g. network drive)
		return os.RemoveAll(clean)
	}
	return nil
}
