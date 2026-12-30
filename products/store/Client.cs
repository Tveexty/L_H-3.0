using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LumaClient;

internal static class LumaSso
{
    [StructLayout(LayoutKind.Sequential)]
    struct DataBlob
    {
        public int cbData;
        public IntPtr pbData;
    }

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CryptProtectData(
        ref DataBlob dataIn, string? szDataDescr, ref DataBlob optionalEntropy,
        IntPtr pvReserved, IntPtr pPromptStruct, int dwFlags, out DataBlob dataOut);

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CryptUnprotectData(
        ref DataBlob dataIn, IntPtr ppszDataDescr, ref DataBlob optionalEntropy,
        IntPtr pvReserved, IntPtr pPromptStruct, int dwFlags, out DataBlob dataOut);

    [DllImport("kernel32.dll")]
    static extern IntPtr LocalFree(IntPtr hMem);

    const int CryptProtectUiForbidden = 0x1;
    static readonly byte[] Entropy = Encoding.UTF8.GetBytes("Luma-OS-SSO-v1");

    public static string FilePath => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Luma", "sso_session.dat");

    public static DateTime LastWriteUtc()
    {
        try { return File.Exists(FilePath) ? File.GetLastWriteTimeUtc(FilePath) : DateTime.MinValue; }
        catch { return DateTime.MinValue; }
    }

    static byte[] Protect(byte[] plain)
    {
        var inPin = GCHandle.Alloc(plain, GCHandleType.Pinned);
        var entPin = GCHandle.Alloc(Entropy, GCHandleType.Pinned);
        try
        {
            var inBlob = new DataBlob { cbData = plain.Length, pbData = inPin.AddrOfPinnedObject() };
            var entBlob = new DataBlob { cbData = Entropy.Length, pbData = entPin.AddrOfPinnedObject() };
            if (!CryptProtectData(ref inBlob, "Luma ID SSO", ref entBlob, IntPtr.Zero, IntPtr.Zero, CryptProtectUiForbidden, out var outBlob))
                throw new InvalidOperationException("DPAPI protect failed");
            try
            {
                var result = new byte[outBlob.cbData];
                Marshal.Copy(outBlob.pbData, result, 0, outBlob.cbData);
                return result;
            }
            finally { LocalFree(outBlob.pbData); }
        }
        finally
        {
            inPin.Free();
            entPin.Free();
        }
    }

    static byte[] Unprotect(byte[] cipher)
    {
        var inPin = GCHandle.Alloc(cipher, GCHandleType.Pinned);
        var entPin = GCHandle.Alloc(Entropy, GCHandleType.Pinned);
        try
        {
            var inBlob = new DataBlob { cbData = cipher.Length, pbData = inPin.AddrOfPinnedObject() };
            var entBlob = new DataBlob { cbData = Entropy.Length, pbData = entPin.AddrOfPinnedObject() };
            if (!CryptUnprotectData(ref inBlob, IntPtr.Zero, ref entBlob, IntPtr.Zero, IntPtr.Zero, CryptProtectUiForbidden, out var outBlob))
                throw new InvalidOperationException("DPAPI unprotect failed");
            try
            {
                var result = new byte[outBlob.cbData];
                Marshal.Copy(outBlob.pbData, result, 0, outBlob.cbData);
                return result;
            }
            finally { LocalFree(outBlob.pbData); }
        }
        finally
        {
            inPin.Free();
            entPin.Free();
        }
    }

    public static JsonElement? ReadRawJson()
    {
        try
        {
            if (!File.Exists(FilePath)) return null;
            var plain = Unprotect(File.ReadAllBytes(FilePath));
            return JsonSerializer.Deserialize<JsonElement>(plain);
        }
        catch { return null; }
    }

    public static void SaveRawJson(string json)
    {
        try
        {
            var dir = Path.GetDirectoryName(FilePath)!;
            Directory.CreateDirectory(dir);
            var cipher = Protect(Encoding.UTF8.GetBytes(json));
            var tmp = FilePath + ".tmp";
            File.WriteAllBytes(tmp, cipher);
            File.Move(tmp, FilePath, true);
        }
        catch { }
    }

