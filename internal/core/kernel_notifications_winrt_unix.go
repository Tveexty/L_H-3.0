//go:build !windows

package core

func winGetWinRTListenerStatus() (string, bool) { return "unavailable", false }

func winRemoveOSNotification(winID uint32) {}

func winClearOSNotifications() {}

func winRequestNotificationAccess() {}

func StopWinRTNotificationWorker() {}

func winFocusNotificationApp(appName, appKey, aumid, title string) bool { return false }
