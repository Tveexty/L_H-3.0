//go:build !windows

package system

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"fmt"
	"io"
	"os"
)

func faceIDEncryptionName() string {
	return "AES-256-GCM (Локальный ключ устройства)"
}

func localUnixKey() []byte {
	host, _ := os.Hostname()
	h := sha256.Sum256([]byte("luma-os-2.0-faceid-local-vault::" + host))
	return h[:]
}

func dpapiProtectBytes(plain []byte) ([]byte, error) {
	block, err := aes.NewCipher(localUnixKey())
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plain, nil), nil
}

func dpapiUnprotectBytes(data []byte) ([]byte, error) {
	block, err := aes.NewCipher(localUnixKey())
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	ns := gcm.NonceSize()
	if len(data) < ns {
		return nil, fmt.Errorf("short vault payload")
	}
	return gcm.Open(nil, data[:ns], data[ns:], nil)
}
