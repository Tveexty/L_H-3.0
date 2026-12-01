package core

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/Tveexty/L_H-3.0/internal/ai"
)

// ==================== LUMACORE 3.0 SHARED UTILITIES ====================

func detectHasCyrillic(s string) bool {
	for _, r := range s {
		if (r >= 0x0400 && r <= 0x04FF) || (r >= 0x0500 && r <= 0x052F) {
			return true
		}
	}
	return false
}

func fetchMyMemoryTranslate(ctx context.Context, text, srcLang, dstLang string) (string, *ai.SourceLink) {
	q := strings.TrimSpace(text)
	if q == "" {
		return "", nil
	}
	endpoint := fmt.Sprintf("https://api.mymemory.translated.net/get?q=%s&langpair=%s|%s",
		url.QueryEscape(truncateUTF8(q, 450)),
		url.QueryEscape(srcLang),
		url.QueryEscape(dstLang),
	)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", nil
	}
	resp, err := (&http.Client{Timeout: 4 * time.Second}).Do(req)
	if err != nil {
		return "", nil
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 128*1024))
	if err != nil {
		return "", nil
	}
	var parsed struct {
		ResponseData struct {
			TranslatedText string `json:"translatedText"`
		} `json:"responseData"`
	}
	if json.Unmarshal(body, &parsed) == nil && strings.TrimSpace(parsed.ResponseData.TranslatedText) != "" {
		return strings.TrimSpace(parsed.ResponseData.TranslatedText), &ai.SourceLink{
			Title:    "Перевод (" + strings.ToUpper(srcLang) + "→" + strings.ToUpper(dstLang) + ")",
			URL:      "https://mymemory.translated.net/",
			Provider: "Luma Translate",
		}
	}
	return "", nil
}

func probeOllamaStatus() (installed bool, running bool, models []string) {
	client := &http.Client{Timeout: 1200 * time.Millisecond}
	resp, err := client.Get("http://127.0.0.1:11434/api/tags")
	if err != nil {
		return false, false, nil
	}
	defer resp.Body.Close()
	var parsed struct {
		Models []struct {
			Name string `json:"name"`
		} `json:"models"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 256*1024)).Decode(&parsed) == nil {
		out := make([]string, 0, len(parsed.Models))
		for _, m := range parsed.Models {
			if m.Name != "" {
				out = append(out, m.Name)
			}
		}
		return true, true, out
	}
	return true, true, nil
}

func writeSSEEvent(w http.ResponseWriter, flusher http.Flusher, payload interface{}) {
	b, err := json.Marshal(payload)
	if err != nil {
		return
	}
	_, _ = fmt.Fprintf(w, "data: %s\n\n", string(b))
	if flusher != nil {
		flusher.Flush()
	}
}

func getCachedCurrencyRates() map[string]float64 {
	currencyMu.RLock()
	cached := currencyCache
	currencyMu.RUnlock()
	if len(cached.Rates) == 0 || time.Since(cached.UpdatedAt) > 30*time.Minute {
		go func() { _ = FetchLiveCurrencySnapshot("USD") }()
	}
	if len(cached.Rates) > 0 {
		cp := make(map[string]float64, len(cached.Rates))
		for k, v := range cached.Rates {
			cp[k] = v
		}
		return cp
	}
	return nil
}
