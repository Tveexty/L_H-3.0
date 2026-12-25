using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Reflection;
using System.Text.Json;

namespace LumaClient;

internal sealed class Client : Form
{
    const string ClientOrigin = "https://client.luma.invalid/";
    readonly WebView2 view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(9,13,24) };
    readonly object config;
    readonly string app;
    readonly Action<JsonElement>? receive;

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
                    "windows.json" => "application/json", "index.html" => "text/html", "dusk.jpg" => "image/jpeg", "app.js" or "ui.js" => "text/javascript", "style.css" => "text/css", _ => ""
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
            core.WebMessageReceived += async (_,e) => {
                if (e.Source != ClientOrigin || app != "store") return;
                var message = JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson);
                if (message.ValueKind != JsonValueKind.Object || !message.TryGetProperty("ticket", out var ticket)
                    || ticket.ValueKind != JsonValueKind.Number || !ticket.TryGetInt32(out var ticketNumber)) return;
                var result = await packages.Execute(message);
                if (!IsDisposed && !view.IsDisposed && core.Source == ClientOrigin)
                    core.PostWebMessageAsJson(JsonSerializer.Serialize(result));
#else
            core.WebMessageReceived += (_,e) => {
                if (e.Source == ClientOrigin) receive?.Invoke(JsonSerializer.Deserialize<JsonElement>(e.WebMessageAsJson));
#endif
            };
            core.DOMContentLoaded += async (_,_) => {
                if (core.Source == ClientOrigin) await core.ExecuteScriptAsync("window.boot("+JsonSerializer.Serialize(config)+")");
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
