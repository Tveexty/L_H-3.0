//go:build !windows

package system

import (
	"os"
	"path/filepath"
)

func lumaSsoFilePath() (string, error) {
	dir, err := lumaSsoDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "sso_session.json"), nil
}

func readLumaSsoRaw() ([]byte, error) {
	path, err := lumaSsoFilePath()
	if err != nil {
		return nil, err
	}
	return os.ReadFile(path)
}

func writeLumaSsoRaw(plain []byte) error {
	path, err := lumaSsoFilePath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, plain, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