    public static object ReadPublicProfile()
    {
        var raw = ReadRawJson();
        if (raw is not JsonElement el || el.ValueKind != JsonValueKind.Object)
            return new { signedIn = false };
        if (el.TryGetProperty("signedOut", out var so) && so.ValueKind == JsonValueKind.True)
            return new { signedIn = false };
        var token = el.TryGetProperty("token", out var tk) && tk.ValueKind == JsonValueKind.String ? tk.GetString() : "";
        if (string.IsNullOrEmpty(token))
            return new { signedIn = false };
        string name = "", email = "", avatar = "❄", avatarImage = "";
        if (el.TryGetProperty("profile", out var pr) && pr.ValueKind == JsonValueKind.Object)
        {
            if (pr.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String) name = n.GetString() ?? "";
            if (pr.TryGetProperty("email", out var em) && em.ValueKind == JsonValueKind.String) email = em.GetString() ?? "";
            if (pr.TryGetProperty("avatar", out var av) && av.ValueKind == JsonValueKind.String) avatar = av.GetString() ?? "❄";
            if (pr.TryGetProperty("avatar_image", out var ai) && ai.ValueKind == JsonValueKind.String) avatarImage = ai.GetString() ?? "";
        }
        long updatedAt = el.TryGetProperty("updatedAt", out var ts) && ts.TryGetInt64(out var v) ? v : 0;
        return new { signedIn = true, name, email, avatar, avatarImage, updatedAt };
    }
}

internal static class StorePaths
{
    public static string LegacyStoreRoot => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Luma", "store");

    public static string LegacyProgramsRoot => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Luma", "Programs");

    public static string Root { get; } = ResolveRoot();
    public static string AppsDir => Path.Combine(Root, "Apps");
    public static string InstalledFile => Path.Combine(Root, "installed.json");

    public static string ProgramPath(string id, string file) => Path.Combine(AppsDir, id, file);
    public static string LegacyProgramPath(string id, string file) => Path.Combine(LegacyProgramsRoot, id, file);

    static bool TryEnsureWritable(string dir)
    {
        try
        {
            Directory.CreateDirectory(Path.Combine(dir, "Apps"));
            var probe = Path.Combine(dir, ".write-probe-" + Environment.ProcessId);
            File.WriteAllBytes(probe, Array.Empty<byte>());
            File.Delete(probe);
            return true;
        }
        catch
        {
            return false;
        }
    }

    static bool IsInsideDir(string candidate, string root)
    {
        try
        {
            var baseDir = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;
            var full = Path.GetFullPath(candidate);
            return full.StartsWith(baseDir, StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return false;
        }
    }

    static string ResolveRoot()
    {
        try
        {
            var baseDir = Path.GetFullPath(AppContext.BaseDirectory)
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            var dirName = Path.GetFileName(baseDir);
            if (string.Equals(dirName, "Luma Store", StringComparison.OrdinalIgnoreCase) && TryEnsureWritable(baseDir))
                return baseDir;
            if (!IsInsideDir(baseDir, LegacyStoreRoot))
            {
                var beside = Path.Combine(baseDir, "Luma Store");
                if (TryEnsureWritable(beside)) return beside;
            }
        }
        catch { }

        try
        {
            var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            if (!string.IsNullOrWhiteSpace(docs))
            {
                var inDocs = Path.Combine(docs, "Luma Store");
                if (TryEnsureWritable(inDocs)) return inDocs;
            }
        }
        catch { }

        var fallback = LegacyStoreRoot;
        try { Directory.CreateDirectory(Path.Combine(fallback, "Apps")); } catch { }
        return fallback;
    }

    public static void EnsureFolders()
    {
        try { Directory.CreateDirectory(AppsDir); } catch { }
    }
}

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

    public event Action? SsoChanged;
    internal Func<JsonElement,Task<object?>>? VaultRequest = null;

