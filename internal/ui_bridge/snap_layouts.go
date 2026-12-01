package uibridge

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// ==================== LUMA OS 1.9: LIQUID WINDOW SNAPPING PRESETS & SAVED LAYOUTS ====================

type SnapSlotSpec struct {
	Zone string  `json:"zone"`
	X    float64 `json:"x"` // normalized 0..1 fraction
	Y    float64 `json:"y"`
	W    float64 `json:"w"`
	H    float64 `json:"h"`
}

type SnapPresetDef struct {
	ID          string         `json:"id"`
	Name        string         `json:"name"`
	Description string         `json:"description"`
	Slots       []SnapSlotSpec `json:"slots"`
}

type SavedWindowPlacement struct {
	WindowID  string `json:"window_id"`
	X         int    `json:"x"`
	Y         int    `json:"y"`
	W         int    `json:"w"`
	H         int    `json:"h"`
	Maximized bool   `json:"maximized"`
}

type SavedSnapLayout struct {
	ID        string                 `json:"id"`
	Name      string                 `json:"name"`
	CreatedAt string                 `json:"created_at"`
	Windows   []SavedWindowPlacement `json:"windows"`
}

var (
	snapLayoutsMu     sync.RWMutex
	snapLayoutsLoaded bool
	snapLayouts       []SavedSnapLayout
)

func BuiltinSnapPresets() []SnapPresetDef {
	return []SnapPresetDef{
		{
			ID:          "split_50_50",
			Name:        "50 / 50",
			Description: "Два равных окна бок о бок",
			Slots: []SnapSlotSpec{
				{Zone: "left", X: 0, Y: 0, W: 0.5, H: 1},
				{Zone: "right", X: 0.5, Y: 0, W: 0.5, H: 1},
			},
		},
		{
			ID:          "split_60_40",
			Name:        "60 / 40",
			Description: "Основное рабочее окно 60% + вспомогательное 40%",
			Slots: []SnapSlotSpec{
				{Zone: "left60", X: 0, Y: 0, W: 0.6, H: 1},
				{Zone: "right40", X: 0.6, Y: 0, W: 0.4, H: 1},
			},
		},
		{
			ID:          "three_columns",
			Name:        "Три колонки",
			Description: "3 равные вертикальные колонки для многозадачности",
			Slots: []SnapSlotSpec{
				{Zone: "col1", X: 0, Y: 0, W: 0.3333, H: 1},
				{Zone: "col2", X: 0.3333, Y: 0, W: 0.3333, H: 1},
				{Zone: "col3", X: 0.6666, Y: 0, W: 0.3334, H: 1},
			},
		},
		{
			ID:          "main_plus_two",
			Name:        "Основное + 2 боковых",
			Description: "Главное окно слева (60%) и два окна друг над другом справа (40%)",
			Slots: []SnapSlotSpec{
				{Zone: "left60", X: 0, Y: 0, W: 0.6, H: 1},
				{Zone: "side_tr", X: 0.6, Y: 0, W: 0.4, H: 0.5},
				{Zone: "side_br", X: 0.6, Y: 0.5, W: 0.4, H: 0.5},
			},
		},
	}
}

func snapLayoutsFilePath() string {
	cfgDir, err := os.UserConfigDir()
	if err != nil || cfgDir == "" {
		cfgDir = os.TempDir()
	}
	dir := filepath.Join(cfgDir, "LumaOS")
	_ = os.MkdirAll(dir, 0o700)
	return filepath.Join(dir, "window_snap_layouts_v19.json")
}

func ensureSnapLayoutsLoadedLocked() {
	if snapLayoutsLoaded {
		return
	}
	snapLayoutsLoaded = true
	if raw, err := os.ReadFile(snapLayoutsFilePath()); err == nil {
		var list []SavedSnapLayout
		if json.Unmarshal(raw, &list) == nil {
			snapLayouts = list
		}
	}
	if snapLayouts == nil {
		snapLayouts = []SavedSnapLayout{}
	}
}

func saveSnapLayoutsLocked() {
	if raw, err := json.MarshalIndent(snapLayouts, "", "  "); err == nil {
		_ = os.WriteFile(snapLayoutsFilePath(), raw, 0o600)
	}
}

// RegisterSnapRoutes exposes Liquid Window Snapping presets and saved multi-window layouts.
func RegisterSnapRoutes(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/snap/layouts", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		if r.Method == http.MethodGet {
			snapLayoutsMu.Lock()
			ensureSnapLayoutsLoadedLocked()
			cp := append([]SavedSnapLayout{}, snapLayouts...)
			snapLayoutsMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":      true,
				"presets": BuiltinSnapPresets(),
				"saved":   cp,
			})
			return
		}

		if r.Method == http.MethodPost {
			var req struct {
				Action  string                 `json:"action"` // save | delete
				ID      string                 `json:"id"`
				Name    string                 `json:"name"`
				Windows []SavedWindowPlacement `json:"windows"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": false, "error": err.Error()})
				return
			}
			snapLayoutsMu.Lock()
			ensureSnapLayoutsLoadedLocked()
			if req.Action == "delete" && strings.TrimSpace(req.ID) != "" {
				next := make([]SavedSnapLayout, 0, len(snapLayouts))
				for _, l := range snapLayouts {
					if l.ID != req.ID {
						next = append(next, l)
					}
				}
				snapLayouts = next
				saveSnapLayoutsLocked()
			} else {
				name := strings.TrimSpace(req.Name)
				if name == "" {
					name = "Раскладка " + time.Now().Format("15:04")
				}
				id := strings.TrimSpace(req.ID)
				if id == "" {
					id = "layout_" + time.Now().Format("20060102150405")
				}
				entry := SavedSnapLayout{
					ID:        id,
					Name:      name,
					CreatedAt: time.Now().Format("02.01.2006 15:04"),
					Windows:   req.Windows,
				}
				replaced := false
				for i := range snapLayouts {
					if snapLayouts[i].ID == id {
						snapLayouts[i] = entry
						replaced = true
						break
					}
				}
				if !replaced {
					snapLayouts = append([]SavedSnapLayout{entry}, snapLayouts...)
				}
				if len(snapLayouts) > 16 {
					snapLayouts = snapLayouts[:16]
				}
				saveSnapLayoutsLocked()
			}
			cp := append([]SavedSnapLayout{}, snapLayouts...)
			snapLayoutsMu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"ok":      true,
				"presets": BuiltinSnapPresets(),
				"saved":   cp,
			})
			return
		}
		w.WriteHeader(http.StatusMethodNotAllowed)
	})
}
