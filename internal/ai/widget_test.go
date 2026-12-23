package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestWidgetRecipe(t *testing.T) {
	good := `{"title":"Мой день","metrics":["time","date"],"palette":"mint","wide":true,"seconds":false}`
	for _, value := range []string{good, good + "{}", strings.Replace(good, "date", "time", 1), strings.Replace(good, "time", "weather", 1), strings.Replace(good, "mint", "none", 1), strings.Replace(good, "{", `{"script":"no",`, 1)} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var input struct {
				Model    string
				Messages []map[string]string
				Format   map[string]any
				Stream   bool
			}
			if json.NewDecoder(r.Body).Decode(&input) != nil || r.URL.Path != "/api/chat" || input.Model != "test" || len(input.Messages) != 2 || input.Messages[1]["content"] != "часы" || input.Format["type"] != "object" || input.Stream {
				t.Error("unexpected Ollama request")
			}
			json.NewEncoder(w).Encode(map[string]any{"done": true, "message": map[string]string{"content": value}})
		}))
		result, err := designWidget(context.Background(), AI20Config{CustomModel: "test", OllamaBaseURL: srv.URL + "/v1/"}, "часы")
		srv.Close()
		if value == good && (err != nil || result.Title != "Мой день" || !result.Wide) || value != good && err == nil {
			t.Fatalf("%s → %+v %v", value, result, err)
		}
	}
}
func TestOllamaMissingWidgetModel(t *testing.T) {
	base := os.Getenv("LUMA_TEST_OLLAMA")
	if base == "" {
		t.Skip("set LUMA_TEST_OLLAMA to exercise a local Ollama server")
	}
	_, err := designWidget(context.Background(), AI20Config{CustomModel: "unavailable-luma-test", OllamaBaseURL: base}, "часы")
	if err == nil || !strings.Contains(err.Error(), "HTTP 404") {
		t.Fatal(err)
	}
}
