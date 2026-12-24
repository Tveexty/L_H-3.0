package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

func modelPost(ctx context.Context, endpoint string, value, out any) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", endpoint, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	r, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return fmt.Errorf("HTTP %d", r.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(out)
}

func translateLines(ctx context.Context, cfg AI20Config, lang string, lines []string) ([]string, error) {
	if cfg.Provider != "ollama" || cfg.CustomModel == "" {
		return nil, errors.New("Настройте Ollama в Luma AI")
	}
	if !map[string]bool{"en": true, "de": true, "es": true, "ru": true}[lang] || len(lines) == 0 || len(lines) > 500 {
		return nil, errors.New("Выберите язык и от 1 до 500 субтитров")
	}
	var translated []string
	for len(lines) > 0 {
		size := min(len(lines), 16)
		raw, _ := json.Marshal(lines[:size])
		payload := map[string]any{"model": cfg.CustomModel, "stream": false,
			"format":   map[string]any{"type": "object", "required": []string{"lines"}, "properties": map[string]any{"lines": map[string]any{"type": "array", "minItems": size, "maxItems": size, "items": map[string]string{"type": "string"}}}},
			"messages": []map[string]string{{"role": "system", "content": "Translate each subtitle into " + lang + ". Preserve order, one translation per item. Return JSON with a lines array."}, {"role": "user", "content": string(raw)}}}
		var resp struct {
			Message struct{ Content string }
			Done    bool
		}
		endpoint := strings.TrimSuffix(strings.TrimRight(cfg.OllamaBaseURL, "/"), "/v1") + "/api/chat"
		var data struct{ Lines []string }
		if modelPost(ctx, endpoint, payload, &resp) != nil || !resp.Done || json.Unmarshal([]byte(resp.Message.Content), &data) != nil || len(data.Lines) != size {
			return nil, errors.New("Ollama не вернула все строки перевода")
		}
		for _, line := range data.Lines {
			if strings.TrimSpace(line) == "" {
				return nil, errors.New("Пустая строка перевода")
			}
		}
		translated = append(translated, data.Lines...)
		lines = lines[size:]
	}
	return translated, nil
}

// Only the two locally installed ComfyUI API workflows are accepted. The description is a JSON string value.
func promptWorkflow(raw []byte, prompt string) (map[string]any, error) {
	var graph map[string]any
	if json.Unmarshal(raw, &graph) != nil {
		return nil, errors.New("Нужен рабочий процесс ComfyUI в формате API")
	}
	changed := false
	for _, v := range graph {
		node, _ := v.(map[string]any)
		inputs, _ := node["inputs"].(map[string]any)
		if inputs["text"] == "LUMA_PROMPT" {
			inputs["text"] = prompt
			changed = true
		}
	}
	if !changed {
		return nil, errors.New("Укажите LUMA_PROMPT в поле text положительного запроса")
	}
	return graph, nil
}

const comfyURL = "http://127.0.0.1:8188"

func generateMedia(ctx context.Context, folder, kind, prompt string) (*http.Response, error) {
	if (kind != "image" && kind != "video") || strings.TrimSpace(prompt) == "" {
		return nil, errors.New("Введите описание")
	}
	path := filepath.Join(folder, kind+".json")
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, errors.New("Установите рабочий процесс ComfyUI в " + path)
	}
	graph, err := promptWorkflow(raw, prompt)
	if err != nil {
		return nil, err
	}
	var ticket struct {
		ID string `json:"prompt_id"`
	}
	if modelPost(ctx, comfyURL+"/prompt", map[string]any{"prompt": graph}, &ticket) != nil || ticket.ID == "" {
		return nil, errors.New("ComfyUI не принял запрос. Проверьте сервер, модели и рабочий процесс")
	}
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	type media struct{ Filename, Subfolder, Type string }
	type history struct {
		Outputs map[string]map[string]json.RawMessage
		Status  struct {
			Status string `json:"status_str"`
		}
	}
	for {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-ticker.C:
		}
		req, _ := http.NewRequestWithContext(ctx, "GET", comfyURL+"/history/"+url.PathEscape(ticket.ID), nil)
		r, err := http.DefaultClient.Do(req)
		if err != nil {
			return nil, errors.New("Соединение с ComfyUI потеряно")
		}
		var records map[string]history
		err = json.NewDecoder(io.LimitReader(r.Body, 8<<20)).Decode(&records)
		r.Body.Close()
		if err != nil {
			return nil, errors.New("Ошибка истории ComfyUI")
		}
		item, ok := records[ticket.ID]
		if !ok {
			continue
		}
		if item.Status.Status == "error" {
			return nil, errors.New("Ошибка выполнения ComfyUI")
		}
		for _, output := range item.Outputs {
			for _, key := range []string{"videos", "gifs", "images"} {
				var files []media
				if json.Unmarshal(output[key], &files) != nil {
					continue
				}
				for _, f := range files {
					ext := strings.ToLower(filepath.Ext(f.Filename))
					goodVideo := ext == ".mp4" || ext == ".webm"
					goodImage := ext == ".png" || ext == ".jpg" || ext == ".webp"
					if f.Type != "output" || (kind == "video" && !goodVideo) || (kind == "image" && !goodImage) {
						continue
					}
					q := url.Values{"type": {"output"}, "filename": {f.Filename}, "subfolder": {f.Subfolder}}
					req, _ = http.NewRequestWithContext(ctx, "GET", comfyURL+"/view?"+q.Encode(), nil)
					return http.DefaultClient.Do(req)
				}
			}
		}
		return nil, errors.New("Нет выходного файла нужного типа в ComfyUI")
	}
}

