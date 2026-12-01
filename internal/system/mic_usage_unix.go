//go:build !windows

package system

func detectRealMicInUseNative() (bool, []string) {
	return false, []string{}
}
