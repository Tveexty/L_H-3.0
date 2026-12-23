using System.Net.Http;
using System.Text;
using System.Text.Json;

namespace LumaBrowser;

sealed partial class Browser
{
    static readonly HttpClient TranslateHttp = CreateTranslateClient();
    static readonly object CacheLock = new();
    static readonly Dictionary<string, LinkedListNode<(string key, string val)>> TranslateCache = new(StringComparer.Ordinal);
    static readonly LinkedList<(string key, string val)> TranslateLru = new();
    const int MaxCacheEntries = 4000;
    const string BatchDelim = "\n⟦LUMA⟧\n";

    static readonly string[] SupportedLangs =
        ["ru", "en", "uk", "de", "fr", "es", "it", "pl", "tr", "zh-CN", "ja", "ko", "ro", "pt"];

    static HttpClient CreateTranslateClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) LumaBrowser/2.2.1-beta");
        return client;
    }

    static string? CacheGet(string key)
    {
        lock (CacheLock)
        {
            if (TranslateCache.TryGetValue(key, out var node))
            {
                TranslateLru.Remove(node);
                TranslateLru.AddFirst(node);
                return node.Value.val;
            }
        }
        return null;
    }

    static void CachePut(string key, string val)
    {
        lock (CacheLock)
        {
            if (TranslateCache.TryGetValue(key, out var existing))
            {
                TranslateLru.Remove(existing);
                existing.Value = (key, val);
                TranslateLru.AddFirst(existing);
                return;
            }
            var node = TranslateLru.AddFirst((key, val));
            TranslateCache[key] = node;
            while (TranslateCache.Count > MaxCacheEntries && TranslateLru.Last is { } last)
            {
                TranslateCache.Remove(last.Value.key);
                TranslateLru.RemoveLast();
            }
        }
    }

    static string NormalizeLang(string lang)
    {
        if (string.IsNullOrWhiteSpace(lang)) return "auto";
        string l = lang.Trim();
        if (l.Equals("auto", StringComparison.OrdinalIgnoreCase)) return "auto";
        if (l.StartsWith("zh", StringComparison.OrdinalIgnoreCase)) return "zh-CN";
        int dash = l.IndexOf('-');
        if (dash > 0) l = l[..dash];
        l = l.ToLowerInvariant();
        return SupportedLangs.FirstOrDefault(s => s.Equals(l, StringComparison.OrdinalIgnoreCase)) ?? "ru";
    }

    static async Task<string> TranslateTextAsync(string text, string source, string target)
    {
        if (string.IsNullOrWhiteSpace(text)) return text;
        // Keep whole Unicode characters and never discard the tail of a selection.
        if (text.Length > 1400)
        {
            var parts = new StringBuilder();
            for (int start = 0; start < text.Length;)
            {
                int end = Math.Min(text.Length, start + 1400);
                if (end < text.Length && char.IsHighSurrogate(text[end - 1])) end--;
                parts.Append(await TranslateTextAsync(text[start..end],source,target));
                start=end;
            }
            return parts.ToString();
        }
        string src = source.Length == 0 ? "auto" : source;
        string key = src + "|" + target + "|" + text;
        if (CacheGet(key) is { } cached) return cached;

        // Primary: Google Translate GTX endpoint (C#-side, zero CORS)
        try
        {
            string url = $"https://translate.googleapis.com/translate_a/single?client=gtx&sl={Uri.EscapeDataString(src)}&tl={Uri.EscapeDataString(target)}&dt=t&q={Uri.EscapeDataString(text)}";
            using var resp = await TranslateHttp.GetAsync(url);
            if (resp.IsSuccessStatusCode)
            {
                string json = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                var sb = new StringBuilder();
                if (doc.RootElement.ValueKind == JsonValueKind.Array && doc.RootElement.GetArrayLength() > 0)
                {
                    foreach (var part in doc.RootElement[0].EnumerateArray())
                    {
                        if (part.ValueKind == JsonValueKind.Array && part.GetArrayLength() > 0 && part[0].ValueKind == JsonValueKind.String)
                            sb.Append(part[0].GetString());
                    }
                }
                string result = sb.ToString();
                if (result.Length > 0)
                {
                    CachePut(key, result);
                    return result;
                }
            }
        }
        catch (Exception) { }

        // MyMemory limits q to 500 UTF-8 bytes. Split instead of truncating.
        if (Encoding.UTF8.GetByteCount(text)>480)
        {
            int mid=text.Length/2;
            if (char.IsLowSurrogate(text[mid])) mid++;
            return await TranslateTextAsync(text[..mid],source,target) + await TranslateTextAsync(text[mid..],source,target);
        }
        try
        {
            string srcPair = src == "auto" ? (target == "en" ? "ru" : "en") : src;
            string url = $"https://api.mymemory.translated.net/get?q={Uri.EscapeDataString(text)}&langpair={Uri.EscapeDataString(srcPair)}|{Uri.EscapeDataString(target)}";
            using var resp = await TranslateHttp.GetAsync(url);
            if (resp.IsSuccessStatusCode)
            {
                string json = await resp.Content.ReadAsStringAsync();
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("responseData", out var rd)
                    && rd.TryGetProperty("translatedText", out var tt)
                    && tt.GetString() is { Length: > 0 } fallback)
                {
                    CachePut(key, fallback);
                    return fallback;
                }
            }
        }
        catch (Exception) { }

        throw new HttpRequestException("Сервисы перевода не ответили");
    }

    static async Task<string[]> TranslateBatchAsync(string[] items, string source, string target)
    {
        var results = new string[items.Length];
        var pendingIdx = new List<int>();
        var pendingTxt = new List<string>();
        for (int i = 0; i < items.Length; i++)
        {
            string key = source + "|" + target + "|" + items[i];
            if (CacheGet(key) is { } cached) results[i] = cached;
            else { pendingIdx.Add(i); pendingTxt.Add(items[i]); }
        }
        if (pendingTxt.Count == 0) return results;

        // Batch chunk under ~2400 chars
        int pos = 0;
        while (pos < pendingTxt.Count)
        {
            var chunk = new List<string>();
            var chunkIdx = new List<int>();
            int totalLen = 0;
            while (pos < pendingTxt.Count && chunk.Count < 35 && (totalLen + pendingTxt[pos].Length < 2400 || chunk.Count == 0))
            {
                chunk.Add(pendingTxt[pos]);
                chunkIdx.Add(pendingIdx[pos]);
                totalLen += pendingTxt[pos].Length + BatchDelim.Length;
                pos++;
            }

            if (chunk.Count == 1)
            {
                results[chunkIdx[0]] = await TranslateTextAsync(chunk[0], source, target);
                continue;
            }

            string joined = string.Join(BatchDelim, chunk);
            string translated = await TranslateTextAsync(joined, source, target);
            var split = translated.Split(["⟦LUMA⟧", "[LUMA]", "⟦ LUMA ⟧"], StringSplitOptions.None)
                .Select(s => s.Trim('\r', '\n'))
                .ToArray();

            if (split.Length == chunk.Count)
            {
                for (int k = 0; k < chunk.Count; k++)
                {
                    string val = split[k].Trim();
                    if (val.Length == 0) val = chunk[k];
                    CachePut(source + "|" + target + "|" + chunk[k], val);
                    results[chunkIdx[k]] = val;
                }
            }
            else
            {
                // Fallback individually when delimiter count differs
                for (int k = 0; k < chunk.Count; k++)
                    results[chunkIdx[k]] = await TranslateTextAsync(chunk[k], source, target);
            }
        }
        return results;
    }

    void PublishTranslateState() => Send(new { translate = prefs.translate });

    async Task TranslateTabAsync(Tab t, string? overrideTarget = null, bool silent = false)
    {
        if (exiting || t.View?.CoreWebView2 is not { } page || !Web(t.Url))
        {
            if (!silent) Notify("Откройте сайт для перевода");
            return;
        }
        string target = NormalizeLang(overrideTarget ?? prefs.translate.target);
        if (target == "auto") target = "ru";
        string source = NormalizeLang(prefs.translate.source);
        string mode = prefs.translate.mode == "bilingual" ? "bilingual" : "replace";
        if (!silent) Notify("Переводим страницу…");

        try
        {
            const string collectScript = """
                (() => {
                  const skip = new Set(['SCRIPT','STYLE','NOSCRIPT','TEXTAREA','INPUT','CODE','PRE','KBD','SAMP','SVG','PATH','SELECT','OPTION']);
                  if (!window.__lumaOrigNodes) window.__lumaOrigNodes = [];
                  // Restore prior before re-translating
                  if (window.__lumaOrigNodes.length) {
                    for (const item of window.__lumaOrigNodes) {
                      if (item.node && item.node.parentNode) item.node.nodeValue = item.orig;
                    }
                    document.querySelectorAll('.__luma_bi').forEach(n => n.remove());
                    window.__lumaOrigNodes = [];
                  }
                  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
                  const nodes = [];
                  let n;
                  while ((n = walker.nextNode()) && nodes.length < 1001) {
                    const parent = n.parentElement;
                    if (!parent) continue;
                    if (skip.has(parent.tagName)) continue;
                    if (parent.closest('[contenteditable="true"],[translate="no"],.notranslate,[data-no-translate],code,pre,script,style')) continue;
                    const txt = (n.nodeValue || '').trim();
                    if (txt.length < 2 || !/[a-zA-Zа-яА-ЯёЁ\u3040-\u9fff\uac00-\ud7af\u00c0-\u024f]/.test(txt)) continue;
                    if (/^[\d\s.,:;!?@#$%^&*()_+\-=[\]{}|/\\<>'"~`]+$/.test(txt)) continue;
                    const rect = parent.getBoundingClientRect();
                    const inView = rect.bottom >= -200 && rect.top <= window.innerHeight + 1200;
                    nodes.push({ node: n, orig: n.nodeValue, txt, inView });
                  }
                  nodes.sort((a, b) => (a.inView === b.inView ? 0 : a.inView ? -1 : 1));
                  window.__lumaTrLimited = nodes.length > 1000;
                  window.__lumaOrigNodes = nodes.slice(0, 1000);
                  return JSON.stringify(window.__lumaOrigNodes.map(x => x.txt));
                })();
                """;

            string rawJson = await page.ExecuteScriptAsync(collectScript);
            string? arrJson = JsonSerializer.Deserialize<string>(rawJson);
            if (string.IsNullOrEmpty(arrJson)) return;
            var texts = JsonSerializer.Deserialize<string[]>(arrJson) ?? [];
            if (texts.Length == 0)
            {
                if (!silent) Notify("Нет текста для перевода");
                return;
            }

            var translated = await TranslateBatchAsync(texts, source, target);
            if (exiting || t.View?.CoreWebView2 != page) return;

            if (t.View?.CoreWebView2 != page || !texts.Where((txt,i)=>txt!=translated[i]).Any())
            {
                if (!silent) Notify("Нет изменившегося текста для перевода");
                return;
            }
            string listJson = JsonSerializer.Serialize(translated);
            string modeJson = JsonSerializer.Serialize(mode);
            await page.ExecuteScriptAsync($$"""
                (() => {
                  const arr = {{listJson}};
                  const mode = {{modeJson}};
                  const items = window.__lumaOrigNodes || [];
                  document.querySelectorAll('.__luma_bi').forEach(n => n.remove());
                  for (let i = 0; i < Math.min(items.length, arr.length); i++) {
                    const it = items[i];
                    const tr = arr[i];
                    if (!it.node || !it.node.parentNode || !tr) continue;
                    if (mode === 'bilingual') {
                      it.node.nodeValue = it.orig;
                      const span = document.createElement('span');
                      span.className = '__luma_bi';
                      span.textContent = ' ' + tr;
                      span.style.cssText = 'opacity:.78;font-style:italic;color:#8ad8ff;font-size:.94em';
                      it.node.parentNode.insertBefore(span, it.node.nextSibling);
                    } else {
                      const lead = it.orig.match(/^\s*/)?.[0] || '';
                      const trail = it.orig.match(/\s*$/)?.[0] || '';
                      it.node.nodeValue = lead + tr + trail;
                    }
                  }
                })();
                """);

            t.Translated = true;
            t.TranslatedTo = target;
            Sync();
            if (!silent) Notify(await page.ExecuteScriptAsync("!!window.__lumaTrLimited")=="true"
                ? "Переведена часть страницы (1000 текстовых блоков)"
                : $"Обработано текстовых блоков · {texts.Length} ({target.ToUpperInvariant()})");
        }
        catch (Exception ex)
        {
            if (!silent) Notify("Ошибка перевода: " + ex.Message);
        }
    }

    async Task RestoreOriginalTabAsync(Tab t)
    {
        if (exiting || t.View?.CoreWebView2 is not { } page) return;
        try
        {
            await page.ExecuteScriptAsync("""
                (() => {
                  if (window.__lumaOrigNodes) {
                    for (const item of window.__lumaOrigNodes) {
                      if (item.node && item.node.parentNode) item.node.nodeValue = item.orig;
                    }
                    window.__lumaOrigNodes = [];
                  }
                  document.querySelectorAll('.__luma_bi').forEach(n => n.remove());
                })();
                """);
            t.Translated = false;
            t.TranslatedTo = "";
            Sync();
            Notify("Показан оригинал страницы");
        }
        catch (Exception) { }
    }

    async Task TranslateSelectionAsync(Tab t)
    {
        if (exiting || t.View?.CoreWebView2 is not { } page || !Web(t.Url))
        {
            Notify("Выделите текст на сайте");
            return;
        }
        try
        {
            string raw = await page.ExecuteScriptAsync("window.getSelection ? String(window.getSelection()).trim() : ''");
            string selectedText = JsonSerializer.Deserialize<string>(raw) ?? "";
            if (selectedText.Length == 0)
            {
                await TranslateTabAsync(t);
                return;
            }
            string target = NormalizeLang(prefs.translate.target);
            if (target == "auto") target = "ru";
            string translated = await TranslateTextAsync(selectedText,
                NormalizeLang(prefs.translate.source), target);
            Send(new { translatedSelection = new { original = selectedText, translated, target } });
            Ui("translate");
        }
        catch (Exception ex) { Notify("Не удалось перевести выделение: " + ex.Message); }
    }

    static string DetectTextLanguage(string sample)
    {
        int cyr = 0, lat = 0, cjk = 0, hangul = 0;
        foreach (char ch in sample)
        {
            if (ch is >= '\u0400' and <= '\u04ff') cyr++;
            else if (ch is >= 'a' and <= 'z' or >= 'A' and <= 'Z') lat++;
            else if (ch is >= '\u4e00' and <= '\u9fff' or >= '\u3040' and <= '\u30ff') cjk++;
            else if (ch is >= '\uac00' and <= '\ud7af') hangul++;
        }
        if (cyr > lat && cyr > 6) return "ru";
        if (cjk > 4) return "zh-CN";
        if (hangul > 4) return "ko";
        if (lat > 10) return "en";
        return "";
    }

    async Task AutoTranslateIfNeededAsync(Tab t)
    {
        if (!prefs.translate.enabled || exiting || t.View?.CoreWebView2 is not { } page) return;
        string host = HostOf(t.Url);
        if (host.Length == 0) return;
        if (prefs.translate.neverSites.Any(s => host == s || host.EndsWith("." + s, StringComparison.OrdinalIgnoreCase))) return;
        bool forceAlways = prefs.translate.alwaysSites.Any(s => host == s || host.EndsWith("." + s, StringComparison.OrdinalIgnoreCase));
        if (!forceAlways && !prefs.translate.auto) return;
        if (!forceAlways)
        {
            try
            {
                string raw = await page.ExecuteScriptAsync("JSON.stringify({ l: document.documentElement.lang || '', s: (document.body ? document.body.innerText : '').slice(0, 600) })");
                string? info = JsonSerializer.Deserialize<string>(raw);
                if (string.IsNullOrEmpty(info)) return;
                using var doc = JsonDocument.Parse(info);
                string lang = NormalizeLang(doc.RootElement.GetProperty("l").GetString() ?? "");
                if (lang == "auto") lang = DetectTextLanguage(doc.RootElement.GetProperty("s").GetString() ?? "");
                string target = NormalizeLang(prefs.translate.target);
                if (lang.Length == 0 || lang == "auto" || string.Equals(lang, target, StringComparison.OrdinalIgnoreCase)) return;
                if (prefs.translate.neverLanguages.Any(nl => string.Equals(NormalizeLang(nl), lang, StringComparison.OrdinalIgnoreCase))) return;
            }
            catch (Exception) { return; }
        }
        await TranslateTabAsync(t, prefs.translate.target, silent: true);
    }

    void UpdateTranslateConfig(JsonElement arg)
    {
        var cfg = prefs.translate ??= new();
        if (arg.TryGetProperty("enabled", out var en)) cfg.enabled = en.GetBoolean();
        if (arg.TryGetProperty("auto", out var au)) cfg.auto = au.GetBoolean();
        if (arg.TryGetProperty("target", out var tg)) cfg.target = NormalizeLang(tg.GetString() ?? "ru");
        if (arg.TryGetProperty("source", out var sr)) cfg.source = NormalizeLang(sr.GetString() ?? "auto");
        if (arg.TryGetProperty("mode", out var md)) cfg.mode = md.GetString() == "bilingual" ? "bilingual" : "replace";
        if (arg.TryGetProperty("neverLanguages", out var nl) && nl.ValueKind == JsonValueKind.Array)
            cfg.neverLanguages = nl.EnumerateArray().Select(x => NormalizeLang(x.GetString() ?? "")).Where(x => x.Length > 0 && x != "auto").Distinct().ToList();
        if (arg.TryGetProperty("alwaysSites", out var al) && al.ValueKind == JsonValueKind.Array)
            cfg.alwaysSites = al.EnumerateArray().Select(x => NormalizeDomain(x.GetString() ?? "")).Where(x => x.Length > 0).Distinct().ToList();
        if (arg.TryGetProperty("neverSites", out var ns) && ns.ValueKind == JsonValueKind.Array)
            cfg.neverSites = ns.EnumerateArray().Select(x => NormalizeDomain(x.GetString() ?? "")).Where(x => x.Length > 0).Distinct().ToList();
        Dirty();
        PublishTranslateState();
    }
}
