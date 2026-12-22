using Microsoft.Data.Sqlite;
using System.Text;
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
    bool hasPreferences,
    bool hasSessions,
    bool hasAutofill,
    bool hasLogins,
    string accountEmail
);

sealed record ChromeImportRequest(
    string profilePath,
    bool bookmarks,
    bool history,
    bool tiles,
    bool pinBar,
    bool searchEngine,
    bool openTabs,
    bool autofill,
    bool accounts
);

sealed record ChromeBookmarkEntry(string title, string url, bool fromBar);

sealed record ChromeTileEntry(string title, string url);

sealed record ImportedTabEntry(string title, string url);

sealed record AccountSiteEntry(string name, string url, string username);

sealed record ChromeImportResult(
    bool ok,
    string error,
    string profileName,
    int bookmarksAdded,
    int historyAdded,
    int tilesAdded,
    int pinsAdded,
    int tabsOpened,
    int autofillAdded,
    int accountsAdded,
    string detectedEngine,
    List<ChromeBookmarkEntry> importedBookmarks,
    List<ChromeTileEntry> importedTiles,
    List<ChromeTileEntry> importedPins,
    List<Visit> importedHistory,
    List<ImportedTabEntry> importedTabs,
    List<AutofillEntry> importedAutofill,
    List<AccountSiteEntry> importedAccounts
);

static class ChromeImporter
{
    const long ChromeEpochOffsetMicros = 11644473600000000L;
    const long MaxSafeWebKitMicros = 20000000000000000L;
    const long MaxSnssBytes = 16 * 1024 * 1024;
    const int MaxImportedTabs = 35;

    static (string label, string userDataPath)[] CandidateRoots()
    {
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return
        [
            ("Google Chrome", Path.Combine(local, "Google", "Chrome", "User Data")),
            ("Яндекс Браузер", Path.Combine(local, "Yandex", "YandexBrowser", "User Data")),
            ("Chrome Beta", Path.Combine(local, "Google", "Chrome Beta", "User Data")),
            ("Chromium", Path.Combine(local, "Chromium", "User Data")),
        ];
    }

    static bool HasSessionFiles(string profileDir)
    {
        string sessionsDir = Path.Combine(profileDir, "Sessions");
        if (Directory.Exists(sessionsDir))
        {
            try
            {
                foreach (var f in Directory.EnumerateFiles(sessionsDir))
                {
                    string name = Path.GetFileName(f);
                    if (name.StartsWith("Session_", StringComparison.OrdinalIgnoreCase) ||
                        name.StartsWith("Tabs_", StringComparison.OrdinalIgnoreCase))
                        return true;
                }
            }
            catch (Exception) { }
        }
        return new[] { "Current Tabs", "Last Tabs", "Current Session", "Last Session" }
            .Any(name => File.Exists(Path.Combine(profileDir, name)));
    }

    static string ReadAccountEmailFromPrefs(string prefsPath)
    {
        if (!File.Exists(prefsPath)) return "";
        try
        {
            using var fs = new FileStream(prefsPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var doc = JsonDocument.Parse(fs);
            if (doc.RootElement.TryGetProperty("account_info", out var arr) && arr.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in arr.EnumerateArray())
                {
                    if (item.ValueKind == JsonValueKind.Object &&
                        item.TryGetProperty("email", out var em) &&
                        em.ValueKind == JsonValueKind.String)
                    {
                        string val = (em.GetString() ?? "").Trim();
                        if (val.Length > 0) return val;
                    }
                }
            }
        }
        catch (Exception) { }
        return "";
    }

