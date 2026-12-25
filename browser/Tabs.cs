using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LumaBrowser;

sealed partial class Browser
{
    static bool Web(string? value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var u) && (u.Scheme is "http" or "https")
        && u.Host.Length > 0 && u.UserInfo.Length == 0 && u.Host != "ui.luma.invalid";

    bool syncQueued, focusNew;
    void Sync()
    {
        if (exiting || !ready || syncQueued) return;
        syncQueued = true;
        BeginInvoke(FlushTabs);
    }

    // Merge related WebView events without querying background controllers over COM.
    void FlushTabs()
    {
        if (!syncQueued || exiting || IsDisposed) return;
        syncQueued = false;
        var title = selected.Title.Length > 0 ? selected.Title + " — Luma Browser" : "Luma Browser";
        if (Program.Incognito) title = "Инкогнито · Luma Browser";
        if (Text != title) Text = title;
        Send(new {
            tabs = tabs.Select(t => new { id = t.Id, title = t.Title, url = t.Url, busy = t.Busy,
                audio = t.Audio, muted = t.Muted, asleep = t.Asleep, parked = t.Parked, keep = t.Keep,
                groupId = t.GroupId, blocked = t.BlockedCount, translated = t.Translated, translatedTo = t.TranslatedTo }),
            groups = prefs.groups,
            id = selected.Id, back = selected.Back, forward = selected.Forward,
            zoom = selected.Zoom, reopen = closed.Count > 0, focusNew,
            siteBlocked = selected.BlockedCount, totalBlocked = prefs.totalBlocked
        });
        focusNew = false;
    }

    void NewTab(string url = "", bool background = false, string groupId = "")
    {
        string gid = groupId.Length > 0 && prefs.groups.Any(g => g.id == groupId) ? groupId : "";
        var t = new Tab(++next) { Url = url, GroupId = gid };
        tabs.Add(t);
        if (!background) SelectTab(t);
        else { Sync(); Dirty(); }
        if (url == "" && !background) focusNew = true;
    }

    void DuplicateTab(Tab src)
    {
        var t = new Tab(++next) { Url = src.Url, Title = src.Title, GroupId = src.GroupId };
        int idx = tabs.IndexOf(src);
        tabs.Insert(idx >= 0 ? idx + 1 : tabs.Count, t);
        SelectTab(t);
    }

    string CreateGroup(string name, string color, int? tabId = null)
    {
        string id = "g-" + Guid.NewGuid().ToString("N")[..8];
        string cleanName = string.IsNullOrWhiteSpace(name) ? "Папка" : name.Trim();
        if (cleanName.Length > 36) cleanName = cleanName[..36];
        string cleanColor = System.Text.RegularExpressions.Regex.IsMatch(color ?? "", "^#[0-9a-fA-F]{6}$") ? color! : "#5ea8ff";
        prefs.groups.Add(new TabGroup { id = id, name = cleanName, color = cleanColor, collapsed = false });
        if (tabId.HasValue && tabs.Find(t => t.Id == tabId.Value) is { } targetTab)
            targetTab.GroupId = id;
        Sync(); Dirty();
        return id;
    }

    void UpdateGroup(string id, string? name, string? color)
    {
        var g = prefs.groups.Find(x => x.id == id);
        if (g == null) return;
        if (name != null)
        {
            string clean = name.Trim();
            if (clean.Length > 0) g.name = clean[..Math.Min(clean.Length, 36)];
        }
        if (color != null && System.Text.RegularExpressions.Regex.IsMatch(color, "^#[0-9a-fA-F]{6}$"))
            g.color = color;
        Sync(); Dirty();
    }

    void ToggleGroup(string id)
    {
        var g = prefs.groups.Find(x => x.id == id);
        if (g == null) return;
        g.collapsed = !g.collapsed;
        Sync(); Dirty();
    }

    void DeleteGroup(string id, bool closeTabs)
    {
        var g = prefs.groups.Find(x => x.id == id);
        if (g == null) return;
        if (closeTabs)
        {
            var members = tabs.Where(t => t.GroupId == id).ToList();
            foreach (var m in members) CloseTab(m);
        }
        else
        {
            foreach (var t in tabs.Where(t => t.GroupId == id)) t.GroupId = "";
        }
        prefs.groups.Remove(g);
        Sync(); Dirty();
    }

