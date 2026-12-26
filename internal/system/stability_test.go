package system

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func isolatedConfig(t *testing.T) {
	t.Helper()
	root := t.TempDir()
	for _, k := range []string{"APPDATA", "HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "LOCALAPPDATA"} {
		t.Setenv(k, root)
	}
	if cfg, err := os.UserConfigDir(); err != nil || !strings.HasPrefix(cfg, root) {
		t.Fatal("test config directory is not isolated")
	}
}

func requestStore(t *testing.T, mux *http.ServeMux, path, body string, status int) string {
	t.Helper()
	method := "POST"
	if body == "" {
		method = "GET"
	}
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
	if w.Code != status {
		t.Fatalf("%s: %d %s", path, w.Code, w.Body)
	}
	return w.Body.String()
}

func TestNotesDurability(t *testing.T) {
	isolatedConfig(t)
	before, ready := notesCache, notesReady
	t.Cleanup(func() { notesCache, notesReady = before, ready })
	notesCache, notesReady = nil, false
	mux := http.NewServeMux()
	RegisterNotesRoutes(mux)
	const path = "/api/kernel/notes"
	const edit = `{"action":"save","note":{"id":"n","content":"правка"}}`
	requestStore(t, mux, path, edit, 200)
	notesCache, notesReady = nil, false
	if !strings.Contains(requestStore(t, mux, path, "", 200), "правка") {
		t.Fatal("missing after restart")
	}
	file := notesFilePath()
	if err := os.Rename(file, file+".bak"); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(file, 0700); err != nil {
		t.Fatal(err)
	}
	requestStore(t, mux, path, `{"action":"delete","id":"n"}`, 500)
	if !strings.Contains(requestStore(t, mux, path, "", 200), "правка") {
		t.Fatal("failed deletion changed cache")
	}
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte("["), 0600); err != nil {
		t.Fatal(err)
	}
	notesCache, notesReady = nil, false
	requestStore(t, mux, path, edit, 500)
	if raw, _ := os.ReadFile(file); string(raw) != "[" {
		t.Fatal("damaged notes overwritten")
	}
}

func TestCalendarDurability(t *testing.T) {
	isolatedConfig(t)
	const path = "/api/kernel/calendar/events"
	mux := http.NewServeMux()
	RegisterCalendarRoutes(mux)
	requestStore(t, mux, path, `{"sync_all":true,"events":[{"id":"1","title":"Встреча","date":"2026-12-27","priority":"urgent"}]}`, 200)
	mux = http.NewServeMux()
	RegisterCalendarRoutes(mux)
	requestStore(t, mux, path, `{"sync_all":true,"events":[{}]}`, 400)
	if !strings.Contains(requestStore(t, mux, path, "", 200), "urgent") {
		t.Fatal("event lost")
	}
	requestStore(t, mux, path, `{"sync_all":true,"events":[]}`, 200)
	if !strings.Contains(requestStore(t, mux, path, "", 200), `"events":[]`) {
		t.Fatal("last event not removed")
	}
}
