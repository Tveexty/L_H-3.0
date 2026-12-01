package ai

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// ==================== LUMA OS 1.9: SPOTLIGHT COMMAND CENTER EVALUATOR ====================
// Instant <1ms evaluator for:
//   - Math expressions: "1250 * 0.85", "(4500+1200)/3", "2^10", "sqrt(144)", "15% of 8900", "2000 + 18%"
//   - Currency conversions: "100 USD to EUR", "5000 RUB в USD", "250 EUR to RUB", "1 BTC to USD"
//   - Unit conversions: "10 km to mi", "75 kg to lb", "36.6 C to F", "512 GB to MB", "100 km/h to m/s"
//   - Direct /ai Nitrogen prefix detection
//   - Shallow instant document search across Desktop / Documents / Downloads

type SpotlightEvalResult struct {
	OK        bool   `json:"ok"`
	Matched   bool   `json:"matched"`
	Kind      string `json:"kind"` // math | currency | unit | ai_prefix | none
	Input     string `json:"input"`
	Result    string `json:"result"`
	Formatted string `json:"formatted"`
	Detail    string `json:"detail"`
	CopyValue string `json:"copy_value"`
	AIPrompt  string `json:"ai_prompt,omitempty"`
}

// Fallback baseline USD exchange rates (used if offline or before first live sync)
var fallbackPerUSD = map[string]float64{
	"USD":  1.0,
	"EUR":  0.92,
	"RUB":  92.5,
	"GBP":  0.79,
	"CNY":  7.24,
	"JPY":  154.0,
	"KZT":  495.0,
	"BYN":  3.27,
	"UAH":  41.3,
	"TRY":  34.4,
	"CHF":  0.88,
	"CAD":  1.39,
	"AUD":  1.53,
	"USDT": 1.0,
	"BTC":  0.0000105,
	"ETH":  0.00031,
}

var currencyAliases = map[string]string{
	"usd": "USD", "$": "USD", "доллар": "USD", "долларов": "USD", "доллара": "USD", "бакс": "USD", "баксов": "USD",
	"eur": "EUR", "€": "EUR", "евро": "EUR",
	"rub": "RUB", "₽": "RUB", "руб": "RUB", "рубль": "RUB", "рублей": "RUB", "рубля": "RUB",
	"gbp": "GBP", "£": "GBP", "фунт": "GBP", "фунтов": "GBP",
	"cny": "CNY", "¥": "CNY", "юань": "CNY", "юаней": "CNY",
	"jpy": "JPY", "иен": "JPY", "йен": "JPY",
	"kzt": "KZT", "тенге": "KZT", "₸": "KZT",
	"byn": "BYN", "uah": "UAH", "грн": "UAH", "₴": "UAH",
	"try": "TRY", "лир": "TRY", "chf": "CHF", "cad": "CAD", "aud": "AUD",
	"usdt": "USDT", "btc": "BTC", "биткоин": "BTC", "eth": "ETH",
}

var (
	rePctOf   = regexp.MustCompile(`(?i)^\s*([+-]?\d+(?:[.,]\d+)?)\s*%\s*(?:of|от)\s*([+-]?\d+(?:[.,]\d+)?)\s*$`)
	rePlusPct = regexp.MustCompile(`(?i)^\s*([+-]?\d+(?:[.,]\d+)?)\s*([+-])\s*([+-]?\d+(?:[.,]\d+)?)\s*%\s*$`)
	reConv    = regexp.MustCompile(`(?i)^\s*([+-]?\d+(?:[.,]\d+)?)\s*([a-zA-Zа-яА-ЯёЁ°$€₽£¥₸₴/]+)\s*(?:to|in|into|в|на|=|->)\s*([a-zA-Zа-яА-ЯёЁ°$€₽£¥₸₴/]+)\s*$`)
)

