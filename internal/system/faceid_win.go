//go:build windows

package system

import (
	"fmt"
	"syscall"
	"unsafe"
)

var (
	dpapiCrypt32           = syscall.NewLazyDLL("crypt32.dll")
	dpapiKernel32          = syscall.NewLazyDLL("kernel32.dll")
	procCryptProtectData   = dpapiCrypt32.NewProc("CryptProtectData")
	procCryptUnprotectData = dpapiCrypt32.NewProc("CryptUnprotectData")
	procLocalFree          = dpapiKernel32.NewProc("LocalFree")
)

type dataBlob struct {
	cbData uint32
	pbData *byte
}

func faceIDEncryptionName() string {
	return "Windows DPAPI (Локальный аппаратный ключ)"
}

func dpapiProtectBytes(plain []byte) ([]byte, error) {
	if len(plain) == 0 {
		return nil, fmt.Errorf("empty payload")
	}
	var inBlob, outBlob dataBlob
	inBlob.cbData = uint32(len(plain))
	inBlob.pbData = &plain[0]
	desc, _ := syscall.UTF16PtrFromString("LumaOS FaceID Biometric Vault")
	r, _, err := procCryptProtectData.Call(
		uintptr(unsafe.Pointer(&inBlob)),
		uintptr(unsafe.Pointer(desc)),
		0, 0, 0,
		0x01, // CRYPTPROTECT_UI_FORBIDDEN
		uintptr(unsafe.Pointer(&outBlob)),
	)
	if r == 0 {
		return nil, err
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(outBlob.pbData)))
	res := make([]byte, outBlob.cbData)
	copy(res, unsafe.Slice(outBlob.pbData, outBlob.cbData))
	return res, nil
}

func dpapiUnprotectBytes(cipher []byte) ([]byte, error) {
	if len(cipher) == 0 {
		return nil, fmt.Errorf("empty cipher")
	}
	var inBlob, outBlob dataBlob
	inBlob.cbData = uint32(len(cipher))
	inBlob.pbData = &cipher[0]
	r, _, err := procCryptUnprotectData.Call(
		uintptr(unsafe.Pointer(&inBlob)),
		0, 0, 0, 0,
		0x01, // CRYPTPROTECT_UI_FORBIDDEN
		uintptr(unsafe.Pointer(&outBlob)),
	)
	if r == 0 {
		return nil, err
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(outBlob.pbData)))
	res := make([]byte, outBlob.cbData)
	copy(res, unsafe.Slice(outBlob.pbData, outBlob.cbData))
	return res, nil
}
