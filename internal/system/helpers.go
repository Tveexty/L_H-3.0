package system

// HostDiskBrief is a lightweight disk summary passed from core into system modules without circular imports.
type HostDiskBrief struct {
	Mount   string
	Label   string
	FreeGB  float64
	TotalGB float64
}

// HostBriefSnapshot is a lightweight RAM/Disk summary passed into virtual memory & optimizer modules.
type HostBriefSnapshot struct {
	RAMTotalGB float64
	RAMUsedGB  float64
	RAMPercent float64
	Disks      []HostDiskBrief
}

// HostSnapshotFunc provides live host RAM & Disk figures to system services.
type HostSnapshotFunc func() HostBriefSnapshot

// EngineVersionLabel is reported by LumaCore 2.1 system services.
const EngineVersionLabel = "LumaCore 2.1.0"
