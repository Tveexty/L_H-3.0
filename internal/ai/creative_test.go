package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCreativeTranslation(t *testing.T) {
	for _, tc := range []struct {
		reply   string
		success bool
	}{
		{`{"lines":["Hallo","Welt"]}`, true},
		{`{"lines":["Hallo"]}`, false},
		{`{"lines":["Hallo"," "]}`, false},
		{"bad response", false},
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/api/chat" || r.Method != "POST" {
				t.Errorf("bad request: %s %s", r.Method, r.URL.Path)
			}
			json.NewEncoder(w).Encode(map[string]any{"done": true, "message": map[string]string{"content": tc.reply}})
		}))
		cfg := AI20Config{Provider: "ollama", CustomModel: "test", OllamaBaseURL: server.URL + "/v1"}
		got, err := translateLines(context.Background(), cfg, "de", []string{"Привет", "мир"})
		server.Close()
		if (err == nil) != tc.success || (err == nil && (len(got) != 2 || got[0] != "Hallo" || got[1] != "Welt")) {
			t.Errorf("translation %v: %v", got, err)
		}
	}
}

func TestCreativeWorkflow(t *testing.T) {
	input := []byte(`{"1":{"inputs":{"text":"LUMA_PROMPT","seed":5}},"2":{"inputs":{"text":"negative"}}}`)
	prompt := "snow \"city\"\nwith lights"
	graph, err := promptWorkflow(input, prompt)
	if err != nil {
		t.Fatal(err)
	}
	read := func(id string) map[string]any { return graph[id].(map[string]any)["inputs"].(map[string]any) }
	if read("1")["text"] != prompt || read("1")["seed"] != float64(5) || read("2")["text"] != "negative" {
		t.Fatal(graph)
	}
	if _, err = promptWorkflow([]byte(`{"inputs":{"text":"none"}}`), prompt); err == nil {
		t.Fatal("accepted missing prompt node")
	}
}

func TestCreativeAIStatusAndConsentGate(t *testing.T) {
	mux := http.NewServeMux()
	registerCreativeAI(mux)
	srv := httptest.NewServer(mux)
	defer srv.Close()

	// 1. GET /status returns honest structured status
	res, err := http.Get(srv.URL + "/api/kernel/ai2/studio/status")
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("status failed: %v %d", err, res.StatusCode)
	}
	var status map[string]any
	if err := json.NewDecoder(res.Body).Decode(&status); err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	for _, key := range []string{"ollama", "whisper", "comfy"} {
		if _, ok := status[key]; !ok {
			t.Fatalf("missing %s in status", key)
		}
	}

	// 2. cloud-media refuses without cloud_consent
	payload, _ := json.Marshal(map[string]any{
		"prompt":       "neon intro",
		"endpoint_url": "https://api.openai.com/v1",
		"api_key":      "sk-test",
	})
	cm, err := http.Post(srv.URL+"/api/kernel/ai2/studio/cloud-media", "application/json", bytes.NewReader(payload))
	if err != nil || cm.StatusCode != 422 {
		t.Fatalf("expected 422 without consent, got %v %d", err, cm.StatusCode)
	}
	var errResp map[string]string
	_ = json.NewDecoder(cm.Body).Decode(&errResp)
	cm.Body.Close()
	if !strings.Contains(errResp["error"], "согласие") {
		t.Fatalf("unexpected error message: %s", errResp["error"])
	}

	// 3. cloud-media rejects non-HTTPS endpoint
	badProto, _ := json.Marshal(map[string]any{
		"cloud_consent": true,
		"prompt":        "neon intro",
		"endpoint_url":  "http://example.com/v1",
		"api_key":       "sk-test",
	})
	bp, err := http.Post(srv.URL+"/api/kernel/ai2/studio/cloud-media", "application/json", bytes.NewReader(badProto))
	if err != nil || bp.StatusCode != 422 {
		t.Fatalf("expected 422 for non-https, got %v %d", err, bp.StatusCode)
	}
	bp.Body.Close()

	// 4. cloud-speech refuses without X-Luma-Cloud-Consent header
	cs, err := http.Post(srv.URL+"/api/kernel/ai2/studio/cloud-speech", "audio/wav", bytes.NewReader([]byte("RIFF")))
	if err != nil || cs.StatusCode != 422 {
		t.Fatalf("expected 422 for cloud-speech without header, got %v %d", err, cs.StatusCode)
	}
	cs.Body.Close()
}
