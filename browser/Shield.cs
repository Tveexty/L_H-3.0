using Microsoft.Web.WebView2.Core;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Timer = System.Windows.Forms.Timer;

namespace LumaBrowser;

sealed partial class Browser
{
    const string ShieldName = "Luma · Защита от рекламы";
    CoreWebView2BrowserExtension? blocker;
    string shieldError = "";
    bool installing, zapperActive;
    Timer? zapperTimer;
    Tab? zapperTab;
    readonly JsonElement listInfo = JsonSerializer.Deserialize<JsonElement>(Program.Read("summary.json"));

    static readonly string[] TrackerDomains =
    [
        "doubleclick.net", "googlesyndication.com", "googleadservices.com", "google-analytics.com",
        "googletagmanager.com", "googletagservices.com", "adservice.google.com", "pagead2.googlesyndication.com",
        "mc.yandex.ru", "mc.yandex.com", "an.yandex.ru", "adfox.ru", "bs.yandex.ru", "yabs.yandex.ru",
        "top-fwz1.mail.ru", "counter.yadro.ru", "counter.rambler.ru", "tns-counter.ru", "stat.online",
        "hotjar.com", "static.hotjar.com", "clarity.ms", "mixpanel.com", "api.mixpanel.com",
        "amplitude.com", "api2.amplitude.com", "segment.io", "cdn.segment.com", "api.segment.io",
        "connect.facebook.net", "pixel.facebook.com", "analytics.tiktok.com", "ads-twitter.com",
        "static.ads-twitter.com", "snap.licdn.com", "px.ads.linkedin.com", "scorecardresearch.com",
        "quantserve.com", "taboola.com", "outbrain.com", "criteo.com", "criteo.net", "pubmatic.com",
        "rubiconproject.com", "adnxs.com", "openx.net", "adform.net", "casalemedia.com", "smartadserver.com",
        "moatads.com", "doubleverify.com", "adsrvr.org", "mathtag.com", "bluekai.com", "demdex.net",
        "krxd.net", "advertising.com", "amazon-adsystem.com", "sentry.io", "bugsnag.com", "newrelic.com",
        "bam.nr-data.net", "fullstory.com", "mouseflow.com", "crazyegg.com", "luckyorange.com",
        "inspectlet.com", "heapanalytics.com", "branch.io", "appsflyer.com", "adjust.com", "onesignal.com"
    ];

    static readonly HashSet<string> TrackerSet = new(TrackerDomains, StringComparer.OrdinalIgnoreCase);

    const string AnnoyancesCss = """
        /* Luma AdBlock Pro: cookie banners & annoyances */
        #onetrust-banner-sdk,#onetrust-consent-sdk,#CybotCookiebotDialog,#CybotCookiebotDialogBodyUnderlay,
        #cookie-banner,#cookie-notice,#cookie-consent,#cookie-law-info-bar,#cookies-policy,#cookieConsent,
        #gdpr-banner,#gdpr-consent-tool-wrapper,#qc-cmp2-container,#sp_message_container_*,
        .cookie-banner,.cookie-notice,.cookie-consent,.cookie-popup,.cookie-bar,.cookie-overlay,.cookie-modal,
        .cookies-banner,.cookies-notice,.cookies-popup,.gdpr-banner,.gdpr-popup,.consent-banner,.consent-modal,
        .cc-window,.cc-banner,.osano-cm-window,.didomi-popup-container,.truste_overlay,.truste_box_overlay,
        .evidon-banner,.fc-consent-root,.fc-dialog-overlay,#usercentrics-root,.cmp-banner,.cmp-container,
        .newsletter-popup,.newsletter-modal,.subscribe-modal,.push-notification-prompt,.interstitial-ad,
        .yandex-cookie-banner,.t-popup[data-tooltip-hook="#cookies"],[class*="CookieBanner"],
        [class*="cookie-banner"],[class*="cookieConsent"],[id*="cookie-consent"],[id*="cookie-banner"],
        [aria-label*="cookie" i][role="dialog"],[aria-label*="согласие" i][role="dialog"]{
         display:none!important;pointer-events:none!important
        }
        """;

    static readonly Regex DomainRegex = new(@"^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$",
        RegexOptions.Compiled | RegexOptions.IgnoreCase);

