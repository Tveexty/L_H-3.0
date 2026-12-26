package system

import (
	"crypto/ecdsa"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"
)

// Standalone programs use a PE overlay. The signature covers the original EXE,
// the identity, version, metadata length and magic. No sidecar is trusted at launch.
const DesktopProgramLimit = 48 << 20
const programMagic = "LUMAEXE2"

func verifyProgram(id string, data []byte) (string, error) {
	invalid := errors.New("Неверный файл или подпись приложения")
	a, ok := supportedApps[id]
	n := len(data)
	if !ok || n < 80 || n > DesktopProgramLimit || string(data[:2]) != "MZ" || string(data[n-72:n-64]) != programMagic {
		return "", invalid
	}
	size := int(binary.LittleEndian.Uint32(data[n-76 : n-72]))
	if size < 1 || size > 1024 || size > n-78 {
		return "", invalid
	}
	var h packageHeader
	if json.Unmarshal(data[n-76-size:n-76], &h) != nil || h.Format != 2 || h.ID != id || !versionPattern.MatchString(h.Version) || olderVersion(h.Version, a.DesktopVersion) {
		return "", invalid
	}
	digest := sha256.Sum256(data[:n-64])
	if !ecdsa.Verify(releaseKey, digest[:], new(big.Int).SetBytes(data[n-64:n-32]), new(big.Int).SetBytes(data[n-32:])) {
		return "", invalid
	}
	return h.Version, nil
}

func programPath(id string) (string, error) {
	a, ok := supportedApps[id]
	if !ok {
		return "", errors.New("Неизвестное приложение")
	}
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "Luma", "Programs", id, a.Exe), nil
}

func bundledProgram(id string) (string, error) {
	app, ok := supportedApps[id]
	if !ok {
		return "", os.ErrNotExist
	}
	exe := os.Getenv("LUMA_HOST_EXE")
	if exe == "" {
		var err error
		exe, err = os.Executable()
		if err != nil {
			return "", err
		}
	}
	return filepath.Join(filepath.Dir(exe), "Apps", app.Exe), nil
}
func programData(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(io.LimitReader(f, DesktopProgramLimit+1))
}

// Inventory is refreshed frequently. Reuse verification only for inventory, never execution.
type programStamp struct {
	path, version string
	size          int64
	modified      time.Time
}

var programCache sync.Map

func programStatus(id string, bundle bool) (string, error) {
	path, err := programPath(id)
	if bundle {
		path, err = bundledProgram(id)
	}
	if err != nil {
		return "", err
	}
	st, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	if !st.Mode().IsRegular() || st.Size() > DesktopProgramLimit {
		return "", errors.New("Некорректный файл приложения")
	}
	if prev, ok := programCache.Load(path); ok {
		stamp := prev.(programStamp)
		if st.ModTime() == stamp.modified && st.Size() == stamp.size {
			return stamp.version, nil
		}
	}
	data, err := programData(path)
	if err != nil {
		return "", err
	}
	version, err := verifyProgram(id, data)
	if err == nil {
		programCache.Store(path, programStamp{path, version, st.Size(), st.ModTime()})
	}
	return version, err
}

func installProgram(id string, data []byte) error {
	version, err := verifyProgram(id, data)
	if err != nil {
		return err
	}
	if current, e := programStatus(id, false); e == nil && olderVersion(version, current) {
		return errors.New("Уже установлена более новая версия")
	}
	path, err := programPath(id)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".install-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if err = os.Rename(f.Name(), path); err != nil {
		return errors.New("Закройте приложение перед обновлением и проверьте доступ к папке")
	}
	programCache.Delete(path)
	// The executable remains usable from the Store even if Windows disables shortcuts.
	programShortcut(id, path, true)
	return nil
}

func launchProgram(id string) error {
	path, err := programPath(id)
	if err != nil {
		return err
	}
	data, err := programData(path)
	if err != nil {
		return err
	}
	if _, err = verifyProgram(id, data); err != nil {
		return err
	}
	cmd := exec.Command(path)
	cmd.Dir = filepath.Dir(path)
	cmd.Env = append(os.Environ(), "LUMA_HOST_EXE="+path, "LUMA_SESSION_TOKEN=", "LUMA_SUPERVISOR=")
	if err = cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait()
	return nil
}
func uninstallProgram(id string) error {
	path, err := programPath(id)
	if err != nil {
		return err
	}
	if err = os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return errors.New("Закройте приложение перед удалением")
	}
	programCache.Delete(path)
	programShortcut(id, path, false)
	return nil
}