func transcribe(ctx context.Context, folder string, audio io.Reader) (json.RawMessage, error) {
	cli, err := exec.LookPath("whisper-cli")
	if err != nil {
		return nil, errors.New("Установите whisper-cli из whisper.cpp в PATH")
	}
	model := filepath.Join(folder, "ggml-base.bin")
	if _, err = os.Stat(model); err != nil {
		return nil, errors.New("Установите модель " + model)
	}
	dir, err := os.MkdirTemp("", "luma-speech-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, "input.wav")
	f, err := os.Create(file)
	if err != nil {
		return nil, err
	}
	n, err := io.Copy(f, audio)
	closeErr := f.Close()
	if n <= 44 || err != nil || closeErr != nil {
		return nil, errors.New("Нет звука или превышен предел 32 МБ")
	}
	cmd := exec.CommandContext(ctx, cli, "-m", model, "-f", file, "-l", "auto", "-oj", "-of", file)
	if cmd.Run() != nil {
		return nil, errors.New("Whisper не смог разобрать запись. Проверьте модель и звук")
	}
	var data struct{ Transcription json.RawMessage }
	raw, err := os.ReadFile(file + ".json")
	if err != nil || json.Unmarshal(raw, &data) != nil || len(data.Transcription) == 0 {
		return nil, errors.New("Whisper не вернул сегменты")
	}
	return data.Transcription, nil
}
func registerCreativeAI(mux *http.ServeMux) {
	mux.HandleFunc("/api/kernel/ai2/studio/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			w.WriteHeader(405)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Minute)
		defer cancel()
		home, _ := os.UserHomeDir()
		folder := filepath.Join(home, "LumaModels")
		action := strings.TrimPrefix(r.URL.Path, "/api/kernel/ai2/studio/")
		var q struct {
			Lang, Prompt string
			Lines        []string
		}
		if action != "speech" && json.NewDecoder(io.LimitReader(r.Body, 256<<10)).Decode(&q) != nil {
			w.WriteHeader(400)
			return
		}
		var err error
		var data any
		switch action {
		case "speech":
			data, err = transcribe(ctx, folder, r.Body)
		case "translate":
			data, err = translateLines(ctx, LoadAI20Config(), q.Lang, q.Lines)
		case "image", "video":
			var res *http.Response
			res, err = generateMedia(ctx, folder, action, q.Prompt)
			if err == nil {
				defer res.Body.Close()
				if res.StatusCode == 200 && strings.HasPrefix(res.Header.Get("Content-Type"), action+"/") {
					w.Header().Set("Content-Type", res.Header.Get("Content-Type"))
					_, _ = io.Copy(w, res.Body)
					return
				}
				err = errors.New("ComfyUI не вернул медиафайл")
			}
		default:
			w.WriteHeader(404)
			return
		}
		if err != nil {
			w.WriteHeader(422)
			data = map[string]string{"error": err.Error()}
		}
		_ = json.NewEncoder(w).Encode(data)
	})
}
