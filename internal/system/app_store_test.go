package system

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestAddonLifecycle(t *testing.T) {
	isolatedConfig(t)
	old := releaseKey
	t.Cleanup(func() { releaseKey = old })
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	releaseKey = &key.PublicKey
	const id = "office_suite"
	sign := func(v, src string) []byte {
		data := []byte(`{"id":"office_suite","format":1,"version":"` + v + `"}` + "\n" + src)
		digest := sha256.Sum256(data)
		r, s, err := ecdsa.Sign(rand.Reader, key, digest[:])
		if err != nil {
			t.Fatal(err)
		}
		return append(append(r.FillBytes(make([]byte, 32)), s.FillBytes(make([]byte, 32))...), data...)
	}
	launch := ""
	mux := http.NewServeMux()
	RegisterAppStoreRoutes(mux, func(id string) bool { launch = id; return true })
	post := func(action, id string, data []byte, status int) {
		w := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/api/kernel/store/"+action+"?id="+id, bytes.NewReader(data))
		req.Header.Set("Content-Type", "application/octet-stream")
		mux.ServeHTTP(w, req)
		if w.Code != status {
			t.Fatalf("%s %s: %d, %s", action, id, w.Code, w.Body.String())
		}
	}
	get := func(v string, status int, want string) {
		src := requestStore(t, mux, "/api/kernel/store/module/"+id+"?v="+v, "", status)
		if status == 200 && src != want {
			t.Fatalf("unexpected code: %q", src)
		}
	}
	v1 := sign("2.2.2", "first")
	v2 := sign("2.2.10", "updated")
	for _, reserved := range []string{"settings", "explorer", "app_store", "trash", "terminal", "ai", "luma_voice", "system_utils", "uninstaller", "taskmgr", "../office_suite", "unknown"} {
		post("install", reserved, v1, 400)
		post("uninstall", reserved, nil, 400)
	}
	post("install", "calendar", v1, 400)
	post("install", id, sign("2.2.1", "old"), 400)
	post("install", id, sign("2.2.2", ""), 400)
	post("install", id, v1, 200)
	post("launch", id, nil, 200)
	if launch != id {
		t.Fatal("no launch event")
	}
	post("install", id, append(v2, 'X'), 400)
	get("2.2.2", 200, "first")
	post("install", id, v2, 200)
	post("install", id, v1, 400)
	get("2.2.2", 404, "")
	get("2.2.10", 200, "updated")
	path, _ := appPath(id)
	if err := os.WriteFile(path, []byte("corrupt"), 0600); err != nil {
		t.Fatal(err)
	}
	get("2.2.10", 404, "")
	if i := appInventory(); i.Installed[id] != "" || len(i.Damaged) != 1 {
		t.Fatal(i)
	}
	post("install", id, v2, 200)
	post("uninstall", id, nil, 200)
	get("2.2.10", 404, "")
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("package left behind")
	}
	post("install", id, v1, 200)
}

func TestPublishedPackages(t *testing.T) {
	isolatedConfig(t)
	for id, app := range supportedApps {
		file := filepath.Join("../../builds/2.2.2/apps", id+"-"+app.Version+".luma")
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if err = installAddon(id, data); err != nil {
			t.Fatal(file, err)
		}
		if v, _, err := readAddon(id); err != nil || v != app.Version {
			t.Fatal(file, v, err)
		}
	}
	if inv := appInventory(); len(inv.Missing) != 0 || len(inv.Installed) != 14 {
		t.Fatal(inv)
	}
}

func TestDesktopLifecycle(t *testing.T) {
	isolatedConfig(t)
	old := releaseKey
	t.Cleanup(func() { releaseKey = old })
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	releaseKey = &key.PublicKey
	sign := func(version string) []byte {
		meta := []byte(`{"id":"office_suite","format":2,"version":"` + version + `"}`)
		data := append([]byte("MZ program"), meta...)
		data = binary.LittleEndian.AppendUint32(data, uint32(len(meta)))
		data = append(data, programMagic...)
		digest := sha256.Sum256(data)
		r, s, err := ecdsa.Sign(rand.Reader, key, digest[:])
		if err != nil {
			t.Fatal(err)
		}
		return append(append(data, r.FillBytes(make([]byte, 32))...), s.FillBytes(make([]byte, 32))...)
	}
	mux := http.NewServeMux()
	RegisterAppStoreRoutes(mux, func(string) bool { return true })
	post := func(action, id string, data []byte, ok bool) {
		t.Helper()
		w := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/api/kernel/store/"+action+"?format=exe&id="+id, bytes.NewReader(data))
		req.Header.Set("Content-Type", "application/octet-stream")
		mux.ServeHTTP(w, req)
		if (w.Code == 200) != ok {
			t.Fatalf("%s %s: %d %s", action, id, w.Code, w.Body)
		}
	}
	const id = "office_suite"
	current := sign("9.1.0")
	post("install", "calculator", current, false)
	post("install", id, sign("1.0.0"), false)
	post("install", id, current, true)
	post("install", id, sign("9.0.0"), false)
	current[5] ^= 1
	post("install", id, current, false)
	if v, e := programStatus(id, false); e != nil || v != "9.1.0" {
		t.Fatal(v, e)
	}
	path, _ := programPath(id)
	if err = os.WriteFile(path, current, 0600); err != nil {
		t.Fatal(err)
	}
	post("launch", id, nil, false)
	post("install", id, sign("9.2.0"), true)
	post("uninstall", id, nil, true)
	if _, err = os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("file retained")
	}
}
