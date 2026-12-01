package main

import (
	"embed"

	"github.com/Tveexty/L_H-3.0/internal/core"
)

// KernelEdition is injected at build time via:
//   -ldflags="-X main.KernelEdition=base" -> LumaOS_2.0_Base.exe
//   -ldflags="-X main.KernelEdition=pro"  -> LumaOS_2.0_Pro.exe
var KernelEdition = "pro"

//go:embed dist
var embeddedDist embed.FS

//go:embed main.go internal/core/kernel_main.go internal/core/core30_preload.go internal/ai/luma_ai_20.go internal/core/kernel_security.go internal/core/kernel_updater_ai.go internal/core/kernel_persistence_battery.go internal/core/system_types.go internal/core/system_windows.go internal/core/system_unix.go src/components/LumaDesktopCanvas.tsx src/components/LumaGrid20x30Window.tsx
var embeddedSources embed.FS

func main() {
	core.Run(KernelEdition, embeddedDist, embeddedSources)
}
