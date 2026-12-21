//go:build windows

package core

import (
	"fmt"
	"strings"
)

func speakNativeTextAsync(text string) bool {
	clean := strings.TrimSpace(text)
	if clean == "" {
		return false
	}
	if len([]rune(clean)) > 360 {
		clean = string([]rune(clean)[:360])
	}
	escaped := strings.ReplaceAll(clean, "'", "''")
	escaped = strings.ReplaceAll(escaped, "\r", " ")
	escaped = strings.ReplaceAll(escaped, "\n", " ")
	go func() {
		script := fmt.Sprintf(`Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 1; $s.Speak('%s')`, escaped)
		_, _ = runHiddenPowerShell(script)
	}()
	return true
}