    void SetTabGroup(Tab t, string groupId)
    {
        if (groupId.Length > 0 && !prefs.groups.Any(g => g.id == groupId)) return;
        t.GroupId = groupId;
        Sync(); Dirty();
    }

    void MoveTab(Tab src, int? targetId, string position, string? groupId)
    {
        if (groupId != null)
        {
            if (groupId.Length > 0 && !prefs.groups.Any(g => g.id == groupId)) return;
            src.GroupId = groupId;
        }
        if (targetId.HasValue && tabs.Find(t => t.Id == targetId.Value) is Tab dst && dst != src)
        {
            tabs.Remove(src);
            int idx = tabs.IndexOf(dst);
            int insertAt = position == "after" ? idx + 1 : idx;
            tabs.Insert(Math.Clamp(insertAt, 0, tabs.Count), src);
        }
        else if (groupId != null)
        {
            tabs.Remove(src);
            int lastInGroup = groupId.Length > 0 ? tabs.FindLastIndex(t => t.GroupId == groupId) : -1;
            if (lastInGroup >= 0) tabs.Insert(lastInGroup + 1, src);
            else tabs.Add(src);
        }
        Sync(); Dirty();
    }

    void MoveTabStep(Tab src, int delta, bool sameGroupOnly)
    {
        if (delta == 0 || tabs.Count < 2) return;
        if (sameGroupOnly)
        {
            var peers = tabs.Where(t => t.GroupId == src.GroupId).ToList();
            int pos = peers.IndexOf(src);
            int targetPos = pos + Math.Sign(delta);
            if (pos < 0 || targetPos < 0 || targetPos >= peers.Count) return;
            var neighbor = peers[targetPos];
            MoveTab(src, neighbor.Id, delta > 0 ? "after" : "before", null);
        }
        else
        {
            int idx = tabs.IndexOf(src);
            int nextIdx = Math.Clamp(idx + Math.Sign(delta), 0, tabs.Count - 1);
            if (idx < 0 || nextIdx == idx) return;
            tabs.RemoveAt(idx);
            tabs.Insert(nextIdx, src);
            Sync(); Dirty();
        }
    }

    void SelectTab(Tab t)
    {
        focusNew = false;
        if (zapperActive && zapperTab != t) StopZapper();
        if (selected != null && selected != t)
        {
            if (full) Fullscreen(false);
            if (selected.View != null) selected.View.Hide();
            selected.Inactive = DateTime.UtcNow;
        }
        selected = t;
        t.CanDrop = false;
        if (t.View != null)
        {
            Place();
            if (t.Asleep) { t.View.CoreWebView2?.Resume(); t.Asleep = false; }
            t.View.Show(); t.View.BringToFront(); cover?.BringToFront(); t.View.Focus();
        }
        else if (t.Url != "")
        {
            if(t.Parked){t.RestoreUrl = t.Url; t.Parked = false;}
            Navigate(t, t.Url);
        }
        else if (!shell.ContainsFocus) shell.Focus();
        Sync(); Dirty();
    }

    void CloseTab(Tab t)
    {
        if (zapperTab == t) StopZapper();
        int i = tabs.IndexOf(t);
        if (i < 0) return;
        if (t.Url != "")
        {
            if (closed.Count >= 30) { var keep = closed.Take(29).Reverse().ToArray(); closed.Clear(); foreach (var url in keep) closed.Push(url); }
            closed.Push((t.Url,t.GroupId,i));
        }
        tabs.RemoveAt(i);
        if (tabs.Count == 0) NewTab();
        else if (selected == t) SelectTab(tabs[Math.Min(i, tabs.Count - 1)]);
        t.View?.Dispose();
        t.View = null;
        Sync(); Dirty();
    }

    void Reopen()
    {
        if (!closed.TryPop(out var entry)) return;
        var group = prefs.groups.Any(g => g.id == entry.groupId) ? entry.groupId : "";
        var t = new Tab(++next) { Url = entry.url, GroupId = group };
        tabs.Insert(Math.Min(entry.index, tabs.Count), t);
        SelectTab(t);
        Dirty();
    }

