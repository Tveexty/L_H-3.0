using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace LumaBrowser;

sealed record VaultEntry(
    string id,
    string name,
    string url,
    string username,
    string password,
    string note,
    string source
);

sealed record AutofillEntry(string field, string value);

sealed record CsvImportSummary(
    bool ok,
    string error,
    int added,
    int updated,
    int total
);

static class PasswordVault
{
    const string VaultFileName = "vault.bin";
    const int CryptProtectUiForbidden = 0x1;
    const long MaxCsvBytes = 16 * 1024 * 1024;
    const int MaxVaultEntries = 5000;
    static readonly byte[] VaultEntropy = Encoding.UTF8.GetBytes("LumaBrowser.Vault.v2.1.2");

    [StructLayout(LayoutKind.Sequential)]
    struct DataBlob
    {
        public int cbData;
        public IntPtr pbData;
    }

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CryptProtectData(
        ref DataBlob pDataIn,
        string? szDataDescr,
        ref DataBlob pOptionalEntropy,
        IntPtr pvReserved,
        IntPtr pPromptStruct,
        int dwFlags,
        out DataBlob pDataOut
    );

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CryptUnprotectData(
        ref DataBlob pDataIn,
        IntPtr ppszDataDescr,
        ref DataBlob pOptionalEntropy,
        IntPtr pvReserved,
        IntPtr pPromptStruct,
        int dwFlags,
        out DataBlob pDataOut
    );

    [DllImport("kernel32.dll")]
    static extern IntPtr LocalFree(IntPtr hMem);

    static byte[] Protect(byte[] plain)
    {
        if (plain.Length == 0) return [];
        var inHandle = GCHandle.Alloc(plain, GCHandleType.Pinned);
        var entHandle = GCHandle.Alloc(VaultEntropy, GCHandleType.Pinned);
        try
        {
            var inBlob = new DataBlob { cbData = plain.Length, pbData = inHandle.AddrOfPinnedObject() };
            var entBlob = new DataBlob { cbData = VaultEntropy.Length, pbData = entHandle.AddrOfPinnedObject() };
            if (!CryptProtectData(ref inBlob, "Luma Browser Vault", ref entBlob, IntPtr.Zero, IntPtr.Zero, CryptProtectUiForbidden, out var outBlob))
                throw new InvalidOperationException($"DPAPI CryptProtectData error: {Marshal.GetLastWin32Error()}");
            try
            {
                var result = new byte[outBlob.cbData];
                Marshal.Copy(outBlob.pbData, result, 0, outBlob.cbData);
                return result;
            }
            finally
            {
                if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
            }
        }
        finally
        {
            inHandle.Free();
            entHandle.Free();
        }
    }

    static byte[] Unprotect(byte[] cipher)
    {
        if (cipher.Length == 0) return [];
        var inHandle = GCHandle.Alloc(cipher, GCHandleType.Pinned);
        var entHandle = GCHandle.Alloc(VaultEntropy, GCHandleType.Pinned);
        try
        {
            var inBlob = new DataBlob { cbData = cipher.Length, pbData = inHandle.AddrOfPinnedObject() };
            var entBlob = new DataBlob { cbData = VaultEntropy.Length, pbData = entHandle.AddrOfPinnedObject() };
            if (!CryptUnprotectData(ref inBlob, IntPtr.Zero, ref entBlob, IntPtr.Zero, IntPtr.Zero, CryptProtectUiForbidden, out var outBlob))
                throw new InvalidOperationException($"DPAPI CryptUnprotectData error: {Marshal.GetLastWin32Error()}");
            try
            {
                var result = new byte[outBlob.cbData];
                Marshal.Copy(outBlob.pbData, result, 0, outBlob.cbData);
                return result;
            }
            finally
            {
                if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
            }
        }
        finally
        {
            inHandle.Free();
            entHandle.Free();
        }
    }

