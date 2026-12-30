using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LumaClient;

// Connects standalone Luma Store to the active Luma OS shell on ANY fallback port
// (49216..49240 via shell_port.json + probing), attaches X-Luma-Token explicitly,
// and falls back to direct ECDSA P-256 verified .luma package management when Luma OS is closed.
internal sealed partial class ShellPackages : IDisposable
{
    const int PackageLimit = 2 * 1024 * 1024;
    static readonly Regex SafeId = new(@"^[a-z0-9_]{0,64}$", RegexOptions.Compiled);
    static readonly Regex VersionPattern = new(@"^(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})$", RegexOptions.Compiled);
    static readonly Regex MetaTokenPattern = new(@"name=""luma-session-token""\s+content=""([0-9a-fA-F]+)""", RegexOptions.Compiled);

    readonly HttpClient client;
    readonly ECDsa publisherKey;
    readonly Dictionary<string, string> minAddonVersions;
    int lastGoodPort;

    public ShellPackages()
    {
        client = new HttpClient(new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseProxy = false,
            PooledConnectionLifetime = TimeSpan.Zero,
            ConnectTimeout = TimeSpan.FromMilliseconds(900)
        })
        {
            Timeout = TimeSpan.FromSeconds(10),
            MaxResponseContentBufferSize = 2 * 1024 * 1024
        };
        publisherKey = LoadPublisherKey();
        minAddonVersions = LoadAddonManifest();
    }

    public void Dispose()
    {
        client.Dispose();
        publisherKey.Dispose();
    }

    static string? ReadEmbeddedText(string name)
    {
        using var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("client." + name);
        if (s == null) return null;
        using var r = new StreamReader(s, Encoding.UTF8);
        return r.ReadToEnd();
    }

    static ECDsa LoadPublisherKey()
    {
        var trustB64 = (ReadEmbeddedText("trust.txt") ?? "").Trim();
        var spki = Convert.FromBase64String(trustB64);
        var ecdsa = ECDsa.Create();
        ecdsa.ImportSubjectPublicKeyInfo(spki, out _);
        return ecdsa;
    }

    static Dictionary<string, string> LoadAddonManifest()
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            var raw = ReadEmbeddedText("addons.json");
            if (string.IsNullOrWhiteSpace(raw)) return map;
            using var doc = JsonDocument.Parse(raw);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return map;
            foreach (var item in doc.RootElement.EnumerateArray())
            {
                var id = item.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
                var ver = item.TryGetProperty("version", out var vEl) ? vEl.GetString() : null;
                if (!string.IsNullOrEmpty(id) && !string.IsNullOrEmpty(ver))
                    map[id] = ver;
            }
        }
        catch { }
        return map;
    }

    static bool OlderVersion(string a, string b)
    {
        var la = a.Split('.');
        var rb = b.Split('.');
        var n = Math.Max(la.Length, rb.Length);
        for (int i = 0; i < n; i++)
        {
            int l = i < la.Length && int.TryParse(la[i], out var lv) ? lv : 0;
            int r = i < rb.Length && int.TryParse(rb[i], out var rv) ? rv : 0;
            if (l != r) return l < r;
        }
        return false;
    }

    static string PackagesDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "LumaOS", "packages");

    static string AddonPath(string id) => Path.Combine(PackagesDir, id + ".luma");

    bool TryUnpackAddon(string id, byte[] data, out string version, out string error)
    {
        version = "";
        error = "Некорректный пакет Luma";
        if (!minAddonVersions.TryGetValue(id, out var minVer))
        {
            error = "Неизвестное приложение";
            return false;
        }
        if (data.Length <= 64 || data.Length > PackageLimit)
            return false;

        var sig = data.AsSpan(0, 64);
        var payload = data.AsSpan(64);
        if (!publisherKey.VerifyData(payload, sig, HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation))
        {
            error = "Подпись приложения не прошла проверку";
            return false;
        }

        var nl = payload.IndexOf((byte)'\n');
        if (nl <= 0 || nl >= payload.Length - 1)
            return false;
        if (string.IsNullOrWhiteSpace(Encoding.UTF8.GetString(payload[(nl + 1)..])))
            return false;

        try
        {
            using var hdr = JsonDocument.Parse(Encoding.UTF8.GetString(payload[..nl]));
            var root = hdr.RootElement;
            var format = root.TryGetProperty("format", out var fEl) && fEl.TryGetInt32(out var f) ? f : 0;
            var hId = root.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
            var hVer = root.TryGetProperty("version", out var vEl) ? vEl.GetString() : null;
            if (format != 1 || hId != id || string.IsNullOrEmpty(hVer) || !VersionPattern.IsMatch(hVer) || OlderVersion(hVer, minVer))
                return false;
            version = hVer;
            error = "";
            return true;
        }
        catch
        {
            return false;
        }
    }

    object LocalInventory()
    {
        var installed = new Dictionary<string, string>(StringComparer.Ordinal);
        var missing = new List<string>();
        var programs = new List<string>();
        var portable = new Dictionary<string,string>();
        var damaged = new List<string>();
        foreach (var id in minAddonVersions.Keys)
        {
            try {if(ProgramVersion(id,true) is string bundle)portable[id]=bundle;}
            catch(Exception e){System.Diagnostics.Debug.WriteLine(e.Message);}
            try
            {
                if(ProgramVersion(id,false) is string v)
                {
                    installed[id]=v;
                    programs.Add(id);
                    continue;
                }
            }
            catch {damaged.Add(id);}
            var path = AddonPath(id);
            if (!File.Exists(path))
            {
                missing.Add(id);
                continue;
            }
            try
            {
                var info = new FileInfo(path);
                if (info.Length > PackageLimit)
                {
                    damaged.Add(id);
                    missing.Add(id);
                    continue;
                }
                var data = File.ReadAllBytes(path);
                if (TryUnpackAddon(id, data, out var ver, out _))
                    installed[id] = ver;
                else
                {
                    damaged.Add(id);
                    missing.Add(id);
                }
            }
            catch
            {
                damaged.Add(id);
                missing.Add(id);
            }
        }
        return new
        {
            format = 1,
            installed,
            programs, portable,
            uninstalled_ids = missing,
            damaged,
            standaloneFallback = true
        };
    }

    object LocalInstall(string id, byte[] data)
    {
        if (!TryUnpackAddon(id, data, out var version, out var error))
            throw new InvalidOperationException(error);

        var path = AddonPath(id);
        if (File.Exists(path))
        {
            try
            {
                var old = File.ReadAllBytes(path);
                if (TryUnpackAddon(id, old, out var oldVer, out _) && OlderVersion(version, oldVer))
                    throw new InvalidOperationException("Уже установлена более новая версия");
            }
            catch (InvalidOperationException) { throw; }
            catch { }
        }
        Directory.CreateDirectory(PackagesDir);
        var tmp = Path.Combine(PackagesDir, ".install-" + Guid.NewGuid().ToString("N"));
        try
        {
            File.WriteAllBytes(tmp, data);
            File.Move(tmp, path, true);
        }
        finally
        {
            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
        }
        return new { ok = true, version, standaloneFallback = true };
    }

    object LocalUninstall(string id)
    {
        if (!minAddonVersions.ContainsKey(id))
            throw new InvalidOperationException("Неизвестное приложение");
        var path = AddonPath(id);
        if (File.Exists(path))
            File.Delete(path);
        return new { ok = true, standaloneFallback = true };
    }

    static IEnumerable<int> CandidatePorts(int cached)
    {
        var seen = new HashSet<int>();
        if (cached is >= 49216 and <= 49240 && seen.Add(cached))
            yield return cached;

        int filePort = 0;
        try
        {
            var portFile = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Luma", "shell_port.json");
            if (File.Exists(portFile))
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(portFile));
                if (doc.RootElement.TryGetProperty("port", out var pEl) && pEl.TryGetInt32(out var fp)
                    && fp is >= 1024 and <= 65535)
                    filePort = fp;
            }
        }
        catch { }

        if (filePort > 0 && seen.Add(filePort))
            yield return filePort;

        for (int p = 49216; p <= 49240; p += 2)
        {
            if (seen.Add(p)) yield return p;
        }
    }

    async Task<(int port, string rawJson)?> ProbeLiveShell(string path)
    {
        foreach (var port in CandidatePorts(lastGoodPort))
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, $"http://127.0.0.1:{port}/{path}");
                req.Headers.ConnectionClose = true;
                using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(950));
                using var resp = await client.SendAsync(req, cts.Token);
                if (!resp.IsSuccessStatusCode) continue;
                var body = await resp.Content.ReadAsStringAsync(cts.Token);
                if (path.Contains("store/apps") && !body.Contains("\"format\"")) continue;
                lastGoodPort = port;
                return (port, body);
            }
            catch { }
        }
        return null;
    }

    async Task<string> FetchSessionToken(int port)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, $"http://127.0.0.1:{port}/");
        req.Headers.ConnectionClose = true;
        using var resp = await client.SendAsync(req);
        resp.EnsureSuccessStatusCode();
        if (resp.Headers.TryGetValues("Set-Cookie", out var cookies))
        {
            foreach (var c in cookies)
            {
                var idx = c.IndexOf("luma_session_token=", StringComparison.OrdinalIgnoreCase);
                if (idx >= 0)
                {
                    var rest = c[(idx + "luma_session_token=".Length)..];
                    var semi = rest.IndexOf(';');
                    var tok = (semi >= 0 ? rest[..semi] : rest).Trim();
                    if (tok.Length > 0) return tok;
                }
            }
        }
        var html = await resp.Content.ReadAsStringAsync();
        var m = MetaTokenPattern.Match(html);
        if (m.Success) return m.Groups[1].Value;
        return "";
    }

    public async Task<object> Execute(JsonElement message)
    {
        int ticket = message.GetProperty("ticket").GetInt32();
        try
        {
            var op = message.GetProperty("operation").GetString() ?? "";
            var id = message.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? "" : "";
            if (!SafeId.IsMatch(id)) throw new InvalidDataException("Неверный идентификатор");
            if (op is not ("apps" or "install" or "install-local" or "launch" or "uninstall"))
                throw new InvalidDataException("Неизвестная операция");

            if(op=="apps" && id=="")return new {ticket,result=LocalInventory()};
            if(op=="install-local" && !Programs.ContainsKey(id))throw new InvalidDataException("Неизвестное приложение");
            if(Programs.ContainsKey(id) && (op=="install-local" ||
                (op=="install" && message.TryGetProperty("program",out var kind) && kind.ValueKind==JsonValueKind.True) ||
                ((op=="launch"||op=="uninstall") && ResolveExistingProgramPath(id) != null)))
                return new {ticket,result=ProgramAction(op,id,message)};

            bool browser = id == "browser";
            string relPath = browser ? "api/kernel/browser/standalone" : $"api/kernel/store/{op}?id={id}";

            // 1. Try talking directly to the live Luma OS Rust/Go gateway (any port 49216..49240).
            if (op == "apps")
            {
                var probe = await ProbeLiveShell(relPath);
                if (probe != null)
                    return new { ticket, result = JsonSerializer.Deserialize<JsonElement>(probe.Value.rawJson) };
                if (!browser)
                    return new { ticket, result = LocalInventory() };
                return new { ticket, result = new { ok = true, installed = false, managed = false, version = "" } };
            }

            var live = await ProbeLiveShell("api/kernel/store/apps");
            if (live != null)
            {
                int port = live.Value.port;
                var token = await FetchSessionToken(port);
                using var req = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{port}/{relPath}");
                req.Headers.ConnectionClose = true;
                if (!string.IsNullOrEmpty(token))
                    req.Headers.TryAddWithoutValidation("X-Luma-Token", token);

                if (browser)
                    req.Content = JsonContent.Create(new { action = op });
                else if (op == "install")
                {
                    var data = message.GetProperty("data").GetBytesFromBase64();
                    if (data.Length > PackageLimit) throw new InvalidDataException("Пакет превышает лимит 2 МБ");
                    req.Content = new ByteArrayContent(data);
                    req.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
                }
                else
                {
                    req.Content = new StringContent("{}", Encoding.UTF8, "application/json");
                }

                using var resp = await client.SendAsync(req);
                var result = await resp.Content.ReadAsStringAsync();
                if (resp.IsSuccessStatusCode)
                    return new { ticket, result = JsonSerializer.Deserialize<JsonElement>(result) };
                if (resp.StatusCode == HttpStatusCode.BadRequest && result.Length < 250)
                    return new { ticket, error = result };
                // Fall through to local fallback for non-browser addons if live shell refused due to older build
                if (!browser && resp.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden)
                    goto localFallback;
                return new { ticket, error = "Операция недоступна. Повторите попытку." };
            }

        localFallback:
            if (browser)
                return new { ticket, error = "Запустите Luma OS для управления встроенным браузером." };

            return op switch
            {
                "install" => new { ticket, result = LocalInstall(id, message.GetProperty("data").GetBytesFromBase64()) },
                "uninstall" => new { ticket, result = LocalUninstall(id) },
                "launch" => new { ticket, error = "Приложение установлено! Запустите Luma OS, чтобы открыть его." },
                _ => new { ticket, error = "Неизвестная операция" }
            };
        }
        catch (IOException) {return new {ticket,error="Проверьте файл и закройте запущенное приложение перед обновлением или удалением."};}
        catch (Exception ex) when (ex is InvalidOperationException or InvalidDataException)
        {
            return new { ticket, error = ex.Message };
        }
        catch (Exception)
        {
            return new { ticket, error = "Не удалось выполнить операцию. Повторите попытку или перезапустите Luma OS." };
        }
    }
}
