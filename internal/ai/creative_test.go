package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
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