    public static List<ChromeProfileInfo> DiscoverProfiles()
    {
        var result = new List<ChromeProfileInfo>();
        foreach (var (browserName, root) in CandidateRoots())
        {
            if (!Directory.Exists(root)) continue;
            var (displayNames, accountEmails) = ReadLocalStateInfo(root);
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
                string prefsPath = Path.Combine(dir, "Preferences");
                bool hasPreferences = File.Exists(prefsPath);
                bool hasSessions = HasSessionFiles(dir);
                bool hasAutofill = File.Exists(Path.Combine(dir, "Web Data"));
                bool hasLogins = File.Exists(Path.Combine(dir, "Login Data")) ||
                                 File.Exists(Path.Combine(dir, "Ya Passman Data"));

                if (!hasBookmarks && !hasHistory && !hasTopSites && !hasPreferences && !hasSessions && !hasAutofill && !hasLogins)
                    continue;

                string label = displayNames.TryGetValue(folder, out var pretty) && !string.IsNullOrWhiteSpace(pretty)
                    ? pretty
                    : (folder.Equals("Default", StringComparison.OrdinalIgnoreCase) ? "Основной профиль" : folder);

                string email = accountEmails.TryGetValue(folder, out var mail) ? mail : "";
                if (email.Length == 0 && hasPreferences)
                    email = ReadAccountEmailFromPrefs(prefsPath);

                result.Add(new ChromeProfileInfo(
                    id: $"{browserName}:{folder}",
                    name: label,
                    path: dir,
                    browserName: browserName,
                    hasBookmarks: hasBookmarks,
                    hasHistory: hasHistory,
                    hasTopSites: hasTopSites,
                    hasPreferences: hasPreferences,
                    hasSessions: hasSessions,
                    hasAutofill: hasAutofill,
                    hasLogins: hasLogins,
                    accountEmail: email
                ));
            }
        }
        return result;
    }

    static (Dictionary<string, string> names, Dictionary<string, string> emails) ReadLocalStateInfo(string userDataRoot)
    {
        var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var emails = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        string localState = Path.Combine(userDataRoot, "Local State");
        if (!File.Exists(localState)) return (names, emails);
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
                    if (prop.Value.TryGetProperty("user_name", out var un) && un.ValueKind == JsonValueKind.String)
                    {
                        string mail = (un.GetString() ?? "").Trim();
                        if (mail.Contains('@')) emails[prop.Name] = mail;
                    }
                }
            }
        }
        catch (Exception) { }
        return (names, emails);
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

    static byte[] ReadFileSharedLimited(string path, long maxBytes)
    {
        using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        long len = Math.Min(fs.Length, maxBytes);
        if (len <= 0) return [];
        byte[] buf = new byte[len];
        int offset = 0;
        while (offset < buf.Length)
        {
            int read = fs.Read(buf, offset, buf.Length - offset);
            if (read <= 0) break;
            offset += read;
        }
        return offset == buf.Length ? buf : buf[..offset];
    }

    static int Align4(int n) => (n + 3) & ~3;

    static void ParseSnssBuffer(byte[] buf, Dictionary<int, (int index, string url, string title)> navByTab, List<int> tabOrder)
    {
        if (buf.Length < 8) return;
        // Magic "SNSS" + int32 version (1 or 3)
        if (buf[0] != 0x53 || buf[1] != 0x4E || buf[2] != 0x53 || buf[3] != 0x53) return;
        int version = BitConverter.ToInt32(buf, 4);
        if (version != 1 && version != 3) return;

        int pos = 8;
        while (pos + 2 <= buf.Length)
        {
            ushort recLen = BitConverter.ToUInt16(buf, pos);
            pos += 2;
            if (recLen < 1 || pos + recLen > buf.Length) break;
            byte cmdId = buf[pos];
            int payloadStart = pos + 1;
            int payloadLen = recLen - 1;
            pos += recLen;

            // Command ID 6 (Session_* UpdateTabNavigation) and 1 (Tabs_* UpdateTabNavigation)
            if (cmdId != 6 && cmdId != 1) continue;
            if (payloadLen < 16) continue;

            uint pickleSize = BitConverter.ToUInt32(buf, payloadStart);
            int pStart = payloadStart + 4;
            int pEnd = Math.Min(payloadStart + payloadLen, pStart + (int)Math.Min(pickleSize, (uint)payloadLen));
            if (pStart + 12 > pEnd) continue;

            int tabId = BitConverter.ToInt32(buf, pStart);
            int navIndex = BitConverter.ToInt32(buf, pStart + 4);
            int urlLen = BitConverter.ToInt32(buf, pStart + 8);
            int cursor = pStart + 12;

            if (urlLen <= 0 || urlLen > 8192 || cursor + urlLen > pEnd) continue;
            string url = Encoding.UTF8.GetString(buf, cursor, urlLen).Trim();
            cursor += Align4(urlLen);
            if (!IsValidWebUrl(url)) continue;

            string title = "";
            if (cursor + 4 <= pEnd)
            {
                int titleChars = BitConverter.ToInt32(buf, cursor);
                cursor += 4;
                if (titleChars > 0 && titleChars <= 1024 && cursor + (titleChars * 2) <= pEnd)
                {
                    title = Encoding.Unicode.GetString(buf, cursor, titleChars * 2).Trim();
                }
            }
            if (title.Length == 0) title = ShortHost(url);
            if (title.Length > 140) title = title[..140];

            if (!navByTab.TryGetValue(tabId, out var prev))
            {
                navByTab[tabId] = (navIndex, url, title);
                tabOrder.Add(tabId);
            }
            else if (navIndex >= prev.index)
            {
                navByTab[tabId] = (navIndex, url, title);
            }
        }
    }

    static List<ImportedTabEntry> ReadSessionTabs(string profileDir)
    {
        var candidateFiles = new List<string>();
        string sessionsDir = Path.Combine(profileDir, "Sessions");
        if (Directory.Exists(sessionsDir))
        {
            try
            {
                var files = Directory.EnumerateFiles(sessionsDir)
                    .Select(f => new FileInfo(f))
                    .ToList();

                candidateFiles.AddRange(files
                    .Where(f => f.Name.StartsWith("Session_", StringComparison.OrdinalIgnoreCase))
                    .OrderByDescending(f => f.LastWriteTimeUtc)
                    .Take(2)
                    .Select(f => f.FullName));

                candidateFiles.AddRange(files
                    .Where(f => f.Name.StartsWith("Tabs_", StringComparison.OrdinalIgnoreCase))
                    .OrderByDescending(f => f.LastWriteTimeUtc)
                    .Take(2)
                    .Select(f => f.FullName));
            }
            catch (Exception) { }
        }

        foreach (string legacy in new[] { "Current Tabs", "Last Tabs", "Current Session", "Last Session" })
        {
            string full = Path.Combine(profileDir, legacy);
            if (File.Exists(full)) candidateFiles.Add(full);
        }

        var result = new List<ImportedTabEntry>();
        var seenUrls = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (string file in candidateFiles)
        {
            if (result.Count >= MaxImportedTabs) break;
            try
            {
                byte[] buf = ReadFileSharedLimited(file, MaxSnssBytes);
                var navByTab = new Dictionary<int, (int index, string url, string title)>();
                var tabOrder = new List<int>();
                ParseSnssBuffer(buf, navByTab, tabOrder);

                foreach (int tabId in tabOrder)
                {
                    if (result.Count >= MaxImportedTabs) break;
                    var (_, url, title) = navByTab[tabId];
                    if (seenUrls.Add(url))
                        result.Add(new ImportedTabEntry(title, url));
                }
            }
            catch (Exception) { }
        }

        return result;
    }

    static List<AutofillEntry> ReadAutofillDb(string profileDir, string tempDir)
    {
        var items = new List<AutofillEntry>();
        string webDataPath = Path.Combine(profileDir, "Web Data");
        if (!File.Exists(webDataPath)) return items;

        string copyPath = Path.Combine(tempDir, "WebData");
        CopyWithWal(webDataPath, copyPath);

        using var conn = new SqliteConnection($"Data Source={copyPath};Mode=ReadOnly;Pooling=False");
        try
        {
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT name, value FROM autofill WHERE value IS NOT NULL AND value != '' ORDER BY count DESC LIMIT 120";
            using var reader = cmd.ExecuteReader();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            while (reader.Read())
            {
                string field = reader.IsDBNull(0) ? "" : reader.GetString(0).Trim();
                string value = reader.IsDBNull(1) ? "" : reader.GetString(1).Trim();
                if (field.Length == 0 || value.Length == 0) continue;
                string key = field + "\0" + value;
                if (!seen.Add(key)) continue;
                items.Add(new AutofillEntry(field.Length > 80 ? field[..80] : field, value.Length > 200 ? value[..200] : value));
            }
        }
        finally
        {
            SqliteConnection.ClearPool(conn);
        }
        return items;
    }

    // Reads ONLY unencrypted site URL and username metadata (never decrypts browser password_value or os_crypt keys).
    static List<AccountSiteEntry> ReadAccountMetadataDb(string profileDir, string tempDir)
    {
        var sites = new List<AccountSiteEntry>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (string dbName in new[] { "Login Data", "Ya Passman Data" })
        {
            string src = Path.Combine(profileDir, dbName);
            if (!File.Exists(src)) continue;
            string copyPath = Path.Combine(tempDir, dbName.Replace(' ', '_'));
            try
            {
                CopyWithWal(src, copyPath);
                using var conn = new SqliteConnection($"Data Source={copyPath};Mode=ReadOnly;Pooling=False");
                try
                {
                    conn.Open();
                    using var cmd = conn.CreateCommand();
                    cmd.CommandText = "SELECT origin_url, username_value FROM logins WHERE (blacklisted_by_user = 0 OR blacklisted_by_user IS NULL) AND origin_url LIKE 'http%' LIMIT 500";
                    using var reader = cmd.ExecuteReader();
                    while (reader.Read())
                    {
                        string url = reader.IsDBNull(0) ? "" : reader.GetString(0).Trim();
                        string username = reader.IsDBNull(1) ? "" : reader.GetString(1).Trim();
                        if (!IsValidWebUrl(url)) continue;
                        string h = ShortHost(url);
                        string dedup = h + "\0" + username;
                        if (!seen.Add(dedup)) continue;
                        sites.Add(new AccountSiteEntry(h, url, username));
                    }
                }
                finally
                {
                    SqliteConnection.ClearPool(conn);
                }
            }
            catch (Exception)
            {
                // Skip gracefully if database is locked or uses an encrypted SQLite header.
            }
        }

        return sites;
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
            return new ChromeImportResult(false, "Профиль Chrome / Яндекс Браузера не найден.", "", 0, 0, 0, 0, 0, 0, 0, "", [], [], [], [], [], [], []);
        }

        var profileMatch = DiscoverProfiles().FirstOrDefault(p =>
            string.Equals(Path.GetFullPath(p.path), Path.GetFullPath(profileDir), StringComparison.OrdinalIgnoreCase));
        string profileName = profileMatch != null
            ? $"{profileMatch.browserName} · {profileMatch.name}"
            : Path.GetFileName(profileDir);

        string tempDir = Path.Combine(Path.GetTempPath(), "luma-browser-import-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);

        var bookmarks = new List<ChromeBookmarkEntry>();
        var pins = new List<ChromeTileEntry>();
        var history = new List<Visit>();
        var tiles = new List<ChromeTileEntry>();
        var tabs = new List<ImportedTabEntry>();
        var autofill = new List<AutofillEntry>();
        var accounts = new List<AccountSiteEntry>();
        string detectedEngine = "";

        try
        {
            if (req.openTabs)
            {
                try { tabs = ReadSessionTabs(profileDir); }
                catch (Exception) { }
            }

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

            if (req.autofill)
            {
                try { autofill = ReadAutofillDb(profileDir, tempDir); }
                catch (Exception) { }
            }

            if (req.accounts)
            {
                try { accounts = ReadAccountMetadataDb(profileDir, tempDir); }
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
                tabsOpened: tabs.Count,
                autofillAdded: autofill.Count,
                accountsAdded: accounts.Count,
                detectedEngine: detectedEngine,
                importedBookmarks: bookmarks,
                importedTiles: tiles,
                importedPins: pins,
                importedHistory: history,
                importedTabs: tabs,
                importedAutofill: autofill,
                importedAccounts: accounts
            );
        }
        catch (Exception ex)
        {
            return new ChromeImportResult(false, ex.Message, profileName, 0, 0, 0, 0, 0, 0, 0, "", [], [], [], [], [], [], []);
        }
        finally
        {
            try { if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true); }
            catch (Exception) { }
        }
    }
}
