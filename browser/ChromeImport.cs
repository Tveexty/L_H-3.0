using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace LumaBrowser;

sealed record ChromeProfileInfo(
    string id,
    string name,
    string path,
    string browserName,
    bool hasBookmarks,
    bool hasHistory,
    bool hasTopSites,
    bool hasPreferences
);

sealed record ChromeImportRequest(
    string profilePath,
    bool bookmarks,
    bool history,
    bool tiles,
    bool pinBar,
    bool searchEngine
);

sealed record ChromeBookmarkEntry(string title, string url, bool fromBar);

sealed record ChromeTileEntry(string title, string url);

sealed record ChromeImportResult(
    bool ok,
    string error,
    string profileName,
    int bookmarksAdded,
    int historyAdded,
    int tilesAdded,
    int pinsAdded,
    string detectedEngine,
    List<ChromeBookmarkEntry> importedBookmarks,
    List<ChromeTileEntry> importedTiles,
    List<ChromeTileEntry> importedPins,
    List<Visit> importedHistory
);

static class ChromeImporter
{
    const long ChromeEpochOffsetMicros = 11644473600000000L;
    const long MaxSafeWebKitMicros = 20000000000000000L;

    static (string label, string userDataPath)[] CandidateRoots()
    {
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return
        [
            ("Google Chrome", Path.Combine(local, "Google", "Chrome", "User Data")),
            ("Chrome Beta", Path.Combine(local, "Google", "Chrome Beta", "User Data")),
            ("Chromium", Path.Combine(local, "Chromium", "User Data")),
        ];
    }

    public static List<ChromeProfileInfo> DiscoverProfiles()
    {
        var result = new List<ChromeProfileInfo>();
        foreach (var (browserName, root) in CandidateRoots())
        {
            if (!Directory.Exists(root)) continue;
            var displayNames = ReadLocalStateNames(root);
            IEnumerable<string> dirs;
            try { dirs = Directory.EnumerateDirectories(root); }
            catch (Exception) { continue; }

            foreach (string dir in dirs.OrderBy(d => Path.GetFileName(d), StringComparer.OrdinalIgnoreCase))
            {
                string folder = Path.GetFileName(dir);
                if (!folder.Equals("Default", StringComparison.OrdinalIgnoreCase) &&
                    !folder.StartsWith("Profile ", StringComparison.OrdinalIgnoreCase))
                    continue;

                bool hasBookmarks = File.Exists(Path.Combine(dir, "Bookmarks"));
                bool hasHistory = File.Exists(Path.Combine(dir, "History"));
                bool hasTopSites = File.Exists(Path.Combine(dir, "Top Sites"));
                bool hasPreferences = File.Exists(Path.Combine(dir, "Preferences"));
                if (!hasBookmarks && !hasHistory && !hasTopSites && !hasPreferences) continue;

                string label = displayNames.TryGetValue(folder, out var pretty) && !string.IsNullOrWhiteSpace(pretty)
                    ? pretty
                    : (folder.Equals("Default", StringComparison.OrdinalIgnoreCase) ? "Основной профиль" : folder);

                result.Add(new ChromeProfileInfo(
                    id: $"{browserName}:{folder}",
                    name: label,
                    path: dir,
                    browserName: browserName,
                    hasBookmarks: hasBookmarks,
                    hasHistory: hasHistory,
                    hasTopSites: hasTopSites,
                    hasPreferences: hasPreferences
                ));
            }
        }
        return result;
    }

