package core

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDesktopLockInterval(t *testing.T) {
	l := desktopLock{path: filepath.Join(t.TempDir(), "test.json")}
	calls := 0
	lock := func() error {
		calls++
		if calls == 1 {
			return errors.New("denied")
		}
		return nil
	}
	l.check(1000, lock)
	if calls != 0 {
		t.Fatal("disabled by default")
	}
	if err := l.configure(1); err != nil {
		t.Fatal(err)
	}
	l.check(59, lock)
	if calls != 0 {
		t.Fatal("too early")
	}
	l.check(60, lock)
	l.check(61, lock)
	if calls != 1 || l.failure == "" {
		t.Fatal("must report failure without repeating")
	}
	l.check(0, lock)
	l.check(60, lock)
	if calls != 2 || l.failure != "" {
		t.Fatal("expected a new request after input")
	}
	if err := l.configure(0); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(l.path)
	if err != nil || string(data) != "0" || l.fired {
		t.Fatal("disable was not saved")
	}
	if lockInterval(-1) || lockInterval(999) || !lockInterval(60) {
		t.Fatal("bad interval validation")
	}
}
func TestHeadlessDesktopLock(t *testing.T) {
	mux := http.NewServeMux()
	registerDesktopLock(mux, t.TempDir(), true, func() error { t.Fatal("unexpected lock"); return nil })
	for _, path := range []string{"/api/kernel/desktop-lock", "/api/kernel/desktop-lock/personalize"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"minutes":1}`)))
		if w.Code != 501 {
			t.Fatal(w.Code)
		}
	}
}
