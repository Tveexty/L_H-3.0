using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Text.Json;
using System.Runtime.InteropServices;
using Timer = System.Windows.Forms.Timer;

namespace LumaBrowser;

sealed partial class Browser : Form
{
    readonly WebView2 shell = new();
    readonly List<Tab> tabs = [];
    readonly Stack<(string url, string groupId, int index)> closed = new();
    readonly Timer sleeper = new() { Interval = 15000 }, writer = new() { Interval = 650 };
    readonly Timer titleTimer = new() { Interval = 100 };
    readonly Prefs prefs;
    readonly List<VaultEntry> vault;
    readonly string file, profile, startupUrl;
    readonly bool startupImport;
    Task pendingSave = Task.CompletedTask;
    bool importing, importingChrome;
    const string Home = "https://ui.luma.invalid/";
    CoreWebView2Environment engine = null!;
    Tab selected = null!;
    int next, top = 92, left = 56, right;
    bool ready, exiting, full;
    FormWindowState previous;
    Rectangle beforeFull;
    FormWindowState lastVisible = FormWindowState.Normal;
    string Wallpaper => Path.Combine(profile, "wallpaper.jpg");
    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    [DllImport("dwmapi.dll")]
    static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);
    int cornerMode;

    void UpdateFrame()
    {
        int mode = !full && WindowState == FormWindowState.Normal ? 2 : 1;
        if (cornerMode == mode || !IsHandleCreated) return;
        cornerMode = mode;
        if (OperatingSystem.IsWindowsVersionAtLeast(10, 0, 22000))
            DwmSetWindowAttribute(Handle, 33, ref mode, sizeof(int));
        Send(new { maximized = mode == 1 });
    }

    public void ShowExisting()
    {
        if (WindowState == FormWindowState.Minimized) WindowState = lastVisible;
        Show();
        Activate();
    }

    public void HandleExternalCommand(string cmd)
    {
        if (exiting || IsDisposed) return;
        ShowExisting();
        if (!ready) return;
        if (cmd.StartsWith("OPEN|", StringComparison.Ordinal))
        {
            string url = cmd[5..].Trim();
            if (Web(url)) NewTab(url);
        }
        else if (cmd == "IMPORT_CHROME")
        {
            Ui("import");
        }
    }

    public Browser(string folder, string initialUrl = "", bool openImportOnStart = false)
    {
        startupUrl = Web(initialUrl) ? initialUrl : "";
        startupImport = openImportOnStart;
        profile = folder;
        prefs = Prefs.Load(file = Path.Combine(profile, "browser.json"));
        vault = PasswordVault.Load(profile);
        InitDownloads();
        Text = "Luma Browser";
        Icon = new Icon(Program.Resource("luma.ico"));
        FormBorderStyle = FormBorderStyle.None;
        BackColor = Color.FromArgb(14, 23, 30);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen!.WorkingArea;
        MaximizedBounds = new Rectangle(Point.Empty, area.Size);
        MinimumSize = new Size(720, 470);
        Size = new Size(Math.Min(area.Width, prefs.width > 0 ? prefs.width : 1360),
            Math.Min(area.Height, prefs.height > 0 ? prefs.height : 854));
        shell.DefaultBackgroundColor = BackColor;
        Controls.Add(shell);
        InitStartupCheck();
        ShowGreeting(false);
        Resize += (_, _) => Place();
        DpiChanged += (_, _) => Place();
        Activated += (_, _) => PushAccountProfile();
        Shown += async (_, _) => await Start();
        writer.Tick += (_, _) => Save();
        titleTimer.Tick += (_, _) => { titleTimer.Stop(); Sync(); };
        sleeper.Tick += async (_, _) => await SleepTabs();
        FormClosing += (_, e) => {
            if ((tabs.Any(t => t.Audio) || downloads.Count > 0) &&
                MessageBox.Show(this, downloads.Count > 0 ? "Есть незавершённые загрузки. Прервать их и выйти?" : "Вкладка воспроизводит звук. Выйти из браузера?", "Luma Browser",
                    MessageBoxButtons.YesNo) != DialogResult.Yes) { e.Cancel = true; return; }
            exiting = true;
            sleeper.Stop();
            if (ready) Save();
        };
        FormClosed += (_, _) => { zapperTimer?.Dispose(); sleeper.Dispose(); writer.Dispose(); titleTimer.Dispose(); downloadTimer.Dispose(); };
    }

    // Only the embedded script bundle gets this document's nonce. Preferences arrive later via IPC.
    static MemoryStream ShellDocument(string nonce)
    {
        var template=Program.Read("index.html");
        const string style="/* luma-styles */",script="<!-- luma-code -->";
        int head=template.IndexOf(style,StringComparison.Ordinal),body=template.IndexOf(script,StringComparison.Ordinal);
        var page=new MemoryStream(256*1024);
        void Write(string text)=>page.Write(System.Text.Encoding.UTF8.GetBytes(text));
        void Append(string name){
            using var part=Program.Resource(name);
            part.CopyTo(page);
        }
        Write(template[..head]);
        foreach(string name in new[]{"ui","style","chrome","sites","design","widgets","features"}){
            Append(name+".css");
            page.WriteByte(10);
        }
        Write(template[(head+style.Length)..body]);
        Write($"<script nonce=\"{nonce}\">");
        foreach(string name in new[]{"ui","chrome","sites","design","widgets","features","style"}){
            Append(name+".js");
            page.Write("\n;\n"u8);
        }
        Write("</script>");
        Write(template[(body+script.Length)..]);
        page.Position=0;
        return page;
    }

    async Task Start()
    {
        try
        {
            Place();
            if (prefs.maximized || Width == Screen.FromControl(this).WorkingArea.Width) Maximize();
            engine = await CoreWebView2Environment.CreateAsync(null, Path.Combine(profile, "WebView"),
                new CoreWebView2EnvironmentOptions { AreBrowserExtensionsEnabled=!Program.Incognito });
            if (exiting) return;
            await InitializeView(shell);
            if (exiting) return;
            var ui = shell.CoreWebView2;
            WatchStartup(ui);
            ui.Settings.AreDevToolsEnabled = ui.Settings.AreDefaultContextMenusEnabled =
                ui.Settings.IsZoomControlEnabled = ui.Settings.IsPinchZoomEnabled =
                ui.Settings.AreBrowserAcceleratorKeysEnabled = false;
            ui.Settings.IsNonClientRegionSupportEnabled = true;
            shell.AllowExternalDrop = false;
            BindKeys(shell);
            ui.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
            ui.WebResourceRequested += (_, e) => {
                string name = e.Request.Uri[Home.Length..];
                if(name.Length==0){
                    StartupLog("shell resource page");
                    string nonce=Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(18));
                    e.Response=engine.CreateWebResourceResponse(ShellDocument(nonce),200,"OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\n"+
                        $"Content-Security-Policy: default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'");
                    return;
                }
                if (name.StartsWith("wallpaper?", StringComparison.Ordinal) && File.Exists(Wallpaper))
                {
                    e.Response = engine.CreateWebResourceResponse(new FileStream(Wallpaper, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete),
                        200, "OK", "Content-Type: image/jpeg\r\nCache-Control: no-store");
                    return;
                }
                var (resource, type) = name switch {
                    "Manrope.ttf" => (name, "font/ttf"),
                    _ when name.EndsWith(".jpg", StringComparison.Ordinal) &&
                        typeof(Program).Assembly.GetManifestResourceInfo(name) != null => (name, "image/jpeg"),
                    _ => ("", "")
                };
                e.Response = resource.Length == 0 ? engine.CreateWebResourceResponse(null, 404, "Missing", "") :
                    engine.CreateWebResourceResponse(Program.Resource(resource), 200, "OK",
                    "Content-Type: " + type + "\r\nCache-Control: " + "private, max-age=3600");
            };
            ui.NavigationStarting += (_, e) => { if(e.Uri != Home)e.Cancel = true; };
            ui.NewWindowRequested += (_, e) => e.Handled = true;
            ui.WebMessageReceived += (_, e) => {
                if (e.Source != Home || exiting) return;
                try { Receive(JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson)); }
                catch (Exception ex) { Notify(ex.Message); }
            };
            LoadShell();
        }
        catch (WebView2RuntimeNotFoundException) when (!exiting)
        {
            const string download = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
            if (MessageBox.Show(this, "Для открытия сайтов нужен Microsoft Edge WebView2 Runtime.\n\n" +
                "Скачать установщик с сайта Microsoft через системный браузер? " +
                "После установки снова откройте Luma Browser.", "Luma Browser · Первый запуск",
                MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
            {
                try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(download) { UseShellExecute = true })?.Dispose(); }
                catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
                {
                    MessageBox.Show(this, "Откройте ссылку в браузере и установите WebView2 Runtime.\n" + download, Text);
                }
            }
            Close();
        }
        catch (Exception ex) when (!exiting)
        {
            MessageBox.Show(this, "Не удалось запустить WebView2.\n" + ex.Message, Text);
            Close();
        }
        catch (Exception) when (exiting) { }
    }

    object VaultSnapshot() => vault.Select(v => new
    {
        v.id,
        v.name,
        v.url,
        v.username,
        hasPassword = !string.IsNullOrEmpty(v.password),
        v.note,
        v.source
    }).ToList();

    void SendVaultList() => Send(new { vault = VaultSnapshot() });

    async void PickAndImportPasswordsCsv()
    {
        using var dialog = new OpenFileDialog
        {
            Title = "Импорт паролей из Chrome / Яндекс / Edge / Firefox (CSV)",
            Filter = "CSV-файлы паролей (*.csv)|*.csv|Все файлы|*.*"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        string path = dialog.FileName;
        var summary = PasswordVault.ImportFromCsv(path, vault);
        if (summary.ok)
        {
            try
            {
                PasswordVault.Save(profile, vault);
                SendVaultList();
                Notify($"Импортировано паролей: +{summary.added}, обновлено: {summary.updated}");
            }
            catch (Exception ex)
            {
                summary = new CsvImportSummary(false, ex.Message, 0, 0, vault.Count);
                Notify("Ошибка сохранения хранилища: " + ex.Message);
            }
        }
        else Notify(summary.error);
        Send(new { csvImportResult = summary });
        await Task.CompletedTask;
    }

    void PickAndExportPasswordsCsv()
    {
        using var dialog = new SaveFileDialog
        {
            Title = "Экспорт паролей Luma Browser (CSV)",
            Filter = "CSV-файлы (*.csv)|*.csv",
            FileName = "luma-passwords.csv"
        };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        try
        {
            PasswordVault.ExportToCsv(dialog.FileName, vault);
            Notify($"Экспортировано записей: {vault.Count}");
        }
        catch (Exception ex)
        {
            Notify("Ошибка экспорта CSV: " + ex.Message);
        }
    }

    async Task AutofillFromVault(string id)
    {
        var entry = vault.Find(v => v.id == id);
        if (entry == null) { Notify("Запись не найдена"); return; }
        var page = selected.View?.CoreWebView2;
        if (page == null || !Web(selected.Url))
        {
            if (Web(entry.url)) NewTab(entry.url);
            Notify("Сначала откройте страницу входа сайта");
            return;
        }
        string userJson = JsonSerializer.Serialize(entry.username ?? "");
        string passJson = JsonSerializer.Serialize(entry.password ?? "");
        string script = $$"""
            (() => {
              const userVal = {{userJson}};
              const passVal = {{passJson}};
              const setVal = (el, val) => {
                if (!el || !val) return false;
                const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                if (setter) setter.call(el, val); else el.value = val;
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
                return true;
              };
              const visible = el => el && el.offsetParent !== null && !el.disabled && !el.readOnly;
              let filled = 0;
              const passInput = [...document.querySelectorAll('input[type="password"]')].find(visible);
              if (passInput && passVal) { if (setVal(passInput, passVal)) filled++; }
              const userSelectors = 'input[type="email"],input[name*="email" i],input[name*="user" i],input[name*="login" i],input[autocomplete="username"],input[type="text"]';
              const userInput = [...document.querySelectorAll(userSelectors)].find(el => visible(el) && el !== passInput);
              if (userInput && userVal) { if (setVal(userInput, userVal)) filled++; }
              return filled;
            })();
            """;
        try
        {
            string res = await page.ExecuteScriptAsync(script);
            Notify(res is "1" or "2" ? "Данные входа подставлены" : "Поля входа на странице не найдены");
        }
        catch (Exception ex)
        {
            Notify("Не удалось заполнить форму: " + ex.Message);
        }
    }

    async Task RunChromeImport(JsonElement arg)
    {
        if (importingChrome) return;
        importingChrome = true;
        try
        {
            var req = new ChromeImportRequest(
                profilePath: arg.TryGetProperty("profilePath", out var pp) ? pp.GetString() ?? "" : "",
                bookmarks: !arg.TryGetProperty("bookmarks", out var bm) || bm.GetBoolean(),
                history: !arg.TryGetProperty("history", out var hi) || hi.GetBoolean(),
                tiles: !arg.TryGetProperty("tiles", out var tl) || tl.GetBoolean(),
                pinBar: arg.TryGetProperty("pinBar", out var pb) && pb.GetBoolean(),
                searchEngine: !arg.TryGetProperty("searchEngine", out var se) || se.GetBoolean(),
                openTabs: !arg.TryGetProperty("openTabs", out var ot) || ot.GetBoolean(),
                autofill: !arg.TryGetProperty("autofill", out var af) || af.GetBoolean(),
                accounts: !arg.TryGetProperty("accounts", out var ac) || ac.GetBoolean()
            );
            var existing = prefs.history.ToList();
            var result = await Task.Run(() => ChromeImporter.ExecuteImport(req, existing));
            if (exiting) return;

            int tabsOpened = 0;
            if (result.ok && req.openTabs && result.importedTabs.Count > 0)
            {
                var existingTabUrls = new HashSet<string>(tabs.Select(t => t.Url), StringComparer.OrdinalIgnoreCase);
                foreach (var item in result.importedTabs)
                {
                    if (tabsOpened >= 25) break;
                    if (!Web(item.url) || !existingTabUrls.Add(item.url)) continue;
                    tabs.Add(new(++next) { Url = item.url, Title = item.title, Parked = true });
                    tabsOpened++;
                }
                if (tabsOpened > 0)
                {
                    Sync();
                    Dirty();
                }
            }

            if (result.ok && result.importedHistory.Count > 0)
            {
                var merged = new List<Visit>(result.importedHistory);
                var seen = new HashSet<string>(merged.Select(v => v.url), StringComparer.OrdinalIgnoreCase);
                foreach (var old in prefs.history)
                {
                    if (seen.Add(old.url)) merged.Add(old);
                }
                prefs.history = merged.OrderByDescending(v => v.date).Take(400).ToList();
                Dirty();
                Send(new { prefs.history });
            }

            int autofillAdded = 0;
            if (result.ok && req.autofill && result.importedAutofill.Count > 0)
            {
                var seenAf = new HashSet<string>(prefs.autofill.Select(a => a.field + "\0" + a.value), StringComparer.OrdinalIgnoreCase);
                foreach (var afItem in result.importedAutofill)
                {
                    if (prefs.autofill.Count >= 200) break;
                    if (seenAf.Add(afItem.field + "\0" + afItem.value))
                    {
                        prefs.autofill.Add(afItem);
                        autofillAdded++;
                    }
                }
                if (autofillAdded > 0) Dirty();
            }

            int accountsAdded = 0;
            if (result.ok && req.accounts && result.importedAccounts.Count > 0)
            {
                var (added, _) = PasswordVault.MergeAccountSites(vault, result.importedAccounts, result.profileName);
                accountsAdded = added;
                try
                {
                    PasswordVault.Save(profile, vault);
                    SendVaultList();
                }
                catch (Exception) { }
            }

            Send(new {
                chromeImportResult = new {
                    result.ok,
                    result.error,
                    result.profileName,
                    result.bookmarksAdded,
                    result.historyAdded,
                    result.tilesAdded,
                    result.pinsAdded,
                    tabsOpened,
                    autofillAdded,
                    accountsAdded,
                    result.detectedEngine,
                    result.importedBookmarks,
                    result.importedTiles,
                    result.importedPins
                }
            });
        }
        catch (Exception ex)
        {
            if (!exiting)
                Send(new { chromeImportResult = new { ok = false, error = ex.Message } });
        }
        finally
        {
            importingChrome = false;
        }
    }

    async Task InitializeView(WebView2 view)
    {
        var options = engine.CreateCoreWebView2ControllerOptions();
        if (Program.Incognito)
        {
            options.ProfileName = "LumaPrivate";
            options.IsInPrivateModeEnabled = true;
        }
        await view.EnsureCoreWebView2Async(engine, options);
        if (Program.Incognito)
        {
            var core = view.CoreWebView2;
            if (!core.Profile.IsInPrivateModeEnabled) throw new InvalidOperationException("InPrivate недоступен");
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
        }
    }

    void Receive(JsonElement msg)
    {
        string action = msg.GetProperty("cmd").GetString()!;
        msg.TryGetProperty("arg", out var arg);
        if (action == "ready")
        {
            StartupLog("ready");
            if (!ready)
            {
                if (prefs.On("restore"))
                {
                    if (prefs.sessionTabs.Count > 0)
                    {
                        foreach (var st in prefs.sessionTabs)
                        {
                            string gid = st.groupId.Length > 0 && prefs.groups.Any(g => g.id == st.groupId) ? st.groupId : "";
                            tabs.Add(new(++next) { Url = Web(st.url) ? st.url : "", GroupId = gid });
                        }
                    }
                    else
                    {
                        foreach (string url in prefs.session)
                            tabs.Add(new(++next) { Url = Web(url) ? url : "" });
                    }
                }
                if (startupUrl.Length > 0 && !tabs.Any(t => string.Equals(t.Url, startupUrl, StringComparison.OrdinalIgnoreCase)))
                    tabs.Add(new(++next) { Url = startupUrl });
                if (tabs.Count == 0) tabs.Add(new(++next));
                ready = true;
                if(cover is {} greeting)_=WaitForPaint(greeting);
                sleeper.Start();
                StartFilterWhenReady();
            }
            Send(new { init = true, incognito = Program.Incognito, prefs.options, prefs.history, wallpaper = File.Exists(Wallpaper), maximized = cornerMode == 1, vault = VaultSnapshot(), translate = prefs.translate, groups = prefs.groups, accountProfile = Program.Incognito ? null : LumaClient.LumaSso.ReadPublicProfile(), isDefaultBrowser = DefaultBrowser.IsDefault() });
            PublishDownloads();
            ShieldState();
            var initialTab = startupUrl.Length > 0
                ? (tabs.LastOrDefault(t => t.Url == startupUrl) ?? tabs[^1])
                : (selected ?? tabs[Math.Clamp(prefs.active, 0, tabs.Count - 1)]);
            SelectTab(initialTab);
            if (startupImport) Send(new { action = "import" });
            return;
        }
        if (!ready) return;
        var page = selected.View?.CoreWebView2;
        if (Program.Incognito && (action.StartsWith("vault") || action.StartsWith("extension")
            || action is "importChrome" or "chromeProfiles" or "account")) return;
        switch (action)
        {
            case "setDefaultBrowser":
                var (_, defMsg) = DefaultBrowser.RegisterAndOpenSettings();
                Notify(defMsg);
                Send(new { defaultBrowser = DefaultBrowser.IsDefault() });
                break;
            case "account":
                var client = new LumaClient.Client("browser", arg.Clone(), result => {
                    if (result.TryGetProperty("open", out var address) && Web(address.GetString()))
                        NewTab(address.GetString()!);
                    if (result.TryGetProperty("bookmarks", out var marks)) Send(new { cloudBookmarks = marks });
                });
                client.SsoChanged += PushAccountProfile;
                client.Show(this);
                break;
            case "incognito": Program.OpenPrivateWindow(); break;
            case "about":
                Send(new {
                    about = typeof(Program).Assembly.GetName().Version!.ToString(3),
                    runtime = engine.BrowserVersionString,
                    notices = new Dictionary<string, string> {
                        ["Правила блокировки"] = Program.Read("NOTICE.md"),
                        ["Manrope"] = Program.Read("OFL.txt"),
                        ["Microsoft WebView2 SDK"] = Program.Read("WebView2-LICENSE.txt") + "\n" + Program.Read("WebView2-NOTICE.txt"),
                        [".NET и Windows Desktop"] = Program.Read("Dotnet-LICENSE.txt") + "\n" + Program.Read("Desktop-LICENSE.txt"),
                        ["Компоненты .NET"] = Program.Read("Dotnet-NOTICES.txt")
                    }
                });
                break;
            case "chromeProfiles":
                Send(new { chromeProfiles = ChromeImporter.DiscoverProfiles() });
                break;
            case "importChrome":
                _ = RunChromeImport(arg.Clone());
                break;
            case "vaultList":
                SendVaultList();
                break;
            case "vaultReveal":
                if (arg.ValueKind == JsonValueKind.String)
                {
                    var found = vault.Find(v => v.id == arg.GetString());
                    if (found != null) Send(new { vaultRevealed = new { found.id, found.password } });
                }
                break;
            case "vaultSave":
                try
                {
                    string? vid = arg.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
                    string vname = arg.TryGetProperty("name", out var nEl) ? nEl.GetString() ?? "" : "";
                    string vurl = arg.TryGetProperty("url", out var uEl) ? uEl.GetString() ?? "" : "";
                    string vuser = arg.TryGetProperty("username", out var usEl) ? usEl.GetString() ?? "" : "";
                    string vpass = arg.TryGetProperty("password", out var pwEl) ? pwEl.GetString() ?? "" : "";
                    string vnote = arg.TryGetProperty("note", out var ntEl) ? ntEl.GetString() ?? "" : "";
                    PasswordVault.Upsert(vault, vid, vname, vurl, vuser, vpass, vnote, "Luma");
                    PasswordVault.Save(profile, vault);
                    SendVaultList();
                    Notify("Сохранено в хранилище паролей");
                }
                catch (Exception ex) { Notify("Ошибка сохранения: " + ex.Message); }
                break;
            case "vaultDelete":
                if (arg.ValueKind == JsonValueKind.String && PasswordVault.Delete(vault, arg.GetString() ?? ""))
                {
                    try { PasswordVault.Save(profile, vault); } catch (Exception) { }
                    SendVaultList();
                    Notify("Запись удалена");
                }
                break;
            case "vaultImportCsv":
                BeginInvoke(PickAndImportPasswordsCsv);
                break;
            case "vaultExportCsv":
                BeginInvoke(PickAndExportPasswordsCsv);
                break;
            case "vaultFill":
                if (arg.ValueKind == JsonValueKind.String) _ = AutofillFromVault(arg.GetString() ?? "");
                break;
            case "vaultCopy":
                try
                {
                    string vid = arg.TryGetProperty("id", out var cidEl) ? cidEl.GetString() ?? "" : "";
                    string kind = arg.TryGetProperty("kind", out var kEl) ? kEl.GetString() ?? "password" : "password";
                    var found = vault.Find(v => v.id == vid);
                    if (found != null)
                    {
                        string val = kind == "username" ? found.username : found.password;
                        if (!string.IsNullOrEmpty(val))
                        {
                            Clipboard.SetText(val);
                            Notify(kind == "username" ? "Логин скопирован" : "Пароль скопирован");
                        }
                        else Notify(kind == "username" ? "Логин не указан" : "Пароль не указан — добавьте его или импортируйте CSV");
                    }
                }
                catch (Exception ex) { Notify("Ошибка буфера обмена: " + ex.Message); }
                break;
            case "welcome": ShowGreeting(true);break;
            case "painted": StartupLog("page painted");cover?.Ready();break;
            case "shield":if(startupFilter.Task.IsCompleted)_ = ConfigureShield(arg.Clone());break;
            case "layout":
                left = arg[0].GetInt32(); top = arg[1].GetInt32(); right = arg[2].GetInt32();
                if(!placing)Place(); break;
            case "options":
                int oldSleep = prefs.Number("sleep", 5);
                prefs.options = arg.Clone(); Dirty();
                if (oldSleep > 0 && prefs.Number("sleep", 5) <= 0)
                {
                    foreach (var item in tabs.Where(v => v.Asleep))
                    {
                        item.View?.CoreWebView2?.Resume();
                        item.Asleep = false;
                    }
                    Sync();
                }
                break;
            case "clearHistory":
                prefs.history.Clear(); Dirty(); Send(new { prefs.history }); break;
            case "forget":
                prefs.history.RemoveAll(v => v.url == arg.GetString());
                Dirty(); Send(new { prefs.history }); break;
            case "transfer": HandleDownload(arg); break;
            case "clearData": _ = ClearData(); break;
            case "pickWallpaper": BeginInvoke(PickWallpaper); break;
            case "resetWallpaper":
                File.Delete(Wallpaper);
                Send(new { wallpaper = false }); break;
            case "new":
                NewTab("", false, arg.ValueKind == JsonValueKind.String ? arg.GetString() ?? "" : "");
                break;
            case "duplicate":
                if (Find(arg) is Tab dup) DuplicateTab(dup);
                break;
            case "groupCreate":
            {
                string gname = arg.TryGetProperty("name", out var gn) ? gn.GetString() ?? "Папка" : "Папка";
                string gcol = arg.TryGetProperty("color", out var gc) ? gc.GetString() ?? "#5ea8ff" : "#5ea8ff";
                int? gtab = arg.TryGetProperty("tabId", out var gt) && gt.ValueKind == JsonValueKind.Number ? gt.GetInt32() : null;
                CreateGroup(gname, gcol, gtab);
                break;
            }
            case "groupUpdate":
            {
                string gid = arg.TryGetProperty("id", out var gi) ? gi.GetString() ?? "" : "";
                string? gname = arg.TryGetProperty("name", out var gn) ? gn.GetString() : null;
                string? gcol = arg.TryGetProperty("color", out var gc) ? gc.GetString() : null;
                UpdateGroup(gid, gname, gcol);
                break;
            }
            case "groupToggle":
                if (arg.ValueKind == JsonValueKind.String) ToggleGroup(arg.GetString() ?? "");
                break;
            case "groupDelete":
            {
                string gid = arg.TryGetProperty("id", out var gi) ? gi.GetString() ?? "" : "";
                bool closeTabs = arg.TryGetProperty("closeTabs", out var ct) && ct.GetBoolean();
                DeleteGroup(gid, closeTabs);
                break;
            }
            case "tabGroup":
            {
                if (arg.TryGetProperty("tabId", out var tid) && Find(tid) is Tab tg)
                    SetTabGroup(tg, arg.TryGetProperty("groupId", out var gid) ? gid.GetString() ?? "" : "");
                break;
            }
            case "extensionsList": _ = PublishExtensionsAsync(); break;
            case "extensionPickFolder": BeginInvoke(PickExtensionFolder); break;
            case "extensionPickArchive": BeginInvoke(PickExtensionArchive); break;
            case "extensionToggle":
                if (arg.ValueKind == JsonValueKind.String) _ = ToggleExtensionAsync(arg.GetString() ?? "");
                break;
            case "extensionRemove":
                if (arg.ValueKind == JsonValueKind.String) _ = RemoveExtensionAsync(arg.GetString() ?? "");
                break;
            case "cookiesList": _ = PublishCookiesAsync(); break;
            case "cookieDelete": _ = DeleteSingleCookieAsync(arg.Clone()); break;
            case "cookieDeleteDomain":
                _ = DeleteDomainCookiesAsync(arg.ValueKind == JsonValueKind.String ? arg.GetString() ?? "" : "");
                break;
            case "cookieDeleteAll": _ = DeleteAllCookiesAsync(); break;
            case "translatePage":
                _ = TranslateTabAsync(selected, arg.ValueKind == JsonValueKind.String ? arg.GetString() : null);
                break;
            case "translateRestore": _ = RestoreOriginalTabAsync(selected); break;
            case "translateSelection": _ = TranslateSelectionAsync(selected); break;
            case "translateConfig": UpdateTranslateConfig(arg); break;
            case "wipeDatabase": _ = WipeDatabase(); break;
            case "open": Navigate(selected, arg.GetString()!); break;
            case "newUrl": if (Web(arg.GetString())) NewTab(arg.GetString()!); break;
            case "select": if (Find(arg) is Tab t) SelectTab(t); break;
            case "keep":
                selected.Keep = !selected.Keep;
                Sync(); break;
            case "close": if (Find(arg) is Tab c) CloseTab(c); break;
            case "mute":
                if (Find(arg)?.View?.CoreWebView2 is { } audio) { audio.IsMuted = !audio.IsMuted; Sync(); }
                break;
            case "move":
                if (Find(arg[0]) is Tab src && Find(arg[1]) is Tab dst)
                {
                    int index = tabs.IndexOf(dst);
                    tabs.Remove(src); tabs.Insert(index, src); Sync(); Dirty();
                }
                break;
            case "moveTab":
            {
                if (arg.TryGetProperty("tabId", out var tid) && Find(tid) is Tab mt)
                {
                    int? targetId = arg.TryGetProperty("targetId", out var targ) && targ.ValueKind == JsonValueKind.Number
                        ? targ.GetInt32() : null;
                    string position = arg.TryGetProperty("position", out var pos) && pos.GetString() == "after" ? "after" : "before";
                    string? gid = arg.TryGetProperty("groupId", out var gEl) && gEl.ValueKind == JsonValueKind.String
                        ? (gEl.GetString() ?? "") : null;
                    MoveTab(mt, targetId, position, gid);
                }
                break;
            }
            case "moveStep":
            {
                if (arg.TryGetProperty("tabId", out var tid) && Find(tid) is Tab ms)
                {
                    int delta = arg.TryGetProperty("delta", out var dl) && dl.ValueKind == JsonValueKind.Number ? dl.GetInt32() : 0;
                    bool sameGroup = arg.TryGetProperty("sameGroup", out var sg) && sg.ValueKind == JsonValueKind.True;
                    MoveTabStep(ms, delta, sameGroup);
                }
                break;
            }
            case "restore": Reopen(); break;
            case "back": if (page?.CanGoBack == true) page.GoBack(); break;
            case "forward": if (page?.CanGoForward == true) page.GoForward(); break;
            case "reload": if (selected.Busy) page?.Stop(); else page?.Reload(); break;
            case "archive":
                var owner = page ?? shell.CoreWebView2;
                if (owner.IsDefaultDownloadDialogOpen) owner.CloseDefaultDownloadDialog();
                else owner.OpenDefaultDownloadDialog();
                break;
            case "zoom":
                if (selected.View is { } w) w.ZoomFactor = Math.Clamp(arg.GetDouble(), .25, 4);
                Sync(); break;
            case "min": WindowState = FormWindowState.Minimized; break;
            case "max": Maximize(); break;
            case "quit": Close(); break;
            case "full": Fullscreen(!full); break;
            case "focus": selected.View?.Focus(); break;
        }
    }

    async void PickWallpaper()
    {
        if (importing) return;
        using var dialog = new OpenFileDialog { Title = "Обои Luma Browser", Filter = "Изображения|*.png;*.jpg;*.jpeg;*.bmp" };
        if (dialog.ShowDialog(this) != DialogResult.OK) return;
        importing = true;
        string path = dialog.FileName;
        try
        {
            await Task.Run(() => ImportWallpaper(path));
            Send(new { wallpaper = true });
        }
        catch (Exception ex) { Notify("Не удалось открыть обои. " + ex.Message); }
        finally { importing = false; }
    }

    void ImportWallpaper(string path)
    {
            if (new FileInfo(path).Length > 32 * 1024 * 1024) throw new IOException("Выберите файл до 32 МБ");
            using var source = Image.FromFile(path);
            if ((long)source.Width * source.Height > 50000000) throw new IOException("Изображение больше 50 Мп");
            double scale = Math.Min(1, 3200d / Math.Max(source.Width, source.Height));
            using var preview = new Bitmap(source, Math.Max(1, (int)(source.Width * scale)), Math.Max(1, (int)(source.Height * scale)));
            preview.Save(Wallpaper + ".tmp", System.Drawing.Imaging.ImageFormat.Jpeg);
            File.Move(Wallpaper + ".tmp", Wallpaper, true);
    }

    Tab? Find(JsonElement value) => tabs.Find(t => t.Id == value.GetInt32());
    void Send(object message)
    {
        if (ready && !exiting) shell.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }
    void Notify(string text) => Send(new { toast = text });
    void PushAccountProfile()
    {
        if (ready && !exiting)
            Send(new {
                accountProfile = Program.Incognito ? null : LumaClient.LumaSso.ReadPublicProfile(),
                defaultBrowser = DefaultBrowser.IsDefault(),
            });
    }
    void Dirty() { writer.Stop(); writer.Start(); }
    void Save()
    {
        writer.Stop();
        if (Program.Incognito) return;
        prefs.session = prefs.On("restore") ? tabs.Select(t => t.Url).ToList() : [];
        prefs.sessionTabs = prefs.On("restore") ? tabs.Select(t => new SessionTab(t.Url, t.GroupId)).ToList() : [];
        prefs.active = tabs.IndexOf(selected);
        if (!full && WindowState != FormWindowState.Minimized)
        {
            prefs.maximized = WindowState == FormWindowState.Maximized;
            var size = prefs.maximized ? RestoreBounds.Size : Size;
            prefs.width = size.Width; prefs.height = size.Height;
        }
        var snapshot = prefs.Snapshot();
        pendingSave = pendingSave.ContinueWith(_ => {
            try { snapshot.Save(file); }
            catch (Exception ex) {
                if (!exiting && IsHandleCreated)
                    BeginInvoke(() => Notify("Ошибка сохранения. " + ex.Message));
            }
        }, TaskScheduler.Default);
        if (exiting) pendingSave.GetAwaiter().GetResult();
    }

    async Task ClearData()
    {
        try
        {
            await shell.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllSite |
                CoreWebView2BrowsingDataKinds.DiskCache | CoreWebView2BrowsingDataKinds.BrowsingHistory);
            prefs.history.Clear(); Dirty(); Send(new { prefs.history }); Notify("Данные сайтов и история очищены");
        }
        catch (Exception ex) { Notify(ex.Message); }
    }

    async Task WipeDatabase()
    {
        try
        {
            StopZapper();
            writer.Stop();
            await pendingSave;

            // Cancel active downloads and clear lists
            foreach (var op in downloads.Values.ToList())
            {
                try { op.Cancel(); } catch (Exception) { }
            }
            downloads.Clear();

            // Close & dispose all tabs
            foreach (var t in tabs.ToList())
            {
                try { t.View?.Dispose(); } catch (Exception) { }
                t.View = null;
            }
            tabs.Clear();
            closed.Clear();

            // Clear WebView2 profile data and cookies
            await shell.CoreWebView2.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.AllProfile);
            shell.CoreWebView2.CookieManager.DeleteAllCookies();

            // Remove user extensions (keeps AdBlock Shield)
            await WipeUserExtensionsAsync();

            // Reset prefs completely
            prefs.history.Clear();
            prefs.autofill.Clear();
            prefs.transfers.Clear();
            prefs.session.Clear();
            prefs.sessionTabs.Clear();
            prefs.groups.Clear();
            prefs.allowedSites.Clear();
            prefs.customBlockedDomains.Clear();
            prefs.customSelectors.Clear();
            prefs.totalBlocked = 0;
            prefs.options = null;
            prefs.translate = new TranslateConfig();
            prefs.shieldRevision = "";
            prefs.active = 0;
            prefs.blockAds = true;
            prefs.blockTrackers = true;
            prefs.blockAnnoyances = true;
            prefs.blockPopups = true;

            // Clear password vault and remove disk artifacts
            vault.Clear();
            string[] toDelete = [
                Path.Combine(profile, "vault.bin"),
                Path.Combine(profile, "vault.bin.tmp"),
                Wallpaper,
                Wallpaper + ".tmp",
                file,
                file + ".tmp"
            ];
            foreach (string f in toDelete)
            {
                try { if (File.Exists(f)) File.Delete(f); } catch (Exception) { }
            }

            // Fresh blank tab
            var fresh = new Tab(++next);
            tabs.Add(fresh);
            SelectTab(fresh);

            Send(new
            {
                wiped = true,
                prefs.history,
                vault = Array.Empty<object>(),
                wallpaper = false,
                translate = prefs.translate,
                groups = prefs.groups
            });
            PublishDownloads();
            _ = PublishExtensionsAsync();
            await ApplyShield();
            Notify("База данных браузера полностью удалена");
        }
        catch (Exception ex)
        {
            Notify("Ошибка очистки базы данных: " + ex.Message);
        }
    }

    void Maximize()
    {
        var monitor = Screen.FromControl(this);
        MaximizedBounds = new Rectangle(Point.Empty, monitor.WorkingArea.Size);
        WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
    }
    void Fullscreen(bool on)
    {
        if (on == full) return;
        full = on;
        if (on)
        {
            previous = WindowState;
            WindowState = FormWindowState.Normal;
            beforeFull = Bounds;
            Bounds = Screen.FromControl(this).Bounds;
            Send(new { full, site = selected.Url });
        }
        else
        {
            Bounds = beforeFull;
            WindowState = previous;
            Send(new { full });
        }
        Place();
    }

    int Px(int units) => (int)Math.Round(units * DeviceDpi / 96.0);
    int Edge => full || WindowState == FormWindowState.Maximized ? 0 : Px(4);
    bool placing;
    void Place()
    {
        if (WindowState == FormWindowState.Minimized || exiting) return;
        UpdateFrame();
        lastVisible = WindowState;
        var rect = ClientRectangle;
        rect.Inflate(-Edge, -Edge);
        shell.Bounds = rect;
        if(cover!=null)cover.Bounds=rect;
        if (!full) rect = Rectangle.FromLTRB(rect.Left + Px(left), rect.Top + Px(top),
            Math.Max(rect.Left + Px(left + 1), rect.Right - Px(right)), rect.Bottom);
        if (selected?.View is { } view && view.Bounds!=rect){
            // WebView2 resizing can pump messages. Reconcile any newer bounds after it returns.
            var applied=(left,top,right);
            placing=true;
            try{view.Bounds=rect;}finally{placing=false;}
            if(applied!=(left,top,right)&&!exiting)BeginInvoke(Place);
        }
    }

    protected override void WndProc(ref Message m)
    {
        base.WndProc(ref m);
        if (m.Msg != 0x84 || Edge == 0) return;
        var p = PointToClient(new Point(m.LParam.ToInt32()));
        bool l = p.X < Edge, r = p.X >= Width - Edge, u = p.Y < Edge, d = p.Y >= Height - Edge;
        if (l || r || u || d)
            m.Result = u ? (l ? 13 : r ? 14 : 12) : d ? (l ? 16 : r ? 17 : 15) : l ? 10 : 11;
    }
}
