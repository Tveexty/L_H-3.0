//go:build !windows

package core

func speakNativeTextAsync(_ string) bool {
	return false
}