    async void Navigate(Tab t, string url)
    {
        if (!Web(url)) { Notify("Введите адрес сайта с http или https"); return; }
        if (!string.Equals(HostOf(t.Url), HostOf(url), StringComparison.OrdinalIgnoreCase))
            t.BlockedCount = 0;
        t.Translated = false; t.TranslatedTo = "";
        t.Url = url;
        t.Busy = true;
        Sync();
        if (t.View != null)
        {
            if (t.View.CoreWebView2 is { } core) { core.Resume(); core.Navigate(url); t.View.Focus(); }
            return;
        }
        var view = new WebView2 { DefaultBackgroundColor = BackColor, Visible = false };
        t.View = view;
        Controls.Add(view);
        Place();
        view.BringToFront();
        cover?.BringToFront();
        view.Visible = t == selected;
        try
        {
            // Draw the shell during filter setup, but keep sites behind the filter.
            await startupFilter.Task;
            if(exiting||view.IsDisposed)return;
            await InitializeView(view);
            if (exiting || view.IsDisposed) return;
            var page = view.CoreWebView2;
            TrackTabState(t,page);
            TrackTabShield(t,page);
            page.DownloadStarting += OnDownload;
            page.Settings.IsWebMessageEnabled = page.Settings.AreHostObjectsAllowed = false;
            page.Settings.IsStatusBarEnabled = true;
            view.AllowExternalDrop = false;
            BindKeys(view);
            page.NewWindowRequested += (_, e) => {
                e.Handled = true;
                string destination = e.Uri;
                if ((e.IsUserInitiated || !prefs.blockPopups) && Web(destination)) BeginInvoke(() => NewTab(destination, false, t.GroupId));
                else if (selected == t) Notify("Всплывающее окно заблокировано");
            };
            page.LaunchingExternalUriScheme += (_, e) => e.Cancel = true;
            page.NavigationStarting += (_, e) => {
                if (!Web(e.Uri)) { e.Cancel = true; if (selected == t) Notify("Этот тип ссылки не поддерживается"); return; }
                if (!string.Equals(HostOf(t.Url), HostOf(e.Uri), StringComparison.OrdinalIgnoreCase))
                    t.BlockedCount = 0;
                t.Translated = false; t.TranslatedTo = "";
                t.CanDrop = false;
                t.Busy = true; Sync();
            };
            page.SourceChanged += (_, _) => {
                var source = page.Source;
                if (Web(source)) { t.Url = source; Sync(); Dirty(); }
            };
            page.DocumentTitleChanged += (_, _) => {
                string s = page.DocumentTitle;
                s = s[..Math.Min(s.Length, 200)];
                if (s == t.Title) return;
                t.Title = s;
                if (!titleTimer.Enabled) titleTimer.Start();
            };
            page.HistoryChanged += (_, _) => {
                t.Back = page.CanGoBack; t.Forward = page.CanGoForward;
                if (selected == t) Sync();
            };
            page.NavigationCompleted += (_, e) => {
                t.Busy = false;
                var previousUrl = t.RestoreUrl;
                t.RestoreUrl = "";
                if (e.IsSuccess && previousUrl == page.Source && t.ScrollY > 0)
                    _ = page.ExecuteScriptAsync("window.scrollTo(0," + t.ScrollY + ")");
                Sync();
                if (e.IsSuccess && Web(t.Url))
                {
                    _ = InjectCustomSelectorsAsync(t);
                    _ = AutoTranslateIfNeededAsync(t);
                    if (!Program.Incognito && previousUrl != t.Url && prefs.On("remember", true))
                    {
                        prefs.history.RemoveAll(v => v.url == t.Url);
                        prefs.history.Insert(0, new(t.Url, t.Title, DateTime.Now));
                        if (prefs.history.Count > 400) prefs.history.RemoveAt(400);
                        Dirty();
                        Send(new { visit = prefs.history[0] });
                    }
                }
            };
            page.IsDocumentPlayingAudioChanged += (_, _) => { t.Audio = page.IsDocumentPlayingAudio; Sync(); };
            page.FaviconChanged += async (_, _) => {
                string source = page.Source;
                try
                {
                    using var stream = await page.GetFaviconAsync(CoreWebView2FaviconImageFormat.Png);
                    if (view.IsDisposed || exiting || source != page.Source) return;
                    string image = "";
                    if (stream != null && stream.Length is > 0 and <= 65536)
                    {
                        using var data = new MemoryStream();
                        stream.CopyTo(data);
                        image = Convert.ToBase64String(data.ToArray());
                    }
                    Send(new { favicon = t.Id, image, source });
                }
                catch (Exception ex) when (ex is InvalidOperationException or IOException or NotSupportedException or System.Runtime.InteropServices.COMException) { }
            };
            page.IsMutedChanged += (_, _) => { t.Muted = page.IsMuted; Sync(); };
            page.ContainsFullScreenElementChanged += (_, _) => {
                if (selected == t) Fullscreen(page.ContainsFullScreenElement);
            };
            view.ZoomFactorChanged += (_, _) => { t.Zoom = view.ZoomFactor; if (selected == t) Sync(); };
            page.ProcessFailed += (_, e) => {
                if (exiting || view.IsDisposed) return;
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Notify("Страница остановлена. Обновите вкладку.");
            };
            if(t.Zoom!=1)view.ZoomFactor=t.Zoom;
            page.IsMuted=t.Muted;
            page.Navigate(t.Url);
            if (selected == t) view.Focus();
        }
        catch (Exception ex)
        {
            if (exiting || view.IsDisposed) return;
            view.Dispose(); t.View = null; t.Url = ""; t.Busy = false;
            Sync(); Notify(ex.Message);
        }
    }

