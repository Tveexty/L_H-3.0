using System.IO.Pipes;
using System.Reflection;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.WinForms;

namespace LumaBrowser;

static class Program
{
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
    public string Url = "", Title = "";
    public WebView2? View;
    public bool Busy, Suspending, Audio, Muted, Asleep, Back, Forward;
    public bool Parked, Keep, SafeGet, CanDrop;
    public int ScrollY;
    public string RestoreUrl = "";
    public double Zoom = 1;
    public DateTime Inactive = DateTime.UtcNow;
}

sealed record Visit(string url, string title, DateTime date);

sealed class Prefs
{
    public bool blockAds { get; set; } = true;
    public List<string> allowedSites { get; set; } = [];
    public string shieldRevision { get; set; } = "";
    public JsonElement? options { get; set; }
    public List<Visit> history { get; set; } = [];
    public List<AutofillEntry> autofill { get; set; } = [];
    public List<DownloadItem> transfers { get; set; } = [];
    public List<string> session { get; set; } = [];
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
        return copy;
    }
}
