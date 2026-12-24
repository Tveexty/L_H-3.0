package system

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"image"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestCreativeMP4(t *testing.T) {
	for _, tool := range []string{"ffmpeg", "ffprobe"} {
		if _, err := exec.LookPath(tool); err != nil {
			t.Skip(tool + " unavailable")
		}
	}
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	mux := http.NewServeMux()
	registerCreative(mux)
	post := func(path string, body []byte, status int) map[string]any {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/kernel/creative/"+path, bytes.NewReader(body)))
		if w.Code != status {
			t.Fatalf("%s: %d %s", path, w.Code, w.Body.String())
		}
		var result map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	id := post("open", []byte(`{"kind":"cut","fps":24,"video_codec":"h264","video_bitrate_kbps":1000}`), 200)["id"].(string)
	post("data?id="+id+"&seq=2", nil, 400)
	// Half a second of silent, mono 16-bit PCM
	wav := make([]byte, 44+16000)
	copy(wav, "RIFF")
	copy(wav[8:], "WAVEfmt ")
	copy(wav[36:], "data")
	for off, v := range map[int]uint32{4: uint32(len(wav) - 8), 16: 16, 20: 65537, 24: 16000, 28: 32000, 32: 16<<16 | 2, 40: 16000} {
		binary.LittleEndian.PutUint32(wav[off:], v)
	}
	post("audio?id="+id+"&seq=0", wav, 200)
	frame := new(bytes.Buffer)
	if err := jpeg.Encode(frame, image.NewRGBA(image.Rect(0, 0, 64, 64)), nil); err != nil {
		t.Fatal(err)
	}
	post("data?id="+id+"&seq=1", bytes.Repeat(frame.Bytes(), 12), 200)
	name := post("finish?id="+id, nil, 200)["name"].(string)
	dir := broadcastOutputDir()
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 || entries[0].Name() != name || filepath.Ext(name) != ".mp4" {
		t.Fatalf("unexpected output files %v %v", entries, err)
	}
	out, err := exec.Command("ffprobe", "-v", "error", "-count_frames", "-show_entries", "stream=codec_name,r_frame_rate,nb_read_frames", "-of", "csv=p=0", filepath.Join(dir, name)).CombinedOutput()
	if err != nil || !strings.Contains(string(out), "h264,24/1,12") || !strings.Contains(string(out), "aac,") {
		t.Fatalf("invalid streams %s: %v", out, err)
	}
	post("status?id="+id, nil, 400)
}

func TestCreativeDestination(t *testing.T) {
	for _, url := range []string{"file:///tmp/out", "rtmp://", "rtmp://user:pass@localhost/test", "srt://localhost:5555?mode=listener"} {
		var cfg studioInput
		cfg.StreamServer = url
		cfg.StreamProtocol = strings.Split(url, ":")[0]
		if _, err := studioDestination(cfg); err == nil {
			t.Errorf("accepted %s", url)
		}
	}
}
