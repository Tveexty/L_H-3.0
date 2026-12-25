using Microsoft.Win32;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace LumaBrowser;

internal static class DefaultBrowser
{
    const string ProgId = "LumaBrowserHTML";
    const string AppKeyName = "LumaBrowser";

    [DllImport("shell32.dll")]
    static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

    public static bool IsDefault()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice");
            var current = key?.GetValue("ProgId") as string;
            return string.Equals(current, ProgId, StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return false;
        }
    }

    public static (bool ok, string message) RegisterAndOpenSettings()
    {
        try
        {
            var exe = Environment.ProcessPath ?? Application.ExecutablePath;
            if (string.IsNullOrWhiteSpace(exe))
                return (false, "Не удалось определить путь к LumaBrowser.exe");

            using (var prog = Registry.CurrentUser.CreateSubKey($@"Software\Classes\{ProgId}"))
            {
                prog.SetValue("", "Luma Browser HTML Document");
                prog.SetValue("URL Protocol", "");
                using var app = prog.CreateSubKey("Application");
                app.SetValue("ApplicationName", "Luma Browser");
                app.SetValue("ApplicationDescription", "Быстрый браузер Luma OS с Luma Shield и Luma ID SSO");
                app.SetValue("ApplicationIcon", $"\"{exe}\",0");
                using var ico = prog.CreateSubKey("DefaultIcon");
                ico.SetValue("", $"\"{exe}\",0");
                using var cmd = prog.CreateSubKey(@"shell\open\command");
                cmd.SetValue("", $"\"{exe}\" \"%1\"");
            }

            var capPath = $@"Software\Clients\StartMenuInternet\{AppKeyName}";
            using (var startMenu = Registry.CurrentUser.CreateSubKey(capPath))
            {
                startMenu.SetValue("", "Luma Browser");
                using var ico = startMenu.CreateSubKey("DefaultIcon");
                ico.SetValue("", $"\"{exe}\",0");
                using var cmd = startMenu.CreateSubKey(@"shell\open\command");
                cmd.SetValue("", $"\"{exe}\"");
                using var cap = startMenu.CreateSubKey("Capabilities");
                cap.SetValue("ApplicationName", "Luma Browser");
                cap.SetValue("ApplicationDescription", "Браузер экосистемы Luma OS");
                cap.SetValue("ApplicationIcon", $"\"{exe}\",0");
                using var urls = cap.CreateSubKey("URLAssociations");
                urls.SetValue("http", ProgId);
                urls.SetValue("https", ProgId);
                using var files = cap.CreateSubKey("FileAssociations");
                foreach (var ext in new[] { ".htm", ".html", ".shtml", ".xht", ".xhtml", ".svg", ".webp", ".pdf" })
                    files.SetValue(ext, ProgId);
            }

            using (var regApps = Registry.CurrentUser.CreateSubKey(@"Software\RegisteredApplications"))
            {
                regApps.SetValue(AppKeyName, $@"{capPath}\Capabilities");
            }

            SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero);

            try
            {
                Process.Start(new ProcessStartInfo($"ms-settings:defaultapps?registeredAppUser={AppKeyName}")
                {
                    UseShellExecute = true
                });
            }
            catch
            {
                Process.Start(new ProcessStartInfo("ms-settings:defaultapps")
                {
                    UseShellExecute = true
                });
            }
            return (true, "Выберите Luma Browser в открывшихся параметрах Windows");
        }
        catch (Exception ex)
        {
            return (false, "Не удалось зарегистрировать браузер: " + ex.Message);
        }
    }
}