    static Dictionary<string, string> ReadLocalStateNames(string userDataRoot)
    {
        var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        string localState = Path.Combine(userDataRoot, "Local State");
        if (!File.Exists(localState)) return names;
        try
        {
            using var fs = new FileStream(localState, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var doc = JsonDocument.Parse(fs);
            if (doc.RootElement.TryGetProperty("profile", out var profileObj) &&
                profileObj.TryGetProperty("info_cache", out var cache) &&
                cache.ValueKind == JsonValueKind.Object)
            {
                foreach (var prop in cache.EnumerateObject())
                {
                    if (prop.Value.ValueKind != JsonValueKind.Object) continue;
                    string? picked = null;
                    foreach (string key in new[] { "name", "gaia_name", "user_name" })
                    {
                        if (prop.Value.TryGetProperty(key, out var val) && val.ValueKind == JsonValueKind.String)
                        {
                            string s = val.GetString() ?? "";
                            if (!string.IsNullOrWhiteSpace(s)) { picked = s.Trim(); break; }
                        }
                    }
                    if (picked != null) names[prop.Name] = picked;
                }
            }
        }
        catch (Exception) { }
        return names;
    }

    static bool IsValidWebUrl(string? url) =>
        !string.IsNullOrWhiteSpace(url) &&
        Uri.TryCreate(url, UriKind.Absolute, out var u) &&
        (u.Scheme is "http" or "https") &&
        u.Host.Length > 0;

    static string ShortHost(string url)
    {
        try
        {
            string h = new Uri(url).Host;
            return h.StartsWith("www.", StringComparison.OrdinalIgnoreCase) ? h[4..] : h;
        }
        catch { return url; }
    }

    static void CopyWithWal(string srcFile, string dstFile)
    {
        static void CopyShared(string from, string to)
        {
            using var input = new FileStream(from, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var output = new FileStream(to, FileMode.Create, FileAccess.Write, FileShare.None);
            input.CopyTo(output);
        }
        CopyShared(srcFile, dstFile);
        foreach (string suffix in new[] { "-wal", "-shm" })
        {
            string side = srcFile + suffix;
            if (File.Exists(side))
            {
                try { CopyShared(side, dstFile + suffix); }
                catch (Exception) { }
            }
        }
    }

    static DateTime ConvertChromeTime(long rawMicros)
    {
        if (rawMicros <= ChromeEpochOffsetMicros || rawMicros >= MaxSafeWebKitMicros)
            return DateTime.Now;
        try
        {
            long unixMs = (rawMicros - ChromeEpochOffsetMicros) / 1000L;
            return DateTimeOffset.FromUnixTimeMilliseconds(unixMs).LocalDateTime;
        }
        catch
        {
            return DateTime.Now;
        }
    }

    static void ExtractBookmarks(string nodePath, List<ChromeBookmarkEntry> outList, HashSet<string> seen)
    {
        using var fs = new FileStream(nodePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var doc = JsonDocument.Parse(fs);
        if (!doc.RootElement.TryGetProperty("roots", out var roots) || roots.ValueKind != JsonValueKind.Object)
            return;

        void Walk(JsonElement node, bool fromBar)
        {
            if (node.ValueKind != JsonValueKind.Object) return;
            string type = node.TryGetProperty("type", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() ?? "" : "";
            if (type == "url")
            {
                string url = node.TryGetProperty("url", out var u) && u.ValueKind == JsonValueKind.String ? (u.GetString() ?? "").Trim() : "";
                string name = node.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String ? (n.GetString() ?? "").Trim() : "";
                if (IsValidWebUrl(url) && seen.Add(url))
                {
                    if (string.IsNullOrWhiteSpace(name)) name = ShortHost(url);
                    outList.Add(new ChromeBookmarkEntry(name.Length > 120 ? name[..120] : name, url, fromBar));
                }
            }
            if (node.TryGetProperty("children", out var children) && children.ValueKind == JsonValueKind.Array)
            {
                foreach (var child in children.EnumerateArray()) Walk(child, fromBar);
            }
        }

        if (roots.TryGetProperty("bookmark_bar", out var bar)) Walk(bar, true);
        if (roots.TryGetProperty("other", out var other)) Walk(other, false);
        if (roots.TryGetProperty("synced", out var synced)) Walk(synced, false);
    }

    static string DetectSearchEngine(string prefsPath)
    {
        if (!File.Exists(prefsPath)) return "";
        try
        {
            using var fs = new FileStream(prefsPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var doc = JsonDocument.Parse(fs);
            if (doc.RootElement.TryGetProperty("default_search_provider_data", out var dsp) &&
                dsp.TryGetProperty("template_url_data", out var tpl) &&
                tpl.ValueKind == JsonValueKind.Object)
            {
                string shortName = tpl.TryGetProperty("short_name", out var sn) && sn.ValueKind == JsonValueKind.String ? (sn.GetString() ?? "").ToLowerInvariant() : "";
                string tplUrl = tpl.TryGetProperty("url", out var u) && u.ValueKind == JsonValueKind.String ? (u.GetString() ?? "").ToLowerInvariant() : "";
                string probe = shortName + " " + tplUrl;
                if (probe.Contains("yandex") || probe.Contains("яндекс") || probe.Contains("ya.ru")) return "Яндекс";
                if (probe.Contains("duckduckgo")) return "DuckDuckGo";
                if (probe.Contains("google")) return "Google";
            }
        }
        catch (Exception) { }
        return "";
    }

    static List<Visit> ReadHistoryDb(string historyPath, string tempDir)
    {
        var items = new List<Visit>();
        if (!File.Exists(historyPath)) return items;
        string copyPath = Path.Combine(tempDir, "History");
        CopyWithWal(historyPath, copyPath);

        using var conn = new SqliteConnection($"Data Source={copyPath};Mode=ReadOnly;Pooling=False");
        try
        {
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT url, title, last_visit_time FROM urls WHERE hidden = 0 AND (url LIKE 'http://%' OR url LIKE 'https://%') ORDER BY last_visit_time DESC LIMIT 400";
            using var reader = cmd.ExecuteReader();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            while (reader.Read())
            {
                string url = reader.IsDBNull(0) ? "" : reader.GetString(0).Trim();
                string title = reader.IsDBNull(1) ? "" : reader.GetString(1).Trim();
                long rawTime = reader.IsDBNull(2) ? 0L : reader.GetInt64(2);
                if (!IsValidWebUrl(url) || !seen.Add(url)) continue;
                if (string.IsNullOrWhiteSpace(title)) title = ShortHost(url);
                if (title.Length > 200) title = title[..200];
                items.Add(new Visit(url, title, ConvertChromeTime(rawTime)));
            }
        }
        finally
        {
            SqliteConnection.ClearPool(conn);
        }
        return items;
    }

    static List<ChromeTileEntry> ReadTopSites(string profilePath, string tempDir)
    {
        var tiles = new List<ChromeTileEntry>();
        var seenHosts = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        string topSitesPath = Path.Combine(profilePath, "Top Sites");
        if (File.Exists(topSitesPath))
        {
            try
            {
                string copyPath = Path.Combine(tempDir, "TopSites");
                CopyWithWal(topSitesPath, copyPath);
                using var conn = new SqliteConnection($"Data Source={copyPath};Mode=ReadOnly;Pooling=False");
                try
                {
                    conn.Open();
                    using var cmd = conn.CreateCommand();
                    cmd.CommandText = "SELECT url, title FROM top_sites WHERE url LIKE 'http%' ORDER BY url_rank ASC LIMIT 24";
                    using var reader = cmd.ExecuteReader();
                    while (reader.Read() && tiles.Count < 11)
                    {
                        string url = reader.IsDBNull(0) ? "" : reader.GetString(0).Trim();
                        string title = reader.IsDBNull(1) ? "" : reader.GetString(1).Trim();
                        if (!IsValidWebUrl(url)) continue;
                        string h = ShortHost(url);
                        if (!seenHosts.Add(h)) continue;
                        if (string.IsNullOrWhiteSpace(title)) title = h;
                        tiles.Add(new ChromeTileEntry(title.Length > 32 ? title[..32] : title, url));
                    }
                }
                finally
                {
                    SqliteConnection.ClearPool(conn);
                }
            }
            catch (Exception) { }
        }

        if (tiles.Count == 0)
        {
            string historyPath = Path.Combine(profilePath, "History");
            if (File.Exists(historyPath))
            {
                try
                {
                    string copyPath = Path.Combine(tempDir, "HistoryTop");
                    CopyWithWal(historyPath, copyPath);
                    using var conn = new SqliteConnection($"Data Source={copyPath};Mode=ReadOnly;Pooling=False");
                    try
                    {
                        conn.Open();
                        using var cmd = conn.CreateCommand();
                        cmd.CommandText = "SELECT url, title FROM urls WHERE hidden = 0 AND (url LIKE 'http://%' OR url LIKE 'https://%') ORDER BY visit_count DESC LIMIT 40";
                        using var reader = cmd.ExecuteReader();
                        while (reader.Read() && tiles.Count < 11)
                        {
                            string url = reader.IsDBNull(0) ? "" : reader.GetString(0).Trim();
                            string title = reader.IsDBNull(1) ? "" : reader.GetString(1).Trim();
                            if (!IsValidWebUrl(url)) continue;
                            string h = ShortHost(url);
                            if (!seenHosts.Add(h)) continue;
                            if (string.IsNullOrWhiteSpace(title)) title = h;
                            tiles.Add(new ChromeTileEntry(title.Length > 32 ? title[..32] : title, url));
                        }
                    }
                    finally
                    {
                        SqliteConnection.ClearPool(conn);
                    }
                }
                catch (Exception) { }
            }
        }

        return tiles;
    }

    public static ChromeImportResult ExecuteImport(ChromeImportRequest req, List<Visit> existingHistory)
    {
        string profileDir = (req.profilePath ?? "").Trim();
        if (profileDir.Length == 0 || !Directory.Exists(profileDir))
        {
            return new ChromeImportResult(false, "Профиль Google Chrome не найден.", "", 0, 0, 0, 0, "", [], [], [], []);
        }

        var profileMatch = DiscoverProfiles().FirstOrDefault(p =>
            string.Equals(Path.GetFullPath(p.path), Path.GetFullPath(profileDir), StringComparison.OrdinalIgnoreCase));
        string profileName = profileMatch?.name ?? Path.GetFileName(profileDir);

        string tempDir = Path.Combine(Path.GetTempPath(), "luma-chrome-import-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);

        var bookmarks = new List<ChromeBookmarkEntry>();
        var pins = new List<ChromeTileEntry>();
        var history = new List<Visit>();
        var tiles = new List<ChromeTileEntry>();
        string detectedEngine = "";

        try
        {
            if (req.bookmarks || req.pinBar)
            {
                string bmPath = Path.Combine(profileDir, "Bookmarks");
                if (File.Exists(bmPath))
                {
                    var all = new List<ChromeBookmarkEntry>();
                    var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    try { ExtractBookmarks(bmPath, all, seen); } catch (Exception) { }
                    if (req.bookmarks) bookmarks = all;
                    if (req.pinBar)
                    {
                        pins = all.Where(b => b.fromBar)
                            .Take(40)
                            .Select(b => new ChromeTileEntry(b.title.Length > 60 ? b.title[..60] : b.title, b.url))
                            .ToList();
                    }
                }
            }

            if (req.history)
            {
                try { history = ReadHistoryDb(Path.Combine(profileDir, "History"), tempDir); }
                catch (Exception) { }
            }

            if (req.tiles)
            {
                try { tiles = ReadTopSites(profileDir, tempDir); }
                catch (Exception) { }
            }

            if (req.searchEngine)
            {
                detectedEngine = DetectSearchEngine(Path.Combine(profileDir, "Preferences"));
            }

            var existingUrls = new HashSet<string>(existingHistory.Select(h => h.url), StringComparer.OrdinalIgnoreCase);
            int historyNew = history.Count(h => existingUrls.Add(h.url));

            return new ChromeImportResult(
                ok: true,
                error: "",
                profileName: profileName,
                bookmarksAdded: bookmarks.Count,
                historyAdded: historyNew,
                tilesAdded: tiles.Count,
                pinsAdded: pins.Count,
                detectedEngine: detectedEngine,
                importedBookmarks: bookmarks,
                importedTiles: tiles,
                importedPins: pins,
                importedHistory: history
            );
        }
        catch (Exception ex)
        {
            return new ChromeImportResult(false, ex.Message, profileName, 0, 0, 0, 0, "", [], [], [], []);
        }
        finally
        {
            try { if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true); }
            catch (Exception) { }
        }
    }
}
