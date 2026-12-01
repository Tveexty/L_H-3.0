//go:build !windows

package system

func enumerateMonitorsNative() []MonitorDisplay {
	return []MonitorDisplay{
		{
			Index:      1,
			ID:         "DISPLAY-1",
			Name:       "Дисплей 1 (Основной)",
			Primary:    true,
			X:          0,
			Y:          0,
			Width:      1920,
			Height:     1080,
			WorkX:      0,
			WorkY:      0,
			WorkWidth:  1920,
			WorkHeight: 1040,
			RefreshHz:  120,
		},
	}
}