func formatCleanNumber(v float64) string {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return "Ошибка"
	}
	if math.Abs(v-math.Round(v)) < 1e-9 && math.Abs(v) < 1e15 {
		return strconv.FormatInt(int64(math.Round(v)), 10)
	}
	absV := math.Abs(v)
	dec := 4
	if absV >= 100 {
		dec = 2
	} else if absV >= 1 {
		dec = 4
	} else if absV > 0 && absV < 0.01 {
		dec = 6
	}
	s := strconv.FormatFloat(v, 'f', dec, 64)
	s = strings.TrimRight(s, "0")
	s = strings.TrimRight(s, ".")
	if s == "-0" {
		s = "0"
	}
	return s
}

func parseFlexFloat(s string) (float64, error) {
	return strconv.ParseFloat(strings.ReplaceAll(strings.TrimSpace(s), ",", "."), 64)
}

// ---- Recursive-descent safe arithmetic parser ----
type spotMathParser struct {
	s   string
	pos int
}

func (p *spotMathParser) skipWS() {
	for p.pos < len(p.s) && unicode.IsSpace(rune(p.s[p.pos])) {
		p.pos++
	}
}

func (p *spotMathParser) parseExpr() (float64, bool) {
	v, ok := p.parseTerm()
	if !ok {
		return 0, false
	}
	for {
		p.skipWS()
		if p.pos >= len(p.s) {
			break
		}
		op := p.s[p.pos]
		if op != '+' && op != '-' {
			break
		}
		p.pos++
		r, ok2 := p.parseTerm()
		if !ok2 {
			return 0, false
		}
		if op == '+' {
			v += r
		} else {
			v -= r
		}
	}
	return v, true
}

func (p *spotMathParser) parseTerm() (float64, bool) {
	v, ok := p.parsePow()
	if !ok {
		return 0, false
	}
	for {
		p.skipWS()
		if p.pos >= len(p.s) {
			break
		}
		op := p.s[p.pos]
		if op != '*' && op != '/' && op != '%' {
			break
		}
		p.pos++
		r, ok2 := p.parsePow()
		if !ok2 {
			return 0, false
		}
		switch op {
		case '*':
			v *= r
		case '/':
			if r == 0 {
				return 0, false
			}
			v /= r
		case '%':
			if r == 0 {
				return 0, false
			}
			v = math.Mod(v, r)
		}
	}
	return v, true
}

func (p *spotMathParser) parsePow() (float64, bool) {
	base, ok := p.parseUnary()
	if !ok {
		return 0, false
	}
	p.skipWS()
	if p.pos < len(p.s) && p.s[p.pos] == '^' {
		p.pos++
		exp, ok2 := p.parsePow()
		if !ok2 {
			return 0, false
		}
		return math.Pow(base, exp), true
	}
	return base, true
}

func (p *spotMathParser) parseUnary() (float64, bool) {
	p.skipWS()
	if p.pos < len(p.s) {
		if p.s[p.pos] == '+' {
			p.pos++
			return p.parseUnary()
		}
		if p.s[p.pos] == '-' {
			p.pos++
			v, ok := p.parseUnary()
			return -v, ok
		}
	}
	return p.parsePrimary()
}

