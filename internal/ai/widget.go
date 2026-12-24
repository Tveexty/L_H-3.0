package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"
)

var widgetMetrics = []string{"time", "date", "cpu", "ram", "gpu", "battery", "day", "countdown"}
var widgetPalettes = []string{"violet", "ocean", "mint", "sunset", "rose", "graphite"}

type widgetRecipe struct {
	Title   string   `json:"title"`
	Metrics []string `json:"metrics"`
	Palette string   `json:"palette"`
	Wide    bool     `json:"wide"`
	Seconds bool     `json:"seconds"`
}

// The model selects display fields only. The chat store, system bridge and desktop actions are not involved.
func designWidget(ctx context.Context, cfg AI20Config, prompt string) (widgetRecipe, error) {
	var empty widgetRecipe
	schema := map[string]any{
		"type": "object", "additionalProperties": false,
		"required": []string{"title", "metrics", "palette", "wide", "seconds"},
		"properties": map[string]any{
			"title":   map[string]any{"type": "string", "maxLength": 36},
			"metrics": map[string]any{"type": "array", "minItems": 1, "maxItems": 4, "items": map[string]any{"type": "string", "enum": widgetMetrics}},
			"palette": map[string]any{"type": "string", "enum": widgetPalettes},
			"wide":    map[string]any{"type": "boolean"}, "seconds": map[string]any{"type": "boolean"},
		}}
	payload, err := json.Marshal(map[string]any{"model": cfg.CustomModel, "stream": false, "format": schema,
		"options": map[string]any{"temperature": 0, "num_predict": 256},
		"messages": []map[string]string{
			{"role": "system", "content": "Design a desktop widget. Reply with JSON only. Give it a short Russian title unless user supplies one. Select 1-4 unique metrics in requested order. time=часы, date=дата, day=прогресс дня, countdown=до события, cpu=процессор, ram=память, gpu=видеокарта, battery=заряд. wide for wide design, seconds for clock seconds. Choose requested palette. Never return actions, code, URLs or measured values."},
			{"role": "user", "content": prompt},
		}})
	if err != nil {
		return empty, err
	}
	base := strings.TrimSuffix(strings.TrimRight(cfg.OllamaBaseURL, "/"), "/v1")
	req, err := http.NewRequestWithContext(ctx, "POST", base+"/api/chat", bytes.NewReader(payload))
	if err != nil {
		return empty, errors.New("Проверьте адрес Ollama")
	}
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{Timeout: time.Duration(min(120, max(10, cfg.TimeoutSec))) * time.Second}
	r, err := client.Do(req)
	if err != nil {
		return empty, errors.New("Ollama не отвечает. Проверьте сервер или выберите «Без модели»")
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return empty, fmt.Errorf("Ollama · HTTP %d. Проверьте модель %s и поддержку структурированных ответов", r.StatusCode, cfg.CustomModel)
	}
	var answer struct {
		Done    bool
		Message struct{ Content string }
	}
	invalid := errors.New("Модель не вернула корректный макет. Уточните описание или выберите «Без модели»")
	if json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&answer) != nil || !answer.Done {
		return empty, invalid
	}
	decoder := json.NewDecoder(strings.NewReader(answer.Message.Content))
	decoder.DisallowUnknownFields()
	var result widgetRecipe
	if decoder.Decode(&result) != nil || decoder.Decode(new(any)) != io.EOF {
		return empty, invalid
	}
	result.Title = strings.TrimSpace(result.Title)
	if result.Title == "" || len([]rune(result.Title)) > 36 || !slices.Contains(widgetPalettes, result.Palette) || len(result.Metrics) < 1 || len(result.Metrics) > 4 {
		return empty, invalid
	}
	for i, key := range result.Metrics {
		if !slices.Contains(widgetMetrics, key) || slices.Contains(result.Metrics[:i], key) {
			return empty, invalid
		}
	}
	return result, nil
}

func widgetRoute(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	send := func(status int, body any) { w.WriteHeader(status); _ = json.NewEncoder(w).Encode(body) }
	if r.Method != http.MethodPost {
		send(405, map[string]string{"error": "Требуется POST"})
		return
	}
	var input struct{ Prompt string }
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&input) != nil || strings.TrimSpace(input.Prompt) == "" || len([]rune(input.Prompt)) > 600 {
		send(400, map[string]string{"error": "Введите описание до 600 символов"})
		return
	}
	cfg := LoadAI20Config()
	if cfg.Provider != "ollama" || strings.TrimSpace(cfg.CustomModel) == "" {
		send(409, map[string]string{"error": "Выберите модель Ollama в настройках Luma AI или используйте «Без модели»"})
		return
	}
	recipe, err := designWidget(r.Context(), cfg, input.Prompt)
	if err != nil {
		send(502, map[string]string{"error": err.Error()})
		return
	}
	send(200, map[string]any{"recipe": recipe, "model": cfg.CustomModel})
}
