package system

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestCutRenderRoutesLifecycleAndFFmpeg(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not installed")
	}
	tmp := t.TempDir()
	sample := filepath.Join(tmp, "in.mp4")
	cmd := exec.Command("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=c=blue:s=160x90:r=24:d=0.6",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=0.6", "-c:v", "mpeg4", "-c:a", "aac", sample)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("fixture failed: %v (%s)", err, string(out))
	}
	rawVideo, err := os.ReadFile(sample)
	if err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	cleanup := RegisterCutRenderRoutes(mux)
	defer cleanup()
	srv := httptest.NewServer(mux)
	defer srv.Close()

	// 1. Open render session
	res, err := http.Post(srv.URL+"/api/kernel/cut/render/open", "application/json", nil)
	if err != nil {
		t.Fatal(err)
	}
	var opened struct {
		OK  bool   `json:"ok"`
		Run string `json:"run"`
	}
	if err := json.NewDecoder(res.Body).Decode(&opened); err != nil || !opened.OK || opened.Run == "" {
		t.Fatalf("open failed: %v %+v", err, opened)
	}
	res.Body.Close()

	// 2. Reject path traversal asset name
	bad, err := http.Post(srv.URL+"/api/kernel/cut/render/asset?run="+opened.Run+"&name=../evil.bin", "application/octet-stream", bytes.NewReader(rawVideo))
	if err != nil || bad.StatusCode != 400 {
		t.Fatalf("expected 400 for traversal name, got %v / %d", err, bad.StatusCode)
	}
	bad.Body.Close()

	// 3. Upload asset 0.bin
	up, err := http.Post(srv.URL+"/api/kernel/cut/render/asset?run="+opened.Run+"&name=0.bin", "application/octet-stream", bytes.NewReader(rawVideo))
	if err != nil || up.StatusCode != 200 {
		t.Fatalf("asset upload failed: %v %d", err, up.StatusCode)
	}
	up.Body.Close()

	// 4. Start render
	plan := map[string]any{
		"run": opened.Run,
		"plan": map[string]any{
			"fps":      24,
			"codec":    "mpeg4",
			"duration": 0.5,
			"bitrate":  400,
			"inputs":   []string{"clip"},
			"graph":    "[0:v]trim=start=0:end=0.5,setpts=PTS-STARTPTS,fps=24,format=yuv420p[video];[0:a]atrim=start=0:end=0.5,asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[sound]",
		},
	}
	body, _ := json.Marshal(plan)
	st, err := http.Post(srv.URL+"/api/kernel/cut/render/start", "application/json", bytes.NewReader(body))
	if err != nil || st.StatusCode != 200 {
		t.Fatalf("start failed: %v %d", err, st.StatusCode)
	}
	st.Body.Close()

	// 5. Poll until done
	deadline := time.Now().Add(20 * time.Second)
	for time.Now().Before(deadline) {
		sr, err := http.Get(srv.URL + "/api/kernel/cut/render/status?run=" + opened.Run)
		if err != nil {
			t.Fatal(err)
		}
		var state struct {
			State string `json:"state"`
			Error string `json:"error"`
		}
		_ = json.NewDecoder(sr.Body).Decode(&state)
		sr.Body.Close()
		if state.State == "done" {
			break
		}
		if state.State == "error" || state.State == "cancelled" {
			t.Fatalf("render failed: %+v", state)
		}
		time.Sleep(100 * time.Millisecond)
	}

	// 6. Download MP4
	dl, err := http.Get(srv.URL + "/api/kernel/cut/render/download?run=" + opened.Run)
	if err != nil || dl.StatusCode != 200 {
		t.Fatalf("download failed: %v %d", err, dl.StatusCode)
	}
	buf := new(bytes.Buffer)
	_, _ = buf.ReadFrom(dl.Body)
	dl.Body.Close()
	if buf.Len() < 1024 {
		t.Fatalf("unexpectedly small mp4: %d bytes", buf.Len())
	}
}