func (p *spotMathParser) parsePrimary() (float64, bool) {
	p.skipWS()
	if p.pos >= len(p.s) {
		return 0, false
	}
	if p.s[p.pos] == '(' {
		p.pos++
		v, ok := p.parseExpr()
		p.skipWS()
		if !ok || p.pos >= len(p.s) || p.s[p.pos] != ')' {
			return 0, false
		}
		p.pos++
		return v, true
	}
	// Named math functions & constants
	start := p.pos
	for p.pos < len(p.s) && unicode.IsLetter(rune(p.s[p.pos])) {
		p.pos++
	}
	if p.pos > start {
		ident := strings.ToLower(p.s[start:p.pos])
		if ident == "pi" {
			return math.Pi, true
		}
		if ident == "e" {
			return math.E, true
		}
		p.skipWS()
		if p.pos < len(p.s) && p.s[p.pos] == '(' {
			p.pos++
			arg, ok := p.parseExpr()
			p.skipWS()
			if !ok || p.pos >= len(p.s) || p.s[p.pos] != ')' {
				return 0, false
			}
			p.pos++
			switch ident {
			case "sqrt":
				if arg < 0 {
					return 0, false
				}
				return math.Sqrt(arg), true
			case "abs":
				return math.Abs(arg), true
			case "round":
				return math.Round(arg), true
			case "floor":
				return math.Floor(arg), true
			case "ceil":
				return math.Ceil(arg), true
			case "sin":
				return math.Sin(arg * math.Pi / 180.0), true
			case "cos":
				return math.Cos(arg * math.Pi / 180.0), true
			case "tan":
				return math.Tan(arg * math.Pi / 180.0), true
			case "log":
				if arg <= 0 {
					return 0, false
				}
				return math.Log10(arg), true
			case "ln":
				if arg <= 0 {
					return 0, false
				}
				return math.Log(arg), true
			}
		}
		return 0, false
	}

	// Number literal
	numStart := p.pos
	hasDot := false
	for p.pos < len(p.s) {
		ch := p.s[p.pos]
		if ch >= '0' && ch <= '9' {
			p.pos++
		} else if ch == '.' && !hasDot {
			hasDot = true
			p.pos++
		} else {
			break
		}
	}
	if p.pos == numStart {
		return 0, false
	}
	val, err := strconv.ParseFloat(p.s[numStart:p.pos], 64)
	if err != nil {
		return 0, false
	}
	return val, true
}

func evalSafeMath(raw string) (float64, bool) {
	clean := strings.TrimSpace(raw)
	clean = strings.TrimPrefix(clean, "=")
	clean = strings.ReplaceAll(clean, ",", ".")
	clean = strings.ReplaceAll(clean, "×", "*")
	clean = strings.ReplaceAll(clean, "÷", "/")
	clean = strings.ReplaceAll(clean, "−", "-")
	clean = strings.ReplaceAll(clean, "**", "^")
	if len(clean) < 2 || len(clean) > 120 {
		return 0, false
	}
	// Require at least one operator or function so plain numbers like "2026" don't hijack app search
	if !strings.ContainsAny(clean, "+-*/^%(") {
		return 0, false
	}
	p := &spotMathParser{s: clean}
	v, ok := p.parseExpr()
	if !ok {
		return 0, false
	}
	p.skipWS()
	if p.pos != len(p.s) || math.IsNaN(v) || math.IsInf(v, 0) {
		return 0, false
	}
	return v, true
}

type unitSpec struct {
	category string
	toBase   float64
	label    string
}

