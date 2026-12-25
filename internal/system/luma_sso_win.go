//go:build windows

package system

import (
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"
)

var lumaSsoEntropy = []byte("Luma-OS-SSO-v1")

func lumaSsoFilePath() (string, error) {
	dir, err := lumaSsoDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "sso_session.dat"), nil
}

func readLumaSsoRaw() ([]byte, error) {
	path, err := lumaSsoFilePath()
	if err != nil {
		return nil, err
	}
	cipher, err := os.ReadFile(path)
	if err != nil || len(cipher) == 0 {
		return nil, err
	}
	var inBlob, entBlob, outBlob dataBlob
	inBlob.cbData = uint32(len(cipher))
	inBlob.pbData = &cipher[0]
	entBlob.cbData = uint32(len(lumaSsoEntropy))
	entBlob.pbData = &lumaSsoEntropy[0]
	r, _, callErr := procCryptUnprotectData.Call(
		uintptr(unsafe.Pointer(&inBlob)),
		0,
		uintptr(unsafe.Pointer(&entBlob)),
		0, 0,
		0x01, // CRYPTPROTECT_UI_FORBIDDEN
		uintptr(unsafe.Pointer(&outBlob)),
	)
	runtime.KeepAlive(cipher)
	runtime.KeepAlive(lumaSsoEntropy)
	if r == 0 {
		return nil, callErr
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(outBlob.pbData)))
	res := make([]byte, outBlob.cbData)
	copy(res, unsafe.Slice(outBlob.pbData, outBlob.cbData))
	return res, nil
}

func writeLumaSsoRaw(plain []byte) error {
	path, err := lumaSsoFilePath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	var inBlob, entBlob, outBlob dataBlob
	inBlob.cbData = uint32(len(plain))
	inBlob.pbData = &plain[0]
	entBlob.cbData = uint32(len(lumaSsoEntropy))
	entBlob.pbData = &lumaSsoEntropy[0]
	desc, _ := syscall.UTF16PtrFromString("Luma ID SSO")
	r, _, callErr := procCryptProtectData.Call(
		uintptr(unsafe.Pointer(&inBlob)),
		uintptr(unsafe.Pointer(desc)),
		uintptr(unsafe.Pointer(&entBlob)),
		0, 0,
		0x01, // CRYPTPROTECT_UI_FORBIDDEN
		uintptr(unsafe.Pointer(&outBlob)),
	)
	runtime.KeepAlive(plain)
	runtime.KeepAlive(lumaSsoEntropy)
	runtime.KeepAlive(desc)
	if r == 0 {
		return callErr
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(outBlob.pbData)))
	cipher := make([]byte, outBlob.cbData)
	copy(cipher, unsafe.Slice(outBlob.pbData, outBlob.cbData))
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, cipher, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