    static string NormalizeDomain(string raw)
    {
        string s = raw.Trim().ToLowerInvariant();
        if (Uri.TryCreate(s.Contains("://", StringComparison.Ordinal) ? s : "https://" + s, UriKind.Absolute, out var u)
            && u.HostNameType == UriHostNameType.Dns)
            s = u.IdnHost.ToLowerInvariant();
        if (s.StartsWith("www.", StringComparison.Ordinal)) s = s[4..];
        s = s.Trim('.');
        return DomainRegex.IsMatch(s) ? s : "";
    }

    static string HostOf(string url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var u) && u.HostNameType == UriHostNameType.Dns
            ? u.IdnHost.ToLowerInvariant()
            : "";

    bool IsSiteAllowed(string host)
    {
        if (host.Length == 0) return true;
        return prefs.allowedSites.Any(d => host == d || host.EndsWith("." + d, StringComparison.OrdinalIgnoreCase));
    }

    void ShieldState()
    {
        string host = HostOf(selected?.Url ?? "");
        Send(new
        {
            shield = new
            {
                enabled = prefs.blockAds,
                trackers = prefs.blockTrackers,
                annoyances = prefs.blockAnnoyances,
                popups = prefs.blockPopups,
                exceptions = prefs.allowedSites,
                customDomains = prefs.customBlockedDomains,
                customSelectors = host.Length > 0 && prefs.customSelectors.TryGetValue(host, out var list) ? list.ToArray() : Array.Empty<string>(),
                totalSelectors = prefs.customSelectors.Values.Sum(l => l.Count),
                siteBlocked = selected?.BlockedCount ?? 0,
                totalBlocked = prefs.totalBlocked,
                zapper = zapperActive,
                error = shieldError,
                installing = installing || !startupFilter.Task.IsCompleted,
                listInfo
            }
        });
    }

    string WriteRules(string folder, string[] allowed, bool trackers, bool annoyances, string[] customDomains)
    {
        Directory.CreateDirectory(folder);
        var excluded = allowed.Select(s => "*://*." + s + "/*").Append("https://ui.luma.invalid/*").ToArray();
        var ruleResources = new List<object>
        {
            new { id = "network", enabled = true, path = "network.json" },
            new { id = "exceptions", enabled = true, path = "exceptions.json" },
            new { id = "trackers", enabled = trackers, path = "trackers.json" },
            new { id = "custom", enabled = customDomains.Length > 0, path = "custom.json" }
        };
        var manifest = new
        {
            manifest_version = 3,
            name = ShieldName,
            version = "2.2.1-beta",
            permissions = new[] { "declarativeNetRequest" },
            declarative_net_request = new { rule_resources = ruleResources },
            content_scripts = new[]
            {
                new
                {
                    matches = new[] { "http://*/*", "https://*/*" },
                    exclude_matches = excluded,
                    css = new[] { "hide.css" },
                    run_at = "document_start",
                    all_frames = true
                }
            }
        };
        var exceptions = allowed.Append("ui.luma.invalid").ToArray();
        var exceptionRules = new[]
        {
            new
            {
                id = 1,
                priority = 100,
                action = new { type = "allowAllRequests" },
                condition = new { requestDomains = exceptions, resourceTypes = new[] { "main_frame" } }
            }
        };
        object[] trackerRules = trackers && TrackerDomains.Length > 0
            ? [
                new
                {
                    id = 2001,
                    priority = 2,
                    action = new { type = "block" },
                    condition = new
                    {
                        requestDomains = TrackerDomains,
                        resourceTypes = new[] { "script", "image", "xmlhttprequest", "sub_frame", "ping", "other" }
                    }
                }
            ]
            : [];
        object[] customRules = customDomains.Length > 0
            ? [
                new
                {
                    id = 3001,
                    priority = 5,
                    action = new { type = "block" },
                    condition = new
                    {
                        requestDomains = customDomains,
                        resourceTypes = new[] { "script", "image", "xmlhttprequest", "sub_frame", "media", "stylesheet", "ping", "other" }
                    }
                }
            ]
            : [];

        File.WriteAllText(Path.Combine(folder, "manifest.json"), JsonSerializer.Serialize(manifest));
        File.WriteAllText(Path.Combine(folder, "exceptions.json"), JsonSerializer.Serialize(exceptionRules));
        File.WriteAllText(Path.Combine(folder, "trackers.json"), JsonSerializer.Serialize(trackerRules));
        File.WriteAllText(Path.Combine(folder, "custom.json"), JsonSerializer.Serialize(customRules));
        string css = Program.Read("hide.css");
        if (annoyances) css += "\n" + AnnoyancesCss + "\n";
        File.WriteAllText(Path.Combine(folder, "hide.css"), css);
        using var output = File.Create(Path.Combine(folder, "network.json"));
        using var reader = new GZipStream(Program.Resource("rules.gz"), CompressionMode.Decompress);
        reader.CopyTo(output);
        return folder;
    }

