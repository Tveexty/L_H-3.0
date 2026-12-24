package ai

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOllamaMultimodalStream(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/chat" || r.Header.Get("Authorization") != "" {
			t.Error("unexpected route or cloud header")
		}
		var body struct {
			Messages []struct {
				Role, Content string
				Images        []string
			}
			Stream bool
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		m := body.Messages
		if !body.Stream || len(m) != 4 || m[1].Content != "q1" || m[2].Content != "a1" || m[3].Images[0] != "YWJj" {
			t.Errorf("context: %+v", m)
		}
		fmt.Fprintln(w, `{"message":{"content":"При"}}`)
		fmt.Fprintln(w, `{"message":{"content":"вет"},"done":true}`)
	}))
	defer server.Close()
	cfg := defaultAI20Config()
	cfg.OllamaBaseURL = server.URL + "/v1"
	cfg.ContextWindow = 2
	cfg.APIKey = "example"
	req := AI20ChatRequest{Message: "hello", ImageData: "data:image/png;base64,YWJj", History: []AI20ChatMessage{{Role: "system", Content: "ignored"}, {Role: "user", Content: "q1"}, {Role: "assistant", Content: "a1"}}}
	var parts []string
	answer, err := ollamaChat(context.Background(), cfg, req, SystemBridge{}, func(part string) error { parts = append(parts, part); return nil })
	if err != nil || answer != "Привет" || len(parts) != 2 {
		t.Fatal(answer, parts, err)
	}
}
func TestNeuralPrivateAndInterrupted(t *testing.T) {
	old, history := ai20Config, ai20History
	defer func() { ai20Config = old; ai20History = history }()
	cfg := defaultAI20Config()
	cfg.Provider = "ollama"
	cfg.MemoryFacts = []string{"private fact"}
	cfg.IncognitoMode = true
	ai20Config = &cfg
	ai20History = []AI20ChatMessage{{Role: "user", Content: "previous chat"}}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var data map[string]any
		json.NewDecoder(r.Body).Decode(&data)
		for _, secret := range []string{"previous chat", "private fact"} {
			if strings.Contains(fmt.Sprint(data), secret) {
				t.Error(secret)
			}
		}
		fmt.Fprintln(w, `{"message":{"content":"partial"}}`)
	}))
	defer server.Close()
	cfg.OllamaBaseURL = server.URL
	result := httptest.NewRecorder()
	streamNeural(result, httptest.NewRequest("POST", "/", strings.NewReader(`{"message":"test","incognito":false}`)))
	if !strings.Contains(result.Body.String(), `"error"`) || len(ai20History) != 1 {
		t.Fatal(result.Body.String())
	}
}
