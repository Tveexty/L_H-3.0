using System.IO.Pipes;
using System.Reflection;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;

namespace LumaBrowser;

static class Program
{
    internal static bool Incognito { get; private set; }

    internal static void OpenPrivateWindow()
    {
        var start = new System.Diagnostics.ProcessStartInfo(Environment.ProcessPath!);
        start.ArgumentList.Add("--incognito");
        System.Diagnostics.Process.Start(start);
    }

    const string PipeName = "LumaBrowser_IPC_v1";

    internal static Stream Resource(string file) =>
        Assembly.GetExecutingAssembly().GetManifestResourceStream(file) ?? throw new FileNotFoundException(file);

    internal static string Read(string file)
    {
        using var reader = new StreamReader(Resource(file));
        return reader.ReadToEnd();
    }

    static (string url, bool importChrome) ParseArgs(string[] args)
    {
        string url = "";
        bool importChrome = false;
        foreach (var raw in args)
        {
            string a = raw.Trim();
            if (a.Equals("--import-chrome", StringComparison.OrdinalIgnoreCase))
            {
                importChrome = true;
            }
            else if (a.StartsWith("--url=", StringComparison.OrdinalIgnoreCase))
            {
                string val = a["--url=".Length..].Trim().Trim('"');
                if (IsHttpUrl(val)) url = val;
            }
            else if (IsHttpUrl(a))
            {
                url = a;
            }
        }
        return (url, importChrome);
    }

    static bool IsHttpUrl(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var u) && (u.Scheme is "http" or "https") && u.Host.Length > 0;

    static void SendToRunningInstance(string command)
    {
        try
        {
            using var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out);
            client.Connect(500);
            using var writer = new StreamWriter(client, new UTF8Encoding(false)) { AutoFlush = true };
            writer.WriteLine(command);
        }
        catch (Exception) { }
    }

    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        var (initialUrl, openImport) = ParseArgs(args);

        Incognito = args.Contains("--incognito", StringComparer.OrdinalIgnoreCase);
        if (Incognito)
        {
            // A separate process and temporary data root also isolate shell state and IPC.
            string folder = Directory.CreateTempSubdirectory("LumaPrivate-").FullName;
            try
            {
                using var window = new Browser(folder, initialUrl);
                Application.Run(window);
            }
            finally
            {
                for (int i = 0; i < 20; i++)
                {
                    try { Directory.Delete(folder, true); break; }
                    catch (IOException) { Thread.Sleep(100); }
                    catch (UnauthorizedAccessException) { Thread.Sleep(100); }
                }
            }
            return;
        }

        const string instance = @"Local\LumaBrowser_Desktop";
        using var mutex = new Mutex(true, instance, out bool first);
        using var wake = new EventWaitHandle(false, EventResetMode.AutoReset, instance + "_show", out bool canWake);

        if (!first)
        {
            string cmd = openImport ? "IMPORT_CHROME"
                : initialUrl.Length > 0 ? "OPEN|" + initialUrl
                : "SHOW";
            SendToRunningInstance(cmd);
            if (!canWake) wake.Set();
            else if (cmd == "SHOW")
                MessageBox.Show("Закройте окно предыдущей версии Luma Browser и повторите запуск.", "Luma Browser");
            return;
        }

        try
        {
            var profile = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "LumaBrowser", "Profile");
            Directory.CreateDirectory(profile);

            using var browser = new Browser(profile, initialUrl, openImport);

            var wakeListener = ThreadPool.RegisterWaitForSingleObject(wake, (_, _) =>
            {
                if (!browser.IsHandleCreated || browser.IsDisposed) return;
                try { browser.BeginInvoke(browser.ShowExisting); }
                catch (InvalidOperationException) { }
            }, null, Timeout.Infinite, false);

            var ipcThread = new Thread(() =>
            {
                while (!browser.IsDisposed)
                {
                    try
                    {
                        using var server = new NamedPipeServerStream(
                            PipeName, PipeDirection.In, 4, PipeTransmissionMode.Byte, PipeOptions.None);
                        server.WaitForConnection();
                        using var reader = new StreamReader(server, Encoding.UTF8);
                        string? line = reader.ReadLine();
                        if (!string.IsNullOrWhiteSpace(line) && browser.IsHandleCreated && !browser.IsDisposed)
                        {
                            try { browser.BeginInvoke(() => browser.HandleExternalCommand(line.Trim())); }
                            catch (InvalidOperationException) { }
                        }
                    }
                    catch (IOException) { }
                    catch (ObjectDisposedException) { break; }
                    catch (Exception) { Thread.Sleep(150); }
                }
            })
            {
                IsBackground = true,
                Name = "LumaBrowser-IPC"
            };
            ipcThread.Start();

            Application.Run(browser);
            wakeListener.Unregister(null);
        }
        catch (Exception ex) { MessageBox.Show(ex.Message, "Luma Browser"); }
    }
}