var unitTable = map[string]unitSpec{
	// Length (base: meter)
	"m": {"length", 1, "м"}, "м": {"length", 1, "м"},
	"km": {"length", 1000, "км"}, "км": {"length", 1000, "км"},
	"cm": {"length", 0.01, "см"}, "см": {"length", 0.01, "см"},
	"mm": {"length", 0.001, "мм"}, "мм": {"length", 0.001, "мм"},
	"mi": {"length", 1609.344, "mi"}, "mile": {"length", 1609.344, "mi"}, "miles": {"length", 1609.344, "mi"}, "миль": {"length", 1609.344, "миль"}, "мили": {"length", 1609.344, "мили"},
	"ft": {"length", 0.3048, "ft"}, "фут": {"length", 0.3048, "фут"}, "футов": {"length", 0.3048, "фт"},
	"in": {"length", 0.0254, "in"}, "inch": {"length", 0.0254, "in"}, "дюйм": {"length", 0.0254, "дюйм"}, "дюймов": {"length", 0.0254, "дюйм"},
	"yd": {"length", 0.9144, "yd"},
	// Mass (base: kilogram)
	"kg": {"mass", 1, "кг"}, "кг": {"mass", 1, "кг"},
	"g": {"mass", 0.001, "г"}, "г": {"mass", 0.001, "г"}, "гр": {"mass", 0.001, "г"},
	"mg": {"mass", 1e-6, "мг"}, "мг": {"mass", 1e-6, "мг"},
	"t": {"mass", 1000, "т"}, "т": {"mass", 1000, "т"},
	"lb": {"mass", 0.45359237, "lb"}, "lbs": {"mass", 0.45359237, "lb"}, "фунт": {"mass", 0.45359237, "фунт"},
	"oz": {"mass", 0.028349523, "oz"},
	// Data (base: byte, binary 1024)
	"b": {"data", 1, "B"}, "б": {"data", 1, "Б"},
	"kb": {"data", 1024, "KB"}, "кб": {"data", 1024, "КБ"},
	"mb": {"data", 1024 * 1024, "MB"}, "мб": {"data", 1024 * 1024, "МБ"},
	"gb": {"data", 1024 * 1024 * 1024, "GB"}, "гб": {"data", 1024 * 1024 * 1024, "ГБ"},
	"tb": {"data", 1024 * 1024 * 1024 * 1024, "TB"}, "тб": {"data", 1024 * 1024 * 1024 * 1024, "ТБ"},
	// Speed (base: m/s)
	"m/s": {"speed", 1, "м/с"}, "м/с": {"speed", 1, "м/с"},
	"km/h": {"speed", 1.0 / 3.6, "км/ч"}, "kmh": {"speed", 1.0 / 3.6, "км/ч"}, "км/ч": {"speed", 1.0 / 3.6, "км/ч"},
	"mph": {"speed", 0.44704, "mph"},
	// Volume (base: liter)
	"l": {"volume", 1, "л"}, "л": {"volume", 1, "л"},
	"ml": {"volume", 0.001, "мл"}, "мл": {"volume", 0.001, "мл"},
	"gal": {"volume", 3.785411784, "gal"},
	// Time (base: second)
	"s": {"time", 1, "с"}, "sec": {"time", 1, "с"}, "с": {"time", 1, "с"}, "сек": {"time", 1, "сек"},
	"min": {"time", 60, "мин"}, "мин": {"time", 60, "мин"},
	"h": {"time", 3600, "ч"}, "hr": {"time", 3600, "ч"}, "ч": {"time", 3600, "ч"},
	"d": {"time", 86400, "дн"}, "day": {"time", 86400, "дн"}, "days": {"time", 86400, "дн"}, "дн": {"time", 86400, "дн"},
}

func normalizeTempUnit(u string) string {
	s := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(u)), "°")
	switch s {
	case "c", "cel", "celsius", "с":
		return "C"
	case "f", "fahr", "fahrenheit", "ф":
		return "F"
	case "k", "kelvin", "к":
		return "K"
	}
	return ""
}