    async Task ApplyShield()
    {
        if (installing) return;
        installing = true;
        shieldError = "";
        ShieldState();
        try
        {
            var owner = shell.CoreWebView2.Profile;
            var folder = Path.Combine(profile, "Shield");
            using var rules = Program.Resource("rules.gz");
            string version = "manifest-v2.2|"
                + Convert.ToHexString(SHA256.HashData(rules)) + "|"
                + prefs.blockTrackers + "|"
                + prefs.blockAnnoyances + "|"
                + Program.Read("hide.css") + "|"
                + string.Join("|", prefs.allowedSites) + "|"
                + string.Join("|", prefs.customBlockedDomains);
            var signature = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(version)));
            blocker = (await owner.GetBrowserExtensionsAsync()).FirstOrDefault(e => e.Name == ShieldName);
            if (blocker != null && prefs.shieldRevision != signature)
            {
                StartupLog("updating filter");
                await blocker.RemoveAsync();
                blocker = null;
            }
            if (blocker == null && prefs.blockAds)
            {
                var sites = prefs.allowedSites.ToArray();
                var custom = prefs.customBlockedDomains.ToArray();
                bool trackers = prefs.blockTrackers;
                bool annoyances = prefs.blockAnnoyances;
                await Task.Run(() => WriteRules(folder, sites, trackers, annoyances, custom));
                if (exiting) return;
                blocker = await owner.AddBrowserExtensionAsync(folder);
                prefs.shieldRevision = signature;
                if (!exiting && ready) Dirty();
            }
            if (blocker != null && blocker.IsEnabled != prefs.blockAds) await blocker.EnableAsync(prefs.blockAds);
        }
        catch (Exception ex)
        {
            shieldError = "Фильтр не запустился. " + ex.Message;
        }
        finally
        {
            installing = false;
            ShieldState();
            StartupLog(shieldError.Length == 0 ? "filter ready" : "filter failed");
        }
    }

    void TrackTabShield(Tab t, CoreWebView2 page)
    {
        page.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.Script);
        page.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.XmlHttpRequest);
        page.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.Document);
        page.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.Image);
        page.WebResourceRequested += (_, e) =>
        {
            if (!prefs.blockAds) return;
            string pageHost = HostOf(t.Url);
            if (pageHost.Length == 0 || IsSiteAllowed(pageHost)) return;
            if (!Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var reqUri) || reqUri.HostNameType != UriHostNameType.Dns) return;
            string reqHost = reqUri.IdnHost.ToLowerInvariant();
            bool hit = false;
            if (prefs.customBlockedDomains.Any(d => reqHost == d || reqHost.EndsWith("." + d, StringComparison.OrdinalIgnoreCase)))
                hit = true;
            else if (prefs.blockTrackers && MatchesTracker(reqHost))
                hit = true;
            if (hit)
            {
                t.BlockedCount++;
                prefs.totalBlocked++;
                if (selected == t && !titleTimer.Enabled) titleTimer.Start();
            }
        };
    }

    static bool MatchesTracker(string host)
    {
        if (TrackerSet.Contains(host)) return true;
        int dot = host.IndexOf('.');
        while (dot > 0)
        {
            host = host[(dot + 1)..];
            if (TrackerSet.Contains(host)) return true;
            dot = host.IndexOf('.');
        }
        return false;
    }

    async Task InjectCustomSelectorsAsync(Tab t)
    {
        if (exiting || t.View?.CoreWebView2 is not { } page) return;
        string host = HostOf(t.Url);
        if (host.Length == 0 || IsSiteAllowed(host)) return;
        if (!prefs.customSelectors.TryGetValue(host, out var list) || list.Count == 0) return;
        string css = string.Join(",", list) + "{display:none!important;visibility:hidden!important}";
        string cssJson = JsonSerializer.Serialize(css);
        try
        {
            await page.ExecuteScriptAsync($$"""
                (() => {
                  let el = document.getElementById('__luma_custom_hide');
                  if (!el) {
                    el = document.createElement('style');
                    el.id = '__luma_custom_hide';
                    (document.head || document.documentElement).appendChild(el);
                  }
                  el.textContent = {{cssJson}};
                })();
                """);
        }
        catch (Exception) { }
    }

    void StopZapper()
    {
        zapperTimer?.Stop();
        zapperTimer?.Dispose();
        zapperTimer = null;
        if (zapperTab?.View?.CoreWebView2 is { } page)
        {
            _ = page.ExecuteScriptAsync("window.__lumaZapperCleanup && window.__lumaZapperCleanup()");
        }
        zapperTab = null;
        if (zapperActive)
        {
            zapperActive = false;
            ShieldState();
        }
    }

    async Task StartZapperAsync()
    {
        if (zapperActive) { StopZapper(); return; }
        var t = selected;
        var page = t.View?.CoreWebView2;
        if (page == null || !Web(t.Url)) { Notify("Сначала откройте сайт"); return; }
        string host = HostOf(t.Url);
        if (host.Length == 0) { Notify("Недоступно для этого адреса"); return; }

        zapperActive = true;
        zapperTab = t;
        ShieldState();
        Notify("Наведите и нажмите на элемент, чтобы скрыть его · Esc — отмена");

        const string script = """
            (() => {
              if (window.__lumaZapperCleanup) window.__lumaZapperCleanup();
              window.__lumaZappedSelector = '';
              window.__lumaZappedCancel = false;
              const box = document.createElement('div');
              box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #59e3ff;background:rgba(89,227,255,0.18);border-radius:4px;transition:all 60ms ease';
              document.documentElement.appendChild(box);
              const tip = document.createElement('div');
              tip.textContent = 'Luma · Выберите элемент для скрытия (Esc — отмена)';
              tip.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:10px;background:#0b1322ee;color:#fff;border:1px solid #59e3ff88;font:600 13px Segoe UI,sans-serif;pointer-events:none';
              document.documentElement.appendChild(tip);
              let current = null;
              const selectorFor = el => {
                if (!el || el === document.body || el === document.documentElement) return '';
                if (el.id && /^[a-zA-Z][\w-]*$/.test(el.id)) return '#' + el.id;
                const parts = [];
                let cur = el;
                while (cur && cur !== document.body && parts.length < 4) {
                  let seg = cur.tagName.toLowerCase();
                  const cls = [...cur.classList].filter(c => /^[a-zA-Z][\w-]*$/.test(c) && !c.startsWith('__luma')).slice(0, 2);
                  if (cls.length) seg += '.' + cls.join('.');
                  const parent = cur.parentElement;
                  if (parent && parent.querySelectorAll(':scope > ' + seg).length > 1) {
                    const idx = [...parent.children].indexOf(cur) + 1;
                    seg += ':nth-child(' + idx + ')';
                  }
                  parts.unshift(seg);
                  if (cur.id && /^[a-zA-Z][\w-]*$/.test(cur.id)) { parts[0] = '#' + cur.id; break; }
                  cur = parent;
                }
                return parts.join(' > ');
              };
              const onMove = e => {
                const el = document.elementFromPoint(e.clientX, e.clientY);
                if (!el || el === box || el === tip) return;
                current = el;
                const r = el.getBoundingClientRect();
                box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
                box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
              };
              const onClick = e => {
                e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
                if (!current) return;
                const sel = selectorFor(current);
                if (sel) {
                  current.style.setProperty('display', 'none', 'important');
                  window.__lumaZappedSelector = sel;
                } else {
                  window.__lumaZappedCancel = true;
                }
                cleanup();
              };
              const onKey = e => {
                if (e.key === 'Escape') {
                  e.preventDefault(); e.stopPropagation();
                  window.__lumaZappedCancel = true;
                  cleanup();
                }
              };
              const cleanup = () => {
                document.removeEventListener('mousemove', onMove, true);
                document.removeEventListener('click', onClick, true);
                document.removeEventListener('keydown', onKey, true);
                box.remove(); tip.remove();
                delete window.__lumaZapperCleanup;
              };
              window.__lumaZapperCleanup = cleanup;
              document.addEventListener('mousemove', onMove, true);
              document.addEventListener('click', onClick, true);
              document.addEventListener('keydown', onKey, true);
            })();
            """;
        try
        {
            await page.ExecuteScriptAsync(script);
            t.View?.Focus();
        }
        catch (Exception ex)
        {
            StopZapper();
            Notify("Не удалось запустить выбор элемента: " + ex.Message);
            return;
        }

        zapperTimer = new Timer { Interval = 250 };
        zapperTimer.Tick += async (_, _) =>
        {
            if (exiting || !zapperActive || zapperTab == null || zapperTab.View?.CoreWebView2 is not { } p)
            {
                StopZapper();
                return;
            }
            try
            {
                string raw = await p.ExecuteScriptAsync("JSON.stringify({ s: window.__lumaZappedSelector || '', c: !!window.__lumaZappedCancel })");
                string? inner = JsonSerializer.Deserialize<string>(raw);
                if (string.IsNullOrEmpty(inner)) return;
                using var doc = JsonDocument.Parse(inner);
                string sel = doc.RootElement.GetProperty("s").GetString() ?? "";
                bool cancel = doc.RootElement.GetProperty("c").GetBoolean();
                if (cancel)
                {
                    StopZapper();
                    Notify("Выбор элемента отменён");
                    return;
                }
                if (sel.Length > 0)
                {
                    StopZapper();
                    if (!prefs.customSelectors.TryGetValue(host, out var list))
                    {
                        list = [];
                        prefs.customSelectors[host] = list;
                    }
                    if (!list.Contains(sel, StringComparer.Ordinal)) list.Add(sel);
                    Dirty();
                    await InjectCustomSelectorsAsync(t);
                    ShieldState();
                    Notify("Элемент скрыт и сохранён для " + host);
                }
            }
            catch (Exception)
            {
                StopZapper();
            }
        };
        zapperTimer.Start();
    }

    async Task ConfigureShield(JsonElement arg)
    {
        if (installing) return;
        string cmd = "";
        string value = "";
        if (arg.ValueKind == JsonValueKind.String) cmd = arg.GetString() ?? "";
        else if (arg.ValueKind == JsonValueKind.Object)
        {
            if (arg.TryGetProperty("action", out var a)) cmd = a.GetString() ?? "";
            if (arg.TryGetProperty("value", out var v)) value = v.GetString() ?? "";
        }

        bool needApply = true;
        switch (cmd)
        {
            case "global":
                prefs.blockAds = !prefs.blockAds;
                break;
            case "trackers":
                prefs.blockTrackers = !prefs.blockTrackers;
                break;
            case "annoyances":
                prefs.blockAnnoyances = !prefs.blockAnnoyances;
                break;
            case "popups":
                prefs.blockPopups = !prefs.blockPopups;
                needApply = false;
                break;
            case "site":
                string site = HostOf(selected.Url);
                if (site.Length == 0) return;
                var match = prefs.allowedSites.Find(d => site == d || site.EndsWith("." + d, StringComparison.Ordinal));
                if (match != null) prefs.allowedSites.Remove(match);
                else prefs.allowedSites.Add(site);
                break;
            case "removeSite":
                prefs.allowedSites.RemoveAll(d => string.Equals(d, value, StringComparison.OrdinalIgnoreCase));
                break;
            case "addCustomDomain":
                string norm = NormalizeDomain(value);
                if (norm.Length == 0) { Notify("Введите корректный домен, например ads.example.com"); return; }
                if (!prefs.customBlockedDomains.Contains(norm, StringComparer.OrdinalIgnoreCase))
                    prefs.customBlockedDomains.Add(norm);
                break;
            case "removeCustomDomain":
                prefs.customBlockedDomains.RemoveAll(d => string.Equals(d, value, StringComparison.OrdinalIgnoreCase));
                break;
            case "clearCustomSelectors":
                string h = value.Length > 0 ? value : HostOf(selected.Url);
                if (h.Length > 0) prefs.customSelectors.Remove(h);
                else prefs.customSelectors.Clear();
                if (selected.View?.CoreWebView2 is { } clearPage)
                    _ = clearPage.ExecuteScriptAsync("document.getElementById('__luma_custom_hide')?.remove()");
                needApply = false;
                break;
            case "startZapper":
                await StartZapperAsync();
                return;
            case "reset":
                prefs.allowedSites.Clear();
                break;
            case "resetStats":
                prefs.totalBlocked = 0;
                foreach (var tb in tabs) tb.BlockedCount = 0;
                needApply = false;
                Sync();
                break;
            case "retry":
                break;
            default:
                return;
        }
        if (needApply) await ApplyShield();
        else ShieldState();
        if (exiting) return;
        Dirty();
        if (shieldError.Length > 0) Notify(shieldError);
        else if (cmd == "popups") Notify(prefs.blockPopups ? "Блокировка всплывающих окон включена" : "Всплывающие окна разрешены");
        else if (cmd == "clearCustomSelectors") Notify("Пользовательские скрытия очищены. Обновите страницу.");
        else if (cmd == "resetStats") Notify("Статистика блокировок сброшена");
        else Notify("Настройки AdBlock Pro применены. Обновите страницу.");
    }
}
