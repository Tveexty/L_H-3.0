package core

import (
	"bytes"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func testMobile() *mobileLink {
	return &mobileLink{token: "test", until: time.Now().Add(time.Minute), lastSeen: time.Now()}
}
func TestMobileDelivery(t *testing.T) {
	m := testMobile()
	poll := func(report mobileReport) *mobileCommand {
		raw, _ := json.Marshal(report)
		req := httptest.NewRequest("POST", "/exchange", bytes.NewReader(raw))
		req.Header.Set("X-Mobile-Session", "test")
		req.Header.Set("X-Action-Result", "ok")
		w := httptest.NewRecorder()
		m.exchange(w, req)
		var res struct{ Command *mobileCommand }
		if err := json.Unmarshal(w.Body.Bytes(), &res); err != nil {
			t.Fatal(err)
		}
		return res.Command
	}
	report := mobileReport{Call: "ringing", CallID: "1", Messages: []mobileMessage{{ID: "abc", Sender: "Test"}}}
	poll(report)
	for _, cmd := range []string{`{"Kind":"answer","Target":"1"}`, `{"Kind":"reply","Target":"abc","Text":"Да"}`} {
		w := httptest.NewRecorder()
		m.desktop(w, httptest.NewRequest("POST", "/", strings.NewReader(cmd)))
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
		c := poll(report)
		if c == nil || poll(report) != nil {
			t.Fatal("delivery should happen once")
		}
		report.Ack = c.ID
		poll(report)
		if m.command != nil || m.phone.Result != "Android принял команду" {
			t.Fatal("missing acknowledgement")
		}
	}
	m.lastSeen = time.Now().Add(-time.Minute)
	w := httptest.NewRecorder()
	m.desktop(w, httptest.NewRequest("POST", "/", strings.NewReader(`{"Kind":"answer","Target":"1"}`)))
	if w.Code != 409 {
		t.Fatal("offline")
	}
}

func TestMobileFileRoundTrip(t *testing.T) {
	m := testMobile()
	defer m.reset()
	body := new(bytes.Buffer)
	form := multipart.NewWriter(body)
	file, err := form.CreateFormFile("file", "Лето.jpg")
	if err != nil {
		t.Fatal(err)
	}
	io.WriteString(file, "test jpeg")
	form.Close()
	req := httptest.NewRequest("POST", "/", body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	w := httptest.NewRecorder()
	m.upload(w, req)
	if w.Code != 200 || len(m.files) != 1 || m.files[0].Name != "Лето.jpg" {
		t.Fatal(w.Body.String())
	}
	f := m.files[0]
	for _, method := range []string{"GET", "DELETE"} {
		req = httptest.NewRequest(method, "/file?id="+f.ID, nil)
		req.Header.Set("X-Mobile-Session", "test")
		w = httptest.NewRecorder()
		m.download(w, req)
		if method == "GET" && w.Body.String() != "test jpeg" {
			t.Fatal(w.Body.String())
		}
	}
	if _, err := os.Stat(f.path); !os.IsNotExist(err) || len(m.files) != 0 {
		t.Fatal("file not removed")
	}
}

func TestMobileTLSRoundTrip(t *testing.T) {
	m := &mobileLink{ip: "127.0.0.1"}
	lan := http.NewServeMux()
	ln, err := m.startServer(lan, "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	w := httptest.NewRecorder()
	lan.ServeHTTP(w, httptest.NewRequest("GET", "/api/mobile/cert", nil))
	cert, err := x509.ParseCertificate(w.Body.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	pool := x509.NewCertPool()
	pool.AddCert(cert)
	client := &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool}}, Timeout: 3 * time.Second}
	defer client.CloseIdleConnections()
	w = httptest.NewRecorder()
	m.desktop(w, httptest.NewRequest("POST", "/", strings.NewReader(`{"Kind":"start"}`)))
	var state struct{ Code string }
	json.NewDecoder(w.Body).Decode(&state)
	if len(state.Code) != 8 {
		t.Fatal("no code")
	}
	post := func(path, session string) *http.Response {
		req, _ := http.NewRequest("POST", "https://"+ln.Addr().String()+path, strings.NewReader(`{"Device":"test","Battery":47}`))
		req.Header.Set("X-Pair", state.Code)
		req.Header.Set("X-Mobile-Session", session)
		res, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { res.Body.Close() })
		return res
	}
	var pair struct{ Token string }
	json.NewDecoder(post("/pair", "").Body).Decode(&pair)
	if len(pair.Token) != 64 || post("/exchange", pair.Token).StatusCode != 200 {
		t.Fatal("no connection")
	}
	w = httptest.NewRecorder()
	m.desktop(w, httptest.NewRequest("GET", "/", nil))
	if !strings.Contains(w.Body.String(), `"Battery":47`) {
		t.Fatal("missing live report")
	}
	if post("/disconnect", pair.Token).StatusCode != 204 {
		t.Fatal("disconnect failed")
	}
}
