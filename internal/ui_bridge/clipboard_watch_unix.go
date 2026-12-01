//go:build !windows

package uibridge

func startNativeClipboardWatcherOnce() {}

func setNativeClipboardText(_ string) error {
	return nil
}

func copyFileBatchToClipboardNative(_ []string) error {
	return nil
}
