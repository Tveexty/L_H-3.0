using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LumaClient;

internal sealed class Client : Form
{
    const string ClientOrigin = "https://client.luma.invalid/";
    static readonly Regex SafeId = new(@"^[a-z0-9_-]{1,32}$", RegexOptions.Compiled);
    static readonly Regex SafeHash = new(@"^[0-9a-f]{64}$", RegexOptions.Compiled);
    static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true,
        WriteIndented = true
    };

    sealed record InstalledEntry(string Version, string File, string Path, string Hash);

    readonly WebView2 view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(9,13,24) };
    readonly object config;
    readonly string app;
    readonly Action<JsonElement>? receive;

    string? activeId;
    string? activeVersion;
    string? activeFile;
    string? activeFinalPath;
    string? activePartPath;
    string? activeExpectedHash;
    string? activeWriteError;
    FileStream? activeStream;
    IncrementalHash? activeHasher;

    string StoreRoot => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Luma", "store");
    string AppsDir => Path.Combine(StoreRoot, "Apps");
    string InstalledFile => Path.Combine(StoreRoot, "installed.json");

    public Client(string kind, object? page = null, Action<JsonElement>? callback = null)
    {
        app = kind;
        receive = callback;
        var data = page as JsonElement?;
        config = new { kind, platform = "windows", url = data?.GetProperty("url").GetString(),
            bookmarks = data?.GetProperty("bookmarks") };
        Text = kind == "store" ? "Luma Store" : "Luma Account";
        Size = new Size(1080, 800);
        MinimumSize = new Size(430, 460);
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(view);
        Shown += Start;
        FormClosed += (_, _) => AbortSave();
    }

    static string CurrentStoreVersion()
    {
        var ver = Assembly.GetExecutingAssembly().GetName().Version;
        if (ver == null || (ver.Major == 0 && ver.Minor == 0 && ver.Build == 0)) return "1.2.0";
        return $"{ver.Major}.{ver.Minor}.{Math.Max(0, ver.Build)}";
    }

    static int CompareVersions(string a, string b)
    {
        var pa = a.Split('.', StringSplitOptions.RemoveEmptyEntries);
        var pb = b.Split('.', StringSplitOptions.RemoveEmptyEntries);
        var len = Math.Max(pa.Length, pb.Length);
        for (int i = 0; i < len; i++)
        {
            int va = i < pa.Length && int.TryParse(pa[i], out var x) ? x : 0;
            int vb = i < pb.Length && int.TryParse(pb[i], out var y) ? y : 0;
            if (va != vb) return va.CompareTo(vb);
        }
        return 0;
    }

    bool IsInsideAppsDir(string candidate)
    {
        try
        {
            var baseDir = Path.GetFullPath(AppsDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;
            var full = Path.GetFullPath(candidate);
            return full.StartsWith(baseDir, StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return false;
        }
    }

    Dictionary<string, InstalledEntry> LoadManifest()
    {
        try
        {
            if (!File.Exists(InstalledFile)) return new(StringComparer.Ordinal);
            var raw = File.ReadAllText(InstalledFile);
            return JsonSerializer.Deserialize<Dictionary<string, InstalledEntry>>(raw, JsonOpts)
                ?? new(StringComparer.Ordinal);
        }
        catch
        {
            return new(StringComparer.Ordinal);
        }
    }

    void SaveManifest(Dictionary<string, InstalledEntry> manifest)
    {
        Directory.CreateDirectory(StoreRoot);
        var tmp = InstalledFile + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(manifest, JsonOpts));
        File.Move(tmp, InstalledFile, true);
    }

    (Dictionary<string, string> installed, List<string> launchable) ScanInstalled()
    {
        var manifest = LoadManifest();
        var dirty = false;
        var valid = new Dictionary<string, InstalledEntry>(StringComparer.Ordinal);
        foreach (var (id, entry) in manifest)
        {
            if (!SafeId.IsMatch(id)
                || entry == null
                || string.IsNullOrWhiteSpace(entry.Path)
                || !entry.Path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                || !IsInsideAppsDir(entry.Path)
                || !File.Exists(entry.Path))
            {
                dirty = true;
                continue;
            }
            valid[id] = entry;
        }
        if (dirty)
        {
            try { SaveManifest(valid); } catch { }
        }

        var installed = new Dictionary<string, string>(StringComparer.Ordinal);
        var launchable = new List<string>();
        foreach (var (id, entry) in valid)
        {
            installed[id] = entry.Version;
            if (id != "store") launchable.Add(id);
        }

        var runningStoreVer = CurrentStoreVersion();
        if (!installed.TryGetValue("store", out var storedStoreVer) || CompareVersions(runningStoreVer, storedStoreVer) >= 0)
        {
            installed["store"] = runningStoreVer;
        }
        else if (valid.ContainsKey("store"))
        {
            launchable.Add("store");
        }

        return (installed, launchable);
    }

    void AbortSave()
    {
        try { activeStream?.Dispose(); } catch { }
        try { activeHasher?.Dispose(); } catch { }
        activeStream = null;
        activeHasher = null;
        if (!string.IsNullOrEmpty(activePartPath))
        {
            try { if (File.Exists(activePartPath)) File.Delete(activePartPath); } catch { }
        }
        activeId = null;
        activeVersion = null;
        activeFile = null;
        activeFinalPath = null;
        activePartPath = null;
        activeExpectedHash = null;
        activeWriteError = null;
    }

    static string? GetString(JsonElement obj, string prop)
        => obj.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.String ? el.GetString() : null;

    async void Reply(CoreWebView2 core, string? reqId, object payload)
    {
        if (string.IsNullOrEmpty(reqId) || IsDisposed) return;
        try
        {
            var script = "window.__storeReply?.("
                + JsonSerializer.Serialize(reqId) + ","
                + JsonSerializer.Serialize(payload) + ")";
            await core.ExecuteScriptAsync(script);
        }
        catch { }
    }

    async void PushInstalled(CoreWebView2 core, Dictionary<string, string> installed, List<string> launchable)
    {
        if (IsDisposed) return;
        try
        {
            var script = "window.installedChanged?.("
                + JsonSerializer.Serialize(installed) + ","
                + JsonSerializer.Serialize(launchable) + ")";
            await core.ExecuteScriptAsync(script);
        }
        catch { }
    }

    void HandleStoreMessage(CoreWebView2 core, JsonElement msg)
    {
        var op = GetString(msg, "op");
        var reqId = GetString(msg, "reqId");
        switch (op)
        {
            case "saveBegin":
            {
                var id = GetString(msg, "id") ?? "";
                var version = GetString(msg, "version") ?? "";
                var file = GetString(msg, "file") ?? "";
                var hash = (GetString(msg, "hash") ?? "").ToLowerInvariant();
                if (!SafeId.IsMatch(id)
                    || string.IsNullOrWhiteSpace(version)
                    || string.IsNullOrWhiteSpace(file)
                    || Path.GetFileName(file) != file
                    || !file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                    || !SafeHash.IsMatch(hash))
                {
                    Reply(core, reqId, new { ok = false, error = "Неверные параметры пакета" });
                    return;
                }
                AbortSave();
                try
                {
                    var dir = Path.Combine(AppsDir, id);
                    Directory.CreateDirectory(dir);
                    var finalPath = Path.Combine(dir, file);
                    if (!IsInsideAppsDir(finalPath))
                    {
                        Reply(core, reqId, new { ok = false, error = "Недопустимый путь сохранения" });
                        return;
                    }
                    var partPath = finalPath + ".part";
                    activeStream = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None, 65536);
                    activeHasher = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                    activeId = id;
                    activeVersion = version;
                    activeFile = file;
                    activeFinalPath = finalPath;
                    activePartPath = partPath;
                    activeExpectedHash = hash;
                    activeWriteError = null;
                    Reply(core, reqId, new { ok = true });
                }
                catch (Exception ex)
                {
                    AbortSave();
                    Reply(core, reqId, new { ok = false, error = ex.Message });
                }
                return;
            }
            case "saveChunk":
            {
                if (activeStream == null || activeHasher == null)
                {
                    Reply(core, reqId, new { ok = false, error = "Запись не инициализирована" });
                    return;
                }
                if (activeWriteError != null)
                {
                    Reply(core, reqId, new { ok = false, error = activeWriteError });
                    return;
                }
                try
                {
                    var b64 = GetString(msg, "data") ?? "";
                    var bytes = Convert.FromBase64String(b64);
                    activeStream.Write(bytes, 0, bytes.Length);
                    activeHasher.AppendData(bytes);
                    Reply(core, reqId, new { ok = true });
                }
                catch (Exception ex)
                {
                    activeWriteError = ex.Message;
                    Reply(core, reqId, new { ok = false, error = ex.Message });
                }
                return;
            }
            case "saveEnd":
            {
                if (activeStream == null || activeHasher == null
                    || activeId == null || activeVersion == null || activeFile == null
                    || activeFinalPath == null || activePartPath == null || activeExpectedHash == null)
                {
                    Reply(core, reqId, new { ok = false, error = "Нет активной записи" });
                    return;
                }
                var id = activeId;
                var version = activeVersion;
                var file = activeFile;
                var finalPath = activeFinalPath;
                var partPath = activePartPath;
                var expectedHash = activeExpectedHash;
                var writeError = activeWriteError;
                string computedHash;
                try
                {
                    activeStream.Flush();
                    activeStream.Dispose();
                    activeStream = null;
                    computedHash = Convert.ToHexString(activeHasher.GetHashAndReset()).ToLowerInvariant();
                    activeHasher.Dispose();
                    activeHasher = null;
                }
                catch (Exception ex)
                {
                    AbortSave();
                    Reply(core, reqId, new { ok = false, error = ex.Message });
                    return;
                }
                activeId = null;
                activeVersion = null;
                activeFile = null;
                activeFinalPath = null;
                activePartPath = null;
                activeExpectedHash = null;
                activeWriteError = null;

                if (writeError != null)
                {
                    try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
                    Reply(core, reqId, new { ok = false, error = writeError });
                    return;
                }
                if (!string.Equals(computedHash, expectedHash, StringComparison.Ordinal))
                {
                    try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
                    Reply(core, reqId, new { ok = false, error = "Повреждённый файл (SHA-256)" });
                    return;
                }
                try
                {
                    File.Move(partPath, finalPath, true);
                }
                catch (IOException)
                {
                    try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
                    Reply(core, reqId, new { ok = false, error = "Закройте запущенное приложение и повторите сохранение" });
                    return;
                }
                catch (Exception ex)
                {
                    try { if (File.Exists(partPath)) File.Delete(partPath); } catch { }
                    Reply(core, reqId, new { ok = false, error = ex.Message });
                    return;
                }

                try
                {
                    var manifest = LoadManifest();
                    manifest[id] = new InstalledEntry(version, file, finalPath, computedHash);
                    SaveManifest(manifest);
                }
                catch (Exception ex)
                {
                    Reply(core, reqId, new { ok = false, error = ex.Message });
                    return;
                }
                var (installed, launchable) = ScanInstalled();
                PushInstalled(core, installed, launchable);
                Reply(core, reqId, new { ok = true, installed, launchable });
                return;
            }
            case "saveAbort":
                AbortSave();
                Reply(core, reqId, new { ok = true });
                return;
            case "rescan":
            {
                var (installed, launchable) = ScanInstalled();
                PushInstalled(core, installed, launchable);
                Reply(core, reqId, new { ok = true, installed, launchable });
                return;
            }
            case "launch":
            {
                var id = GetString(msg, "id") ?? "";
                if (!SafeId.IsMatch(id))
                {
                    Reply(core, reqId, new { ok = false, error = "Неверный идентификатор приложения" });
                    return;
                }
                var manifest = LoadManifest();
                if (!manifest.TryGetValue(id, out var entry)
                    || entry == null
                    || string.IsNullOrWhiteSpace(entry.Path)
                    || !entry.Path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                    || !IsInsideAppsDir(entry.Path)
                    || !File.Exists(entry.Path))
                {
                    if (manifest.Remove(id))
                    {
                        try { SaveManifest(manifest); } catch { }
                    }
                    var (installed, launchable) = ScanInstalled();
                    PushInstalled(core, installed, launchable);
                    Reply(core, reqId, new { ok = false, error = "Файл приложения не найден. Скачайте его заново." });
                    return;
                }
                try
                {
                    Process.Start(new ProcessStartInfo(entry.Path)
                    {
                        UseShellExecute = true,
                        WorkingDirectory = Path.GetDirectoryName(entry.Path)!
                    });
                    Reply(core, reqId, new { ok = true });
                }
                catch (Exception ex)
                {
                    Reply(core, reqId, new { ok = false, error = ex.Message });
                }
                return;
            }
        }
    }

    async void Start(object? sender, EventArgs args)
    {
        try
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Luma", app, "Client");
            var engine = await CoreWebView2Environment.CreateAsync(null, folder);
            await view.EnsureCoreWebView2Async(engine);
            var core = view.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.AddWebResourceRequestedFilter(ClientOrigin + "*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, e) => {
                var path = new Uri(e.Request.Uri).AbsolutePath.TrimStart('/');
                if (path.Length == 0) path = "index.html";
                var mime = path switch {
                    "index.html" => "text/html", "store-hero.jpg" => "image/jpeg", "app.js" or "ui.js" => "text/javascript", "style.css" => "text/css", _ => ""
                };
                var body = mime == "" ? null : Assembly.GetExecutingAssembly().GetManifestResourceStream("client."+path);
                e.Response = engine.CreateWebResourceResponse(body, body == null ? 404 : 200, body == null ? "Missing" : "OK",
                    "Content-Type: " + mime + "; charset=utf-8\r\nCache-Control: no-store");
            };
            core.NewWindowRequested += (_,e) => e.Handled = true;
            core.NavigationStarting += (_,e) => e.Cancel = e.Uri != ClientOrigin && !e.Uri.StartsWith(ClientOrigin+"#");
            core.WebMessageReceived += (_,e) => {
                if (e.Source != ClientOrigin && !e.Source.StartsWith(ClientOrigin + "#")) return;
                var msg = JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson);
                if (app == "store" && msg.ValueKind == JsonValueKind.Object && msg.TryGetProperty("op", out JsonElement _))
                    HandleStoreMessage(core, msg);
                else
                    receive?.Invoke(msg);
            };
            core.DOMContentLoaded += async (_,_) => {
                if (core.Source != ClientOrigin && !core.Source.StartsWith(ClientOrigin + "#")) return;
                object bootConfig = config;
                if (app == "store")
                {
                    var (installed, launchable) = ScanInstalled();
                    bootConfig = new { kind = app, platform = "windows", nativeStore = true, installed, launchable };
                }
                await core.ExecuteScriptAsync("window.boot("+JsonSerializer.Serialize(bootConfig)+")");
            };
            core.Navigate(ClientOrigin);
        }
        catch (Exception ex)
        {
            MessageBox.Show("Проверьте установку WebView2. " + ex.Message, Text);
            Close();
        }
    }
}
