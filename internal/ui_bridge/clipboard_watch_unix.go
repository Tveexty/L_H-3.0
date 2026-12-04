//go:build !windows

package uibridge

func startNativeClipboardWatcherOnce() {}

func NotifySnippingToolActive() {}

func GetNativeClipboardText() (string, error) {
	return "", nil
}

func SetNativeClipboardText(_ string) error {
	return nil
}

func setNativeClipboardText(_ string) error {
	return nil
}

func copyFileBatchToClipboardNative(_ []string) error {
	return nil
}