    readonly WebView2 view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(9,13,24) };
    readonly object config;
    readonly string app;
    readonly Action<JsonElement>? receive;
    DateTime lastSsoWrite = DateTime.MinValue;
    bool webReady;

    string? activeId;
    string? activeVersion;
    string? activeFile;
    string? activeFinalPath;
    string? activePartPath;
    string? activeExpectedHash;
    string? activeWriteError;
    FileStream? activeStream;
    IncrementalHash? activeHasher;

    string StoreRoot => StorePaths.Root;
    string AppsDir => StorePaths.AppsDir;
    string InstalledFile => StorePaths.InstalledFile;

    public Client(string kind, object? page = null, Action<JsonElement>? callback = null)
    {
        app = kind;
        receive = callback;
        config = page ?? new { };
        if (kind == "store") StorePaths.EnsureFolders();
        Text = kind == "store" ? "Luma Store" : "Luma Account";
        Size = new Size(kind == "store" ? 1340 : 1080, kind == "store" ? 840 : 800);
        MinimumSize = new Size(430, 460);
        StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        Controls.Add(view);
        Shown += Start;
        Activated += OnActivatedSyncSso;
        FormClosed += (_, _) => AbortSave();
    }

    async void OnActivatedSyncSso(object? sender, EventArgs args)
    {
        if (!webReady || IsDisposed || view.CoreWebView2 == null) return;
        var wt = LumaSso.LastWriteUtc();
        if (wt <= lastSsoWrite) return;
        lastSsoWrite = wt;
        var sso = LumaSso.ReadRawJson();
        if (sso == null) return;
        try
        {
            await view.CoreWebView2.ExecuteScriptAsync("window.ssoChanged?.(" + JsonSerializer.Serialize(sso) + ")");
            SsoChanged?.Invoke();
        }
        catch { }
    }

    static string CurrentStoreVersion()
    {
        var ver = Assembly.GetExecutingAssembly().GetName().Version;
        if (ver == null || (ver.Major == 0 && ver.Minor == 0 && ver.Build == 0)) return "1.6.1";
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

    bool IsInsideAllowedDir(string candidate, string root)
    {
        try
        {
            var baseDir = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;
            var full = Path.GetFullPath(candidate);
            return full.StartsWith(baseDir, StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return false;
        }
    }

    bool IsInsideAppsDir(string candidate) => IsInsideAllowedDir(candidate, AppsDir);

    bool IsInsideAnyAppsDir(string candidate)
        => IsInsideAllowedDir(candidate, AppsDir)
           || IsInsideAllowedDir(candidate, Path.Combine(StorePaths.LegacyStoreRoot, "Apps"));

    Dictionary<string, InstalledEntry> LoadManifest()
    {
        try
        {
            var target = File.Exists(InstalledFile)
                ? InstalledFile
                : Path.Combine(StorePaths.LegacyStoreRoot, "installed.json");
            if (!File.Exists(target)) return new(StringComparer.Ordinal);
            var raw = File.ReadAllText(target);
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
                || !IsInsideAnyAppsDir(entry.Path)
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
                    || !IsInsideAnyAppsDir(entry.Path)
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
            case "openFolder":
            {
                try
                {
                    StorePaths.EnsureFolders();
                    Process.Start(new ProcessStartInfo("explorer.exe", StorePaths.AppsDir) { UseShellExecute = true });
                    Reply(core, reqId, new { ok = true, path = StorePaths.AppsDir });
                }
                catch (Exception ex)
                {
                    Reply(core, reqId, new { ok = false, error = ex.Message });
                }
                return;
            }
            case "uninstallLocal":
            {
                var id = GetString(msg, "id") ?? "";
                if (!SafeId.IsMatch(id))
                {
                    Reply(core, reqId, new { ok = false, error = "Неверный идентификатор приложения" });
                    return;
                }
                var manifest = LoadManifest();
                if (manifest.TryGetValue(id, out var entry) && entry != null && !string.IsNullOrWhiteSpace(entry.Path) && IsInsideAnyAppsDir(entry.Path))
                {
                    try
                    {
                        if (File.Exists(entry.Path)) File.Delete(entry.Path);
                        var dir = Path.GetDirectoryName(entry.Path);
                        if (!string.IsNullOrEmpty(dir) && IsInsideAnyAppsDir(dir + Path.DirectorySeparatorChar) && Directory.Exists(dir) && !Directory.EnumerateFileSystemEntries(dir).Any())
                            Directory.Delete(dir);
                    }
                    catch (IOException)
                    {
                        Reply(core, reqId, new { ok = false, error = "Закройте приложение перед удалением" });
                        return;
                    }
                }
                manifest.Remove(id);
                try { SaveManifest(manifest); } catch { }
                var (installed, launchable) = ScanInstalled();
                PushInstalled(core, installed, launchable);
                Reply(core, reqId, new { ok = true, installed, launchable });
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
            core.PermissionRequested += (_, e) => {
                if (e.PermissionKind == CoreWebView2PermissionKind.Camera && e.Uri.StartsWith(ClientOrigin, StringComparison.Ordinal))
                    e.State = CoreWebView2PermissionState.Allow;
            };
            core.AddWebResourceRequestedFilter(ClientOrigin + "*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, e) => {
                var path = new Uri(e.Request.Uri).AbsolutePath.TrimStart('/');
                if (path.Length == 0) path = "index.html";
                var mime = path switch {
                    "desktop.json" or "windows.json" or "store_catalog.json" => "application/json",
                    "index.html" => "text/html",
                    "store-hero.jpg" => "image/jpeg",
                    "cloud.js" or "app.js" or "ui.js" or "qr.js" => "text/javascript",
                    "style.css" => "text/css",
                    _ => ""
                };
                var body = mime == "" ? null : Assembly.GetExecutingAssembly().GetManifestResourceStream("client."+path);
                e.Response = engine.CreateWebResourceResponse(body, body == null ? 404 : 200, body == null ? "Missing" : "OK",
                    "Content-Type: " + mime + "; charset=utf-8\r\nCache-Control: no-store");
            };
            core.NewWindowRequested += (_,e) => e.Handled = true;
            core.NavigationStarting += (_,e) => e.Cancel = e.Uri != ClientOrigin && !e.Uri.StartsWith(ClientOrigin+"#");
#if LUMA_STORE
            var packages = new ShellPackages();
            FormClosed += (_,_) => packages.Dispose();
#endif
            core.WebMessageReceived += async (_,e) => {
                if (!e.Source.StartsWith(ClientOrigin, StringComparison.OrdinalIgnoreCase)) return;
                var msg = JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson);
                if (msg.ValueKind == JsonValueKind.Object)
                {
#if LUMA_STORE
                    if (app == "store" && msg.TryGetProperty("ticket", out var ticket) && ticket.ValueKind == JsonValueKind.Number && ticket.TryGetInt32(out int _))
                    {
                        var result = await packages.Execute(msg);
                        if (!IsDisposed && !view.IsDisposed && core.Source.StartsWith(ClientOrigin, StringComparison.OrdinalIgnoreCase))
                            core.PostWebMessageAsJson(JsonSerializer.Serialize(result));
                        return;
                    }
#endif
                    if (msg.TryGetProperty("op", out JsonElement opEl) && opEl.ValueKind == JsonValueKind.String)
                    {
                        var opName = opEl.GetString();
                        if (opName is "ssoSave" or "ssoClear")
                        {
                            if (msg.TryGetProperty("sso", out JsonElement ssoEl) && ssoEl.ValueKind == JsonValueKind.Object)
                            {
                                LumaSso.SaveRawJson(ssoEl.GetRawText());
                                lastSsoWrite = LumaSso.LastWriteUtc();
                                SsoChanged?.Invoke();
                            }
                            return;
                        }
                        if (app == "store")
                        {
                            HandleStoreMessage(core, msg);
                            return;
                        }
                    }
                }
                if (VaultRequest != null && msg.TryGetProperty("vaultSync",out JsonElement _)) {
                    try {
                        var value=await VaultRequest(msg);
                        if(value!=null && !IsDisposed)await core.ExecuteScriptAsync("window.vaultReady("+JsonSerializer.Serialize(value)+")");
                    }catch(Exception){MessageBox.Show("Не удалось обработать хранилище. Проверьте фразу и размер копии (до 330 КБ).");}
                    return;
                }
                receive?.Invoke(msg);
            };
            core.DOMContentLoaded += async (_,_) => {
                if (!core.Source.StartsWith(ClientOrigin, StringComparison.OrdinalIgnoreCase)) return;
                lastSsoWrite = LumaSso.LastWriteUtc();
                var sso = LumaSso.ReadRawJson();
                object bootConfig;
                if (app == "store")
                {
                    StorePaths.EnsureFolders();
                    var (installed, launchable) = ScanInstalled();
                    bootConfig = new { kind = app, platform = "windows", nativeStore = true, storeFolder = StorePaths.AppsDir, installed, launchable, sso };
                }
                else
                {
                    var data = config as object;
                    var serialized = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(JsonSerializer.Serialize(data))!;
                    bootConfig = new {
                        kind = serialized.TryGetValue("kind", out var k) ? k.GetString() : app,
                        platform = "windows",
                        url = serialized.TryGetValue("url", out var u) && u.ValueKind == JsonValueKind.String ? u.GetString() : null,
                        bookmarks = serialized.TryGetValue("bookmarks", out var b) ? (object)b : Array.Empty<object>(),
                        history = serialized.GetValueOrDefault("history"),
                        tabs = serialized.GetValueOrDefault("tabs"),
                        article = serialized.GetValueOrDefault("article"),
                        sso
                    };
                }
                webReady = true;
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