// EvaluateSpotlightQuery performs instant math, currency, unit, or /ai prefix evaluation.
func EvaluateSpotlightQuery(raw string, ratesFn func() map[string]float64) SpotlightEvalResult {
	q := strings.TrimSpace(raw)
	if q == "" {
		return SpotlightEvalResult{OK: true, Matched: false, Kind: "none", Input: q}
	}

	// 1. Direct /ai prefix -> Luma AI Nitrogen
	low := strings.ToLower(q)
	if strings.HasPrefix(low, "/ai ") || low == "/ai" || strings.HasPrefix(low, "/ии ") {
		prompt := strings.TrimSpace(q[3:])
		return SpotlightEvalResult{
			OK:        true,
			Matched:   true,
			Kind:      "ai_prefix",
			Input:     q,
			Result:    prompt,
			Formatted: "Спросить Luma AI Nitrogen",
			Detail:    "Прямой запрос к нейросети Luma AI (Enter для мгновенного ответа)",
			AIPrompt:  prompt,
		}
	}

	// 2. Percentage shortcuts: "15% of 8900", "2000 + 18%"
	if m := rePctOf.FindStringSubmatch(q); len(m) == 3 {
		pct, err1 := parseFlexFloat(m[1])
		base, err2 := parseFlexFloat(m[2])
		if err1 == nil && err2 == nil {
			val := base * (pct / 100.0)
			f := formatCleanNumber(val)
			return SpotlightEvalResult{
				OK: true, Matched: true, Kind: "math", Input: q,
				Result: f, Formatted: f, CopyValue: f,
				Detail: fmt.Sprintf("%s%% от %s", m[1], m[2]),
			}
		}
	}
	if m := rePlusPct.FindStringSubmatch(q); len(m) == 4 {
		base, err1 := parseFlexFloat(m[1])
		pct, err2 := parseFlexFloat(m[3])
		if err1 == nil && err2 == nil {
			delta := base * (pct / 100.0)
			val := base + delta
			if m[2] == "-" {
				val = base - delta
			}
			f := formatCleanNumber(val)
			return SpotlightEvalResult{
				OK: true, Matched: true, Kind: "math", Input: q,
				Result: f, Formatted: f, CopyValue: f,
				Detail: fmt.Sprintf("%s %s %s%% (Δ = %s)", m[1], m[2], m[3], formatCleanNumber(delta)),
			}
		}
	}

	// 3. Currency & Unit conversions ("100 USD to EUR", "10 km to mi", "36.6 C to F")
	if m := reConv.FindStringSubmatch(q); len(m) == 4 {
		amt, err := parseFlexFloat(m[1])
		if err == nil {
			fromRaw := strings.ToLower(strings.TrimSpace(m[2]))
			toRaw := strings.ToLower(strings.TrimSpace(m[3]))

			// 3a. Currency check
			fromCur, okF := currencyAliases[fromRaw]
			toCur, okT := currencyAliases[toRaw]
			if okF && okT {
				rates := make(map[string]float64, len(fallbackPerUSD))
				for k, v := range fallbackPerUSD {
					rates[k] = v
				}
				liveUsed := false
				if ratesFn != nil {
					if live := ratesFn(); len(live) > 0 {
						for k, v := range live {
							if v > 0 {
								rates[strings.ToUpper(k)] = v
								liveUsed = true
							}
						}
					}
				}
				rf, hasF := rates[fromCur]
				rt, hasT := rates[toCur]
				if hasF && hasT && rf > 0 && rt > 0 {
					usd := amt / rf
					converted := usd * rt
					valStr := formatCleanNumber(converted)
					rate1 := formatCleanNumber(rt / rf)
					srcTag := "базовый курс"
					if liveUsed {
						srcTag = "живой курс"
					}
					return SpotlightEvalResult{
						OK: true, Matched: true, Kind: "currency", Input: q,
						Result:    valStr,
						Formatted: fmt.Sprintf("%s %s", valStr, toCur),
						CopyValue: valStr,
						Detail:    fmt.Sprintf("%s %s = %s %s (1 %s = %s %s · %s)", formatCleanNumber(amt), fromCur, valStr, toCur, fromCur, rate1, toCur, srcTag),
					}
				}
			}

			// 3b. Temperature check
			tf := normalizeTempUnit(fromRaw)
			tt := normalizeTempUnit(toRaw)
			if tf != "" && tt != "" && tf != tt {
				var c float64
				switch tf {
				case "C":
					c = amt
				case "F":
					c = (amt - 32.0) * 5.0 / 9.0
				case "K":
					c = amt - 273.15
				}
				var out float64
				switch tt {
				case "C":
					out = c
				case "F":
					out = c*9.0/5.0 + 32.0
				case "K":
					out = c + 273.15
				}
				valStr := formatCleanNumber(out)
				return SpotlightEvalResult{
					OK: true, Matched: true, Kind: "unit", Input: q,
					Result:    valStr,
					Formatted: fmt.Sprintf("%s °%s", valStr, tt),
					CopyValue: valStr,
					Detail:    fmt.Sprintf("Температура: %s °%s → %s °%s", formatCleanNumber(amt), tf, valStr, tt),
				}
			}

			// 3c. General physical/data units
			uf, okUF := unitTable[fromRaw]
			ut, okUT := unitTable[toRaw]
			if okUF && okUT && uf.category == ut.category {
				converted := (amt * uf.toBase) / ut.toBase
				valStr := formatCleanNumber(converted)
				return SpotlightEvalResult{
					OK: true, Matched: true, Kind: "unit", Input: q,
					Result:    valStr,
					Formatted: fmt.Sprintf("%s %s", valStr, ut.label),
					CopyValue: valStr,
					Detail:    fmt.Sprintf("Конвертер величин: %s %s = %s %s", formatCleanNumber(amt), uf.label, valStr, ut.label),
				}
			}
		}
	}

	// 4. Safe arithmetic expression
	if val, ok := evalSafeMath(q); ok {
		f := formatCleanNumber(val)
		return SpotlightEvalResult{
			OK: true, Matched: true, Kind: "math", Input: q,
			Result:    f,
			Formatted: f,
			CopyValue: f,
			Detail:    fmt.Sprintf("Калькулятор: %s = %s (Enter — скопировать)", q, f),
		}
	}

	return SpotlightEvalResult{OK: true, Matched: false, Kind: "none", Input: q}
}