sealed class Tab(int id)
{
    public readonly int Id = id;
    public string Url = "", Title = "", GroupId = "";
    public WebView2? View;
    public bool Busy, Suspending, Audio, Muted, Asleep, Back, Forward;
    public bool Parked, Keep, SafeGet, CanDrop, Translated;
    public string TranslatedTo = "";
    public int ScrollY, BlockedCount;
    public string RestoreUrl = "";
    public double Zoom = 1;
    public DateTime Inactive = DateTime.UtcNow;
}

sealed class TabGroup
{
    public string id { get; set; } = "";
    public string name { get; set; } = "Папка";
    public string color { get; set; } = "#5ea8ff";
    public bool collapsed { get; set; }

    public TabGroup Clone() => new() { id = id, name = name, color = color, collapsed = collapsed };
}

sealed record SessionTab(string url, string groupId = "");

sealed class TranslateConfig
{
    public bool enabled { get; set; } = true;
    public bool auto { get; set; }
    public string target { get; set; } = "ru";
    public string source { get; set; } = "auto";
    public string mode { get; set; } = "replace";
    public List<string> neverLanguages { get; set; } = ["ru"];
    public List<string> alwaysSites { get; set; } = [];
    public List<string> neverSites { get; set; } = [];

    public TranslateConfig Clone() => new()
    {
        enabled = enabled,
        auto = auto,
        target = target,
        source = source,
        mode = mode,
        neverLanguages = [.. neverLanguages],
        alwaysSites = [.. alwaysSites],
        neverSites = [.. neverSites]
    };
}

sealed record Visit(string url, string title, DateTime date);

sealed class Prefs
{
    public bool blockAds { get; set; } = true;
    public bool blockTrackers { get; set; } = true;
    public bool blockAnnoyances { get; set; } = true;
    public bool blockPopups { get; set; } = true;
    public List<string> allowedSites { get; set; } = [];
    public List<string> customBlockedDomains { get; set; } = [];
    public Dictionary<string, List<string>> customSelectors { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public long totalBlocked { get; set; }
    public string shieldRevision { get; set; } = "";
    public JsonElement? options { get; set; }
    public List<Visit> history { get; set; } = [];
    public List<AutofillEntry> autofill { get; set; } = [];
    public List<DownloadItem> transfers { get; set; } = [];
    public List<string> session { get; set; } = [];
    public List<SessionTab> sessionTabs { get; set; } = [];
    public List<TabGroup> groups { get; set; } = [];
    public TranslateConfig translate { get; set; } = new();
    public int active { get; set; }
    public bool maximized { get; set; }
    public int width { get; set; }
    public int height { get; set; }

    public int Number(string name, int fallback) =>
        options is JsonElement o && o.TryGetProperty(name, out var item) &&
        item.ValueKind == JsonValueKind.Number && item.TryGetInt32(out int n) ? n : fallback;

    public bool On(string name, bool fallback = false) =>
        options is JsonElement o && o.TryGetProperty(name, out var item) ? item.ValueKind == JsonValueKind.True : fallback;

    public static Prefs Load(string file)
    {
        if (!File.Exists(file)) return new();
        try { return JsonSerializer.Deserialize<Prefs>(File.ReadAllText(file)) ?? new(); }
        catch (JsonException) { File.Move(file, file + ".broken-" + DateTime.UtcNow.Ticks); return new(); }
    }

    public void Save(string file)
    {
        File.WriteAllText(file + ".tmp", JsonSerializer.Serialize(this));
        File.Move(file + ".tmp", file, true);
    }

    public Prefs Snapshot()
    {
        var copy = (Prefs)MemberwiseClone();
        copy.history = [.. history];
        copy.autofill = [.. autofill];
        copy.transfers = [.. transfers];
        copy.allowedSites = [.. allowedSites];
        copy.customBlockedDomains = [.. customBlockedDomains];
        copy.customSelectors = customSelectors.ToDictionary(kv => kv.Key, kv => kv.Value.ToList(), StringComparer.OrdinalIgnoreCase);
        copy.session = [.. session];
        copy.sessionTabs = [.. sessionTabs];
        copy.groups = groups.Select(g => g.Clone()).ToList();
        copy.translate = (translate ?? new()).Clone();
        return copy;
    }
}
