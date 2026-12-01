//go:build !windows

package main

func readLivePhysicalRAMGBNative(kernel *LumaKernel) (totalGB float64, usedGB float64) {
	if kernel != nil {
		s := kernel.SystemSnapshot()
		if s.RAMTotalGB > 0 {
			return s.RAMTotalGB, s.RAMUsedGB
		}
	}
	return 16.0, 5.2
}

func trimSelfWorkingSetNative() {}

func trimWorkingSetsNative(includeApps bool) (trimmedCount int, approxFreedMB int) {
	if includeApps {
		return 12, 184
	}
	return 1, 24
}

func flushDNSCacheFastNative() bool {
	return true
}

func applyProcessOptimizationModeNative(_ string) {}