    void BindKeys(WebView2 view)
    {
        view.PreviewKeyDown += (_, e) => { if (e.Control && e.KeyCode == Keys.Tab) e.IsInputKey = true; };
        view.KeyDown += (_, e) => {
            cover?.Skip();
            var key = e.KeyData;
            var ctrl = Keys.Control;
            Action? work = key switch {
                Keys.Control | Keys.Shift | Keys.N => Program.OpenPrivateWindow,
                Keys.Control | Keys.T => () => NewTab(),
                Keys.Control | Keys.W or Keys.F4 | Keys.Control => () => CloseTab(selected),
                Keys.Control | Keys.Shift | Keys.T => Reopen,
                Keys.Control | Keys.Tab or Keys.Control | Keys.PageDown => () => Cycle(1),
                Keys.Control | Keys.Shift | Keys.Tab or Keys.Control | Keys.PageUp => () => Cycle(-1),
                Keys.Control | Keys.Shift | Keys.Up or Keys.Control | Keys.Shift | Keys.PageUp => () => MoveTabStep(selected, -1, false),
                Keys.Control | Keys.Shift | Keys.Down or Keys.Control | Keys.Shift | Keys.PageDown => () => MoveTabStep(selected, 1, false),
                Keys.Control | Keys.L or Keys.Alt | Keys.D or Keys.F6 => () => Ui("address"),
                Keys.Control | Keys.H => () => Ui("history"),
                Keys.Control | Keys.Shift | Keys.O => () => Ui("bookmarks"),
                Keys.Control | Keys.D => () => Ui("bookmark"),
                Keys.Control | Keys.J => () => Ui("downloads"),
                Keys.Control | Keys.Shift | Keys.P => () => Ui("passwords"),
                Keys.Control | Keys.Shift | Keys.B => () => Ui("toggleVerticalTabs"),
                Keys.Control | Keys.Shift | Keys.F => () => Ui("groups"),
                Keys.Control | Keys.Shift | Keys.E => () => Ui("extensions"),
                Keys.Control | Keys.Shift | Keys.L => () => _ = TranslateSelectionAsync(selected),
                Keys.Control | Keys.Oemcomma => () => Ui("settings"),
                Keys.Control | Keys.Shift | Keys.G => () => Ui("game"),
                Keys.F11 => () => Fullscreen(!full),
                Keys.Escape when full => () => Fullscreen(false),
                Keys.Alt | Keys.Home => () => NewTab(),
                _ => null
            };
            if (e.Modifiers == ctrl && e.KeyCode is >= Keys.D1 and <= Keys.D9)
            {
                int index = e.KeyCode == Keys.D9 ? tabs.Count - 1 : e.KeyCode - Keys.D1;
                if (index < tabs.Count) work = () => SelectTab(tabs[index]);
            }
            if (work == null) return;
            e.Handled = e.SuppressKeyPress = true;
            BeginInvoke(work);
        };
    }

    void Cycle(int step) => SelectTab(tabs[(tabs.IndexOf(selected) + step + tabs.Count) % tabs.Count]);
    void Ui(string action)
    {
        if (full) Fullscreen(false);
        shell.Focus();
        // A shortcut may arrive before the queued selection change reaches the shell.
        if (syncQueued) FlushTabs();
        Send(new { action });
    }
}