    public static List<VaultEntry> Load(string profileDir)
    {
        string path = Path.Combine(profileDir, VaultFileName);
        if (!File.Exists(path)) return [];
        try
        {
            byte[] encrypted = File.ReadAllBytes(path);
            if (encrypted.Length == 0) return [];
            byte[] plain = Unprotect(encrypted);
            var list = JsonSerializer.Deserialize<List<VaultEntry>>(plain);
            return list ?? [];
        }
        catch (Exception)
        {
            return [];
        }
    }

    public static void Save(string profileDir, List<VaultEntry> entries)
    {
        Directory.CreateDirectory(profileDir);
        string path = Path.Combine(profileDir, VaultFileName);
        string tmp = path + ".tmp";
        byte[] json = JsonSerializer.SerializeToUtf8Bytes(entries);
        byte[] cipher = Protect(json);
        File.WriteAllBytes(tmp, cipher);
        File.Move(tmp, path, true);
    }

    static string NormalizeHost(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return "";
        string trimmed = url.Trim();
        if (!trimmed.Contains("://", StringComparison.Ordinal))
            trimmed = "https://" + trimmed;
        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var u) && u.Host.Length > 0)
            return u.Host.ToLowerInvariant().TrimStart('.').Replace("www.", "");
        return url.Trim().ToLowerInvariant();
    }

    static string NormalizeUrl(string url)
    {
        string trimmed = (url ?? "").Trim();
        if (trimmed.Length == 0) return "";
        if (!trimmed.Contains("://", StringComparison.Ordinal))
            trimmed = "https://" + trimmed;
        return Uri.TryCreate(trimmed, UriKind.Absolute, out var u) && (u.Scheme is "http" or "https") && u.Host.Length > 0
            ? u.AbsoluteUri
            : trimmed;
    }

    public static VaultEntry Upsert(
        List<VaultEntry> list,
        string? id,
        string name,
        string url,
        string username,
        string password,
        string note,
        string source
    )
    {
        string cleanUrl = NormalizeUrl(url);
        string host = NormalizeHost(cleanUrl);
        string cleanName = string.IsNullOrWhiteSpace(name) ? (host.Length > 0 ? host : "Сайт") : name.Trim();
        string cleanUser = (username ?? "").Trim();
        string cleanPass = password ?? "";
        string cleanNote = (note ?? "").Trim();
        string cleanSource = string.IsNullOrWhiteSpace(source) ? "Luma" : source.Trim();

        int idx = -1;
        if (!string.IsNullOrWhiteSpace(id))
            idx = list.FindIndex(v => v.id == id);

        if (idx < 0 && host.Length > 0)
            idx = list.FindIndex(v =>
                string.Equals(NormalizeHost(v.url), host, StringComparison.OrdinalIgnoreCase) &&
                string.Equals(v.username, cleanUser, StringComparison.OrdinalIgnoreCase));

        if (idx >= 0)
        {
            var prev = list[idx];
            var updated = new VaultEntry(
                id: prev.id,
                name: string.IsNullOrWhiteSpace(cleanName) ? prev.name : cleanName,
                url: cleanUrl.Length > 0 ? cleanUrl : prev.url,
                username: cleanUser.Length > 0 ? cleanUser : prev.username,
                password: cleanPass.Length > 0 ? cleanPass : prev.password,
                note: cleanNote.Length > 0 ? cleanNote : prev.note,
                source: cleanSource
            );
            list[idx] = updated;
            return updated;
        }

        var created = new VaultEntry(
            id: "v_" + Guid.NewGuid().ToString("N")[..12],
            name: cleanName.Length > 120 ? cleanName[..120] : cleanName,
            url: cleanUrl,
            username: cleanUser.Length > 200 ? cleanUser[..200] : cleanUser,
            password: cleanPass,
            note: cleanNote.Length > 500 ? cleanNote[..500] : cleanNote,
            source: cleanSource
        );
        if (list.Count < MaxVaultEntries) list.Insert(0, created);
        return created;
    }

    public static bool Delete(List<VaultEntry> list, string id)
    {
        int removed = list.RemoveAll(v => v.id == id);
        return removed > 0;
    }

    public static (int added, int updated) MergeAccountSites(List<VaultEntry> list, List<AccountSiteEntry> sites, string source)
    {
        int added = 0, updated = 0;
        foreach (var site in sites)
        {
            if (list.Count >= MaxVaultEntries) break;
            string host = NormalizeHost(site.url);
            if (host.Length == 0) continue;
            int idx = list.FindIndex(v =>
                string.Equals(NormalizeHost(v.url), host, StringComparison.OrdinalIgnoreCase) &&
                string.Equals(v.username, site.username ?? "", StringComparison.OrdinalIgnoreCase));
            if (idx >= 0)
            {
                if (string.IsNullOrWhiteSpace(list[idx].url) && !string.IsNullOrWhiteSpace(site.url))
                {
                    list[idx] = list[idx] with { url = NormalizeUrl(site.url) };
                    updated++;
                }
                continue;
            }
            list.Add(new VaultEntry(
                id: "v_" + Guid.NewGuid().ToString("N")[..12],
                name: string.IsNullOrWhiteSpace(site.name) ? host : site.name.Trim(),
                url: NormalizeUrl(site.url),
                username: (site.username ?? "").Trim(),
                password: "",
                note: "Импортировано без пароля (добавьте через CSV)",
                source: source
            ));
            added++;
        }
        return (added, updated);
    }

    // RFC-4180 CSV parser handling UTF-8 BOM, quoted values, commas, newlines, and escaped double quotes.
    static List<List<string>> ParseCsv(string content)
    {
        var rows = new List<List<string>>();
        var row = new List<string>();
        var field = new StringBuilder();
        bool inQuotes = false;

        int start = content.Length > 0 && content[0] == '\uFEFF' ? 1 : 0;
        for (int i = start; i < content.Length; i++)
        {
            char ch = content[i];
            if (inQuotes)
            {
                if (ch == '"')
                {
                    if (i + 1 < content.Length && content[i + 1] == '"')
                    {
                        field.Append('"');
                        i++;
                    }
                    else inQuotes = false;
                }
                else field.Append(ch);
                continue;
            }

            if (ch == '"' && field.Length == 0)
            {
                inQuotes = true;
            }
            else if (ch == ',')
            {
                row.Add(field.ToString());
                field.Clear();
            }
            else if (ch == '\r')
            {
                row.Add(field.ToString());
                field.Clear();
                if (row.Any(c => c.Length > 0)) rows.Add(row);
                row = [];
                if (i + 1 < content.Length && content[i + 1] == '\n') i++;
            }
            else if (ch == '\n')
            {
                row.Add(field.ToString());
                field.Clear();
                if (row.Any(c => c.Length > 0)) rows.Add(row);
                row = [];
            }
            else field.Append(ch);
        }

        if (field.Length > 0 || row.Count > 0)
        {
            row.Add(field.ToString());
            if (row.Any(c => c.Length > 0)) rows.Add(row);
        }
        return rows;
    }

    static string CsvEscape(string? value)
    {
        string s = value ?? "";
        if (s.Contains(',') || s.Contains('"') || s.Contains('\n') || s.Contains('\r'))
            return "\"" + s.Replace("\"", "\"\"") + "\"";
        return s;
    }

    public static CsvImportSummary ImportFromCsv(string csvPath, List<VaultEntry> list)
    {
        if (string.IsNullOrWhiteSpace(csvPath) || !File.Exists(csvPath))
            return new CsvImportSummary(false, "Файл CSV не найден.", 0, 0, list.Count);

        var fi = new FileInfo(csvPath);
        if (fi.Length > MaxCsvBytes)
            return new CsvImportSummary(false, "Файл CSV превышает 16 МБ.", 0, 0, list.Count);

        string text;
        try { text = File.ReadAllText(csvPath, Encoding.UTF8); }
        catch (Exception ex) { return new CsvImportSummary(false, ex.Message, 0, 0, list.Count); }

        var rows = ParseCsv(text);
        if (rows.Count < 2)
            return new CsvImportSummary(false, "В CSV-файле нет записей паролей.", 0, 0, list.Count);

        var header = rows[0].Select(h => h.Trim().ToLowerInvariant()).ToList();
        int FindCol(params string[] names)
        {
            foreach (var n in names)
            {
                int i = header.IndexOf(n);
                if (i >= 0) return i;
            }
            return -1;
        }

        int iName = FindCol("name", "title", "название", "сайт");
        int iUrl = FindCol("url", "origin_url", "hostname", "website", "адрес");
        int iUser = FindCol("username", "login", "user", "логин");
        int iPass = FindCol("password", "pass", "пароль");
        int iNote = FindCol("note", "notes", "comment", "comments", "заметка");

        if (iUrl < 0 || iPass < 0)
            return new CsvImportSummary(false, "Не распознаны колонки CSV. Ожидаются поля url, username, password (экспорт Chrome / Яндекс / Edge / Firefox).", 0, 0, list.Count);

        string Cell(List<string> r, int idx) => idx >= 0 && idx < r.Count ? r[idx] : "";

        int added = 0, updated = 0;
        for (int r = 1; r < rows.Count && list.Count < MaxVaultEntries; r++)
        {
            var cur = rows[r];
            string rawUrl = Cell(cur, iUrl).Trim();
            string rawUser = Cell(cur, iUser).Trim();
            string rawPass = Cell(cur, iPass);
            if (rawUrl.Length == 0 && rawPass.Length == 0) continue;

            string host = NormalizeHost(rawUrl);
            string rawName = Cell(cur, iName).Trim();
            string rawNote = Cell(cur, iNote).Trim();
            if (rawName.Length == 0) rawName = host.Length > 0 ? host : "Импорт CSV";

            int existingIdx = host.Length > 0
                ? list.FindIndex(v =>
                    string.Equals(NormalizeHost(v.url), host, StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(v.username, rawUser, StringComparison.OrdinalIgnoreCase))
                : -1;

            if (existingIdx >= 0)
            {
                var prev = list[existingIdx];
                if (rawPass.Length > 0 && prev.password != rawPass)
                {
                    list[existingIdx] = prev with
                    {
                        password = rawPass,
                        note = rawNote.Length > 0 ? rawNote : (prev.note.Contains("без пароля", StringComparison.OrdinalIgnoreCase) ? "" : prev.note),
                        source = "CSV"
                    };
                    updated++;
                }
            }
            else
            {
                list.Add(new VaultEntry(
                    id: "v_" + Guid.NewGuid().ToString("N")[..12],
                    name: rawName.Length > 120 ? rawName[..120] : rawName,
                    url: NormalizeUrl(rawUrl),
                    username: rawUser.Length > 200 ? rawUser[..200] : rawUser,
                    password: rawPass,
                    note: rawNote.Length > 500 ? rawNote[..500] : rawNote,
                    source: "CSV"
                ));
                added++;
            }
        }

        return new CsvImportSummary(true, "", added, updated, list.Count);
    }

    public static void ExportToCsv(string csvPath, List<VaultEntry> list)
    {
        var sb = new StringBuilder();
        sb.AppendLine("name,url,username,password,note");
        foreach (var e in list)
        {
            sb.Append(CsvEscape(e.name)).Append(',')
              .Append(CsvEscape(e.url)).Append(',')
              .Append(CsvEscape(e.username)).Append(',')
              .Append(CsvEscape(e.password)).Append(',')
              .Append(CsvEscape(e.note)).AppendLine();
        }
        File.WriteAllText(csvPath, sb.ToString(), new UTF8Encoding(true));
    }
}