type QuickFileHit struct {
	Name  string `json:"name"`
	Path  string `json:"path"`
	IsDir bool   `json:"is_dir"`
	Ext   string `json:"ext"`
	Group string `json:"group"`
	Size  int64  `json:"size"`
}

func quickSearchUserFiles(query string, limit int) []QuickFileHit {
	q := strings.ToLower(strings.TrimSpace(query))
	if len(q) < 2 {
		return []QuickFileHit{}
	}
	if limit <= 0 || limit > 20 {
		limit = 10
	}
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return []QuickFileHit{}
	}
	roots := []struct {
		dir   string
		label string
	}{
		{filepath.Join(home, "Desktop"), "Рабочий стол"},
		{filepath.Join(home, "Documents"), "Документы"},
		{filepath.Join(home, "Downloads"), "Загрузки"},
		{filepath.Join(home, "Pictures"), "Изображения"},
	}

	hits := make([]QuickFileHit, 0)
	seen := make(map[string]bool)
	for _, rt := range roots {
		entries, err := os.ReadDir(rt.dir)
		if err != nil {
			continue
		}
		for _, e := range entries {
			if len(hits) >= limit {
				return hits
			}
			name := e.Name()
			if strings.HasPrefix(name, ".") || strings.EqualFold(name, "desktop.ini") {
				continue
			}
			full := filepath.Join(rt.dir, name)
			if strings.Contains(strings.ToLower(name), q) && !seen[full] {
				seen[full] = true
				var sz int64
				if info, err2 := e.Info(); err2 == nil {
					sz = info.Size()
				}
				hits = append(hits, QuickFileHit{
					Name:  name,
					Path:  full,
					IsDir: e.IsDir(),
					Ext:   strings.ToLower(filepath.Ext(name)),
					Group: rt.label,
					Size:  sz,
				})
			}
			// One-level shallow folder scan so nested project docs are found instantaneously
			if e.IsDir() && len(hits) < limit {
				subEntries, errSub := os.ReadDir(full)
				if errSub != nil {
					continue
				}
				for i, se := range subEntries {
					if i >= 40 || len(hits) >= limit {
						break
					}
					sname := se.Name()
					if strings.HasPrefix(sname, ".") {
						continue
					}
					sfull := filepath.Join(full, sname)
					if strings.Contains(strings.ToLower(sname), q) && !seen[sfull] {
						seen[sfull] = true
						var sz int64
						if info, err2 := se.Info(); err2 == nil {
							sz = info.Size()
						}
						hits = append(hits, QuickFileHit{
							Name:  sname,
							Path:  sfull,
							IsDir: se.IsDir(),
							Ext:   strings.ToLower(filepath.Ext(sname)),
							Group: rt.label + " / " + name,
							Size:  sz,
						})
					}
				}
			}
		}
	}
	return hits
}

// RegisterSpotlightRoutes mounts Luma OS 1.9 Spotlight evaluator and shallow file quick-search endpoints.
func RegisterSpotlightRoutes(mux *http.ServeMux, ratesFn func() map[string]float64) {
	mux.HandleFunc("/api/kernel/spotlight/eval", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		q := r.URL.Query().Get("q")
		res := EvaluateSpotlightQuery(q, ratesFn)
		_ = json.NewEncoder(w).Encode(res)
	})

	mux.HandleFunc("/api/kernel/fs/quicksearch", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		q := r.URL.Query().Get("q")
		hits := quickSearchUserFiles(q, 10)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"ok":    true,
			"query": q,
			"files": hits,
		})
	})
}
