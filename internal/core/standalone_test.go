package core

import (
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"testing/fstest"
)

func TestStandaloneProfileRestart(t *testing.T) {
	profile := t.TempDir()
	ln, err := appListener(profile)
	if err != nil {
		t.Fatal(err)
	}
	host := ln.Addr().String()
	if second, e := appListener(profile); e == nil {
		second.Close()
		t.Fatal("opened a second copy")
	}
	ln.Close()
	restarted, err := appListener(profile)
	if err != nil {
		t.Fatal(err)
	}
	defer restarted.Close()
	if restarted.Addr().String() != host {
		t.Fatal("app origin changed")
	}
	web := fstest.MapFS{
		"index.html":        {Data: []byte("window")},
		"cut-demo/dusk.webm": {Data: []byte("webm")},
	}
	h := appHandler(host, "session2", web, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	for _, tc := range []struct {
		url, token, origin string
		status             int
	}{
		{"/?session=session2", "", "", 200},
		{"/?session=session1", "", "", 403},
		{"/cut-demo/dusk.webm", "", "", 200},
		{"/secret.txt", "", "", 404},
		{"/api/kernel/mobile", "session2", "http://" + host, 204},
		{"/api/kernel/mobile", "session2", "https://example.org", 403},
		{"/api/kernel/mobile", "session1", "", 403},
	} {
		r := httptest.NewRequest("GET", "http://"+host+tc.url, nil)
		r.Header.Set("X-Luma-Token", tc.token)
		r.Header.Set("Origin", tc.origin)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.status {
			t.Errorf("%s: %d", tc.url, w.Code)
		}
	}
}

func TestConnectUsesExistingPhoneService(t *testing.T) {
	socket := filepath.Join(t.TempDir(), "c")
	ln, err := net.Listen("unix", socket)
	if err != nil {
		t.Skip(err)
	}
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Luma-Token") != "" || r.Header.Get("Cookie") != "" {
			t.Error("forwarded app credentials")
		}
		fmt.Fprint(w, r.Method+" "+r.URL.RequestURI())
	})}
	go srv.Serve(ln)
	defer srv.Close()
	h := shareConnect(socket, func() http.Handler { t.Fatal("unexpected secondary service"); return nil })
	req := httptest.NewRequest("POST", "/api/kernel/mobile?test=1", nil)
	req.Header.Set("X-Luma-Token", "test-token")
	req.Header.Set("Cookie", "session=test")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Body.String() != "POST /api/kernel/mobile?test=1" {
		t.Fatal(w.Body.String())
	}
}
