package core

import (
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync"
	"time"
)

// Lock Windows even when WebView2 throttles its timers. No Luma PIN or substitute login.
type desktopLock struct {
	sync.Mutex
	path    string
	minutes int
	fired   bool
	failure string
}

func lockInterval(minutes int) bool {
	switch minutes {
	case 0, 1, 3, 5, 10, 15, 30, 60:
		return true
	}
	return false
}

func (l *desktopLock) configure(minutes int) error {
	raw, _ := json.Marshal(minutes)
	file, err := os.CreateTemp(filepath.Dir(l.path), ".idle-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	_, err = file.Write(raw)
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Rename(file.Name(), l.path); err != nil {
		return err
	}
	l.minutes, l.fired, l.failure = minutes, false, ""
	return nil
}

// At most one request per continuous period of inactivity. Input starts a new interval.
func (l *desktopLock) check(idle int64, lock func() error) {
	l.Lock()
	defer l.Unlock()
	if l.minutes == 0 || idle < int64(l.minutes*60) {
		l.fired = false
		return
	}
	if l.fired {
		return
	}
	l.fired = true
	if err := lock(); err != nil {
		l.failure = "Windows не подтвердила запрос блокировки. Нажмите Win + L."
	} else {
		l.failure = ""
	}
}

func registerDesktopLock(mux *http.ServeMux, root string, headless bool, lock func() error) {
	l := &desktopLock{path: filepath.Join(root, "desktop_lock_minutes.json")}
	allowed := runtime.GOOS == "windows" && !headless
	if allowed {
		if data, err := os.ReadFile(l.path); err == nil {
			var value int
			if json.Unmarshal(data, &value) == nil && lockInterval(value) {
				l.minutes = value
			}
		}
		go func() {
			ticker := time.NewTicker(time.Second)
			defer ticker.Stop()
			for range ticker.C {
				l.check(platformGetIdleSeconds(), lock)
			}
		}()
	}
	mux.HandleFunc("/api/kernel/desktop-lock", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		var value *int
		if r.Method == http.MethodPost {
			if !allowed {
				http.Error(w, "Запустите Luma OS в Windows", http.StatusNotImplemented)
				return
			}
			var input struct{ Minutes *int }
			if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&input) != nil || input.Minutes == nil || !lockInterval(*input.Minutes) {
				http.Error(w, "Недопустимый интервал", 400)
				return
			}
			value = input.Minutes
		} else if r.Method != http.MethodGet {
			w.WriteHeader(405)
			return
		}
		l.Lock()
		defer l.Unlock()
		if value != nil {
			if err := l.configure(*value); err != nil {
				http.Error(w, "Не удалось записать настройки", 500)
				return
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"available": allowed, "minutes": l.minutes, "idle": platformGetIdleSeconds(), "requested": l.fired, "error": l.failure})
	})
	mux.HandleFunc("/api/kernel/desktop-lock/personalize", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.WriteHeader(405)
			return
		}
		if !allowed {
			w.WriteHeader(http.StatusNotImplemented)
			return
		}
		cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), "ms-settings:lockscreen")
		if err := cmd.Start(); err != nil {
			w.WriteHeader(500)
			return
		}
		go cmd.Wait()
		w.WriteHeader(http.StatusNoContent)
	})
}
