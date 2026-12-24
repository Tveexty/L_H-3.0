package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

func ollamaChat(ctx context.Context, cfg AI20Config, req AI20ChatRequest, bridge SystemBridge, delta func(string) error) (string, error) {
	if req.Mode == "code" {
		cfg.Persona = "engineer"
	}
	msgs := []map[string]any{{"role": "system", "content": buildPersonaSystemPrompt(cfg, bridge)}}
	start := max(0, len(req.History)-cfg.ContextWindow)
	for _, h := range req.History[start:] {
		if h.Role == "user" || h.Role == "assistant" {
			msgs = append(msgs, map[string]any{"role": h.Role, "content": h.Content})
		}
	}
	user := map[string]any{"role": "user", "content": req.Message}
	if req.ImageData != "" {
		_, image, ok := strings.Cut(req.ImageData, ",")
		if !ok || !strings.HasPrefix(req.ImageData, "data:image/") {
			return "", errors.New("Нужен файл изображения")
		}
		user["images"] = []string{image}
	}
	opts := map[string]any{"temperature": cfg.Temperature, "top_p": cfg.TopP, "top_k": cfg.TopK, "repeat_penalty": cfg.RepeatPenalty, "num_predict": cfg.MaxTokens}
	if cfg.Seed >= 0 {
		opts["seed"] = cfg.Seed
	}
	data, err := json.Marshal(map[string]any{"model": cfg.CustomModel, "messages": append(msgs, user), "options": opts, "stream": true})
	if err != nil {
		return "", err
	}
	base := strings.TrimSuffix(strings.TrimRight(cfg.OllamaBaseURL, "/"), "/v1")
	request, err := http.NewRequestWithContext(ctx, "POST", base+"/api/chat", bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	request.Header.Set("Content-Type", "application/json")
	client := http.Client{Timeout: time.Duration(max(10, cfg.TimeoutSec)) * time.Second}
	res, err := client.Do(request)
	if err != nil {
		return "", errors.New("Ollama не отвечает. Проверьте сервер и тайм-аут в настройках AI")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", fmt.Errorf("Ollama HTTP %d. Проверьте модель %s и поддержку изображений", res.StatusCode, cfg.CustomModel)
	}
	decoder := json.NewDecoder(io.LimitReader(res.Body, 16<<20))
	var reply strings.Builder
	for {
		var chunk struct {
			Message struct{ Content string }
			Done    bool
			Error   string
		}
		if err := decoder.Decode(&chunk); err != nil {
			return "", errors.New("Поток ответа прерван")
		}
		if chunk.Error != "" {
			return "", errors.New(chunk.Error)
		}
		if s := chunk.Message.Content; s != "" {
			reply.WriteString(s)
			if err := delta(s); err != nil {
				return "", err
			}
		}
		if chunk.Done {
			break
		}
	}
	if strings.TrimSpace(reply.String()) == "" {
		return "", errors.New("Модель вернула пустой ответ")
	}
	return reply.String(), nil
}

func streamNeural(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		w.WriteHeader(405)
		return
	}
	var req AI20ChatRequest
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<20)).Decode(&req) != nil || strings.TrimSpace(req.Message) == "" {
		http.Error(w, "Проверьте сообщение и размер вложения", 400)
		return
	}
	cfg := LoadAI20Config()
	if cfg.Provider != "ollama" {
		http.Error(w, "Выберите Ollama в настройках AI", 409)
		return
	}
	private := cfg.IncognitoMode || req.Incognito != nil && *req.Incognito
	if private {
		cfg.MemoryEnabled = false
		cfg.AutoContext = false
	}
	ai20Mu.RLock()
	bridge := ai20Bridge
	ai20Mu.RUnlock()
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	send := func(v any) error {
		if err := json.NewEncoder(w).Encode(v); err != nil {
			return err
		}
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		return nil
	}
	reply, err := ollamaChat(r.Context(), cfg, req, bridge, func(s string) error { return send(map[string]string{"delta": s}) })
	if err != nil {
		send(map[string]string{"error": err.Error()})
		return
	}
	if !private && r.Context().Err() == nil {
		now := time.Now()
		ai20Mu.Lock()
		loadAI20HistoryLocked()
		ai20History = append(ai20History, AI20ChatMessage{Role: "user", Content: req.Message, Time: now.Format("15:04"), ID: fmt.Sprint("u_", now.UnixNano()), Attachment: req.Attachment}, AI20ChatMessage{Role: "assistant", Content: reply, Time: now.Format("15:04"), ID: fmt.Sprint("a_", now.UnixNano())})
		saveAI20HistoryLocked(cfg.HistoryLimit)
		ai20Mu.Unlock()
	}
	send(map[string]any{"done": true, "model": cfg.CustomModel})
}

// Model downloads stay on the standard local Ollama instance. Only the user starts them.
func pullNeuralModel(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		w.WriteHeader(405)
		return
	}
	name := r.URL.Query().Get("model")
	switch name {
	case "qwen2.5:1.5b", "qwen2.5:7b", "gemma3:4b":
	default:
		w.WriteHeader(400)
		return
	}
	body, _ := json.Marshal(map[string]any{"model": name, "stream": true})
	req, err := http.NewRequestWithContext(r.Context(), "POST", "http://127.0.0.1:11434/api/pull", bytes.NewReader(body))
	if err != nil {
		w.WriteHeader(500)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	client := http.Client{Timeout: 90 * time.Minute}
	resp, err := client.Do(req)
	if err != nil {
		http.Error(w, "Запустите Ollama на ПК", 503)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		http.Error(w, "Ошибка загрузки модели", 502)
		return
	}
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Cache-Control", "no-store")
	decoder := json.NewDecoder(io.LimitReader(resp.Body, 32<<20))
	for {
		var item struct {
			Status, Error    string
			Completed, Total int64
		}
		if err := decoder.Decode(&item); err != nil {
			return
		}
		if err := json.NewEncoder(w).Encode(item); err != nil {
			return
		}
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		if item.Status == "success" || item.Error != "" {
			return
		}
	}
}
