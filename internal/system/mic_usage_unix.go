//go:build !windows

package system

func detectPrivacySensorsNative() (mic SensorChannelState, cam SensorChannelState, loc SensorChannelState) {
	return SensorChannelState{
			Active:  false,
			Apps:    []SensorAppUsage{},
			Devices: []string{"System Audio Input"},
			Summary: "Не используется",
		},
		SensorChannelState{
			Active:  false,
			Apps:    []SensorAppUsage{},
			Devices: []string{},
			Summary: "Камера не активна",
		},
		SensorChannelState{
			Active:  false,
			Apps:    []SensorAppUsage{},
			Devices: []string{"System Location"},
			Summary: "Геолокация в ожидании",
		}
}
