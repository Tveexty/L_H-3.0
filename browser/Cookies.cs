using Microsoft.Web.WebView2.Core;
using System.Text.Json;

namespace LumaBrowser;

sealed partial class Browser
{
    static bool CookieMatchesHost(string cookieDomain, string host)
    {
        if (host.Length == 0) return false;
        string d = cookieDomain.TrimStart('.').ToLowerInvariant();
        host = host.ToLowerInvariant();
        return host == d || host.EndsWith("." + d, StringComparison.Ordinal);
    }

    async Task PublishCookiesAsync()
    {
        if (exiting || shell.CoreWebView2 == null) return;
        try
        {
            var cm = shell.CoreWebView2.CookieManager;
            var all = await cm.GetCookiesAsync("");
            string curHost = HostOf(selected?.Url ?? "");

            // Never expose raw cookie values to the shell UI — metadata only.
            var site = all
                .Where(c => curHost.Length > 0 && CookieMatchesHost(c.Domain, curHost))
                .OrderBy(c => c.Name, StringComparer.OrdinalIgnoreCase)
                .Select(c => new
                {
                    name = c.Name,
                    domain = c.Domain,
                    path = c.Path,
                    httpOnly = c.IsHttpOnly,
                    secure = c.IsSecure,
                    session = c.IsSession,
                    expires = c.IsSession ? "" : c.Expires.ToLocalTime().ToString("dd.MM.yyyy HH:mm")
                })
                .ToList();

            var domains = all
                .GroupBy(c => c.Domain.TrimStart('.').ToLowerInvariant())
                .Select(g => new { domain = g.Key, count = g.Count() })
                .OrderByDescending(g => g.count)
                .ThenBy(g => g.domain, StringComparer.OrdinalIgnoreCase)
                .Take(200)
                .ToList();

            Send(new { cookies = new { host = curHost, total = all.Count, site, domains } });
        }
        catch (Exception ex)
        {
            Notify("Не удалось прочитать cookie: " + ex.Message);
        }
    }

    async Task DeleteSingleCookieAsync(JsonElement arg)
    {
        try
        {
            string name = arg.TryGetProperty("name", out var n) ? n.GetString() ?? "" : "";
            string domain = arg.TryGetProperty("domain", out var d) ? d.GetString() ?? "" : "";
            string path = arg.TryGetProperty("path", out var p) ? p.GetString() ?? "/" : "/";
            var cm = shell.CoreWebView2.CookieManager;
            var all = await cm.GetCookiesAsync("");
            int removed = 0;
            foreach (var c in all)
            {
                if (c.Name == name && string.Equals(c.Domain, domain, StringComparison.OrdinalIgnoreCase) && c.Path == path)
                {
                    cm.DeleteCookie(c);
                    removed++;
                }
            }
            if (removed > 0) Notify("Cookie удалена: " + name);
            await PublishCookiesAsync();
        }
        catch (Exception ex) { Notify("Ошибка удаления cookie: " + ex.Message); }
    }

    async Task DeleteDomainCookiesAsync(string domain)
    {
        try
        {
            string norm = domain.Trim().TrimStart('.').ToLowerInvariant();
            if (norm.Length == 0) norm = HostOf(selected?.Url ?? "");
            if (norm.Length == 0) return;

            var cm = shell.CoreWebView2.CookieManager;
            var all = await cm.GetCookiesAsync("");
            int count = 0;
            foreach (var c in all)
            {
                if (CookieMatchesHost(c.Domain, norm))
                {
                    cm.DeleteCookie(c);
                    count++;
                }
            }
            string curHost = HostOf(selected?.Url ?? "");
            if (curHost.Length > 0 && (curHost == norm || curHost.EndsWith("." + norm, StringComparison.Ordinal))
                && selected?.View?.CoreWebView2 is { } page)
            {
                try { await page.ExecuteScriptAsync("try{localStorage.clear();sessionStorage.clear();}catch(e){}"); }
                catch (Exception) { }
            }
            Notify($"Удалено cookie ({norm}): {count}");
            await PublishCookiesAsync();
        }
        catch (Exception ex) { Notify("Ошибка очистки cookie сайта: " + ex.Message); }
    }

    async Task DeleteAllCookiesAsync()
    {
        try
        {
            shell.CoreWebView2.CookieManager.DeleteAllCookies();
            Notify("Все cookie браузера удалены");
            await PublishCookiesAsync();
        }
        catch (Exception ex) { Notify("Ошибка удаления cookie: " + ex.Message); }
    }
}
