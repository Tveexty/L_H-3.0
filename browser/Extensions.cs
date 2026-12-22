using Microsoft.Web.WebView2.Core;
using System.IO.Compression;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LumaBrowser;

sealed partial class Browser
{
    string ExtensionsRoot => Path.Combine(profile, "Extensions");
    string ExtensionPathsFile => Path.Combine(ExtensionsRoot, "paths.json");

    Dictionary<string, string> LoadExtensionPaths()
    {
        try
        {
            if (File.Exists(ExtensionPathsFile))
                return JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(ExtensionPathsFile)) ?? new();
        }
        catch (Exception) { }
        return new();
    }

    void SaveExtensionPaths(Dictionary<string, string> map)
    {
        try
        {
            Directory.CreateDirectory(ExtensionsRoot);
            File.WriteAllText(ExtensionPathsFile, JsonSerializer.Serialize(map));
        }
        catch (Exception) { }
    }

    async Task PublishExtensionsAsync()
    {
        if (exiting || shell.CoreWebView2 == null) return;
        try
        {
            var list = await shell.CoreWebView2.Profile.GetBrowserExtensionsAsync();
            var userList = list
                .Where(e => e.Name != ShieldName)
                .Select(e => new { id = e.Id, name = e.Name, enabled = e.IsEnabled })
                .ToList();
            Send(new { extensions = userList });
        }
        catch (Exception ex)
        {
            Send(new { extensions = Array.Empty<object>(), extensionsError = ex.Message });
        }
    }

    static string SanitizeFolderName(string name)
    {
        string clean = Regex.Replace(name, @"[^a-zA-Z0-9_-]+", "-").Trim('-');
        return clean.Length > 0 ? clean[..Math.Min(clean.Length, 32)] : "ext";
    }

    static void CopyDirectoryRecursive(string sourceDir, string targetDir)
    {
        Directory.CreateDirectory(targetDir);
        foreach (string file in Directory.EnumerateFiles(sourceDir))
        {
            string dest = Path.Combine(targetDir, Path.GetFileName(file));
            File.Copy(file, dest, true);
        }
        foreach (string dir in Directory.EnumerateDirectories(sourceDir))
        {
            if ((File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0) continue;
            string dest = Path.Combine(targetDir, Path.GetFileName(dir));
            CopyDirectoryRecursive(dir, dest);
        }
    }

    static string? FindManifestDirectory(string root)
    {
        if (File.Exists(Path.Combine(root, "manifest.json"))) return root;
        foreach (string sub in Directory.EnumerateDirectories(root))
        {
            if (File.Exists(Path.Combine(sub, "manifest.json"))) return sub;
        }
        return null;
    }

    static byte[] StripCrxHeader(byte[] bytes)
    {
        if (bytes.Length >= 16 && bytes[0] == 'C' && bytes[1] == 'r' && bytes[2] == '2' && bytes[3] == '4')
        {
            uint version = BitConverter.ToUInt32(bytes, 4);
            if (version == 2)
            {
                uint pubLen = BitConverter.ToUInt32(bytes, 8);
                uint sigLen = BitConverter.ToUInt32(bytes, 12);
                long offset = 16L + pubLen + sigLen;
                if (offset > 0 && offset < bytes.Length) return bytes[(int)offset..];
            }
            else if (version == 3)
            {
                uint headerLen = BitConverter.ToUInt32(bytes, 8);
                long offset = 12L + headerLen;
                if (offset > 0 && offset < bytes.Length) return bytes[(int)offset..];
            }
            throw new InvalidDataException("Неподдерживаемый формат заголовка CRX");
        }
        return bytes;
    }

    static void ExtractZipSafely(Stream zipStream, string targetDir)
    {
        Directory.CreateDirectory(targetDir);
        string fullRoot = Path.GetFullPath(targetDir).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        using var archive = new ZipArchive(zipStream, ZipArchiveMode.Read, leaveOpen: false);
        foreach (var entry in archive.Entries)
        {
            if (string.IsNullOrEmpty(entry.Name)) continue; // directory entry
            string dest = Path.GetFullPath(Path.Combine(fullRoot, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
            if (!dest.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Архив содержит небезопасный путь: " + entry.FullName);
            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            using var src = entry.Open();
            using var dst = File.Create(dest);
            src.CopyTo(dst);
        }
    }

    async Task InstallExtensionFromFolderAsync(string sourceFolder)
    {
        if (!File.Exists(Path.Combine(sourceFolder, "manifest.json")))
        {
            Notify("В выбранной папке отсутствует manifest.json");
            return;
        }
        string destFolder = Path.Combine(ExtensionsRoot, SanitizeFolderName(Path.GetFileName(sourceFolder)) + "-" + Guid.NewGuid().ToString("N")[..8]);
        await Task.Run(() => CopyDirectoryRecursive(sourceFolder, destFolder));
        if (exiting) return;
        try
        {
            var ext = await shell.CoreWebView2.Profile.AddBrowserExtensionAsync(destFolder);
            var map = LoadExtensionPaths();
            map[ext.Id] = destFolder;
            SaveExtensionPaths(map);
            Notify("Расширение установлено: " + ext.Name);
            await PublishExtensionsAsync();
        }
        catch (Exception ex)
        {
            try { Directory.Delete(destFolder, true); } catch (Exception) { }
            Notify("Ошибка установки расширения: " + ex.Message);
        }
    }

    async Task InstallExtensionFromArchiveAsync(string archivePath)
    {
        string tempDir = Path.Combine(ExtensionsRoot, "_tmp_" + Guid.NewGuid().ToString("N")[..8]);
        try
        {
            await Task.Run(() =>
            {
                byte[] raw = File.ReadAllBytes(archivePath);
                if (raw.Length > 100 * 1024 * 1024) throw new InvalidDataException("Архив больше 100 МБ");
                byte[] zipBytes = StripCrxHeader(raw);
                using var ms = new MemoryStream(zipBytes);
                ExtractZipSafely(ms, tempDir);
            });
            string? manifestDir = FindManifestDirectory(tempDir);
            if (manifestDir == null)
            {
                try { Directory.Delete(tempDir, true); } catch (Exception) { }
                Notify("В архиве не найден manifest.json");
                return;
            }
            string finalDir = Path.Combine(ExtensionsRoot,
                SanitizeFolderName(Path.GetFileNameWithoutExtension(archivePath)) + "-" + Guid.NewGuid().ToString("N")[..8]);
            if (manifestDir == tempDir)
            {
                Directory.Move(tempDir, finalDir);
            }
            else
            {
                Directory.Move(manifestDir, finalDir);
                try { Directory.Delete(tempDir, true); } catch (Exception) { }
            }
            var ext = await shell.CoreWebView2.Profile.AddBrowserExtensionAsync(finalDir);
            var map = LoadExtensionPaths();
            map[ext.Id] = finalDir;
            SaveExtensionPaths(map);
            Notify("Расширение установлено: " + ext.Name);
            await PublishExtensionsAsync();
        }
        catch (Exception ex)
        {
            try { if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true); } catch (Exception) { }
            Notify("Не удалось установить архив: " + ex.Message);
        }
    }

    async void PickExtensionFolder()
    {
        using var dlg = new FolderBrowserDialog
        {
            Description = "Выберите папку распакованного расширения (с manifest.json)",
            UseDescriptionForTitle = true
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        await InstallExtensionFromFolderAsync(dlg.SelectedPath);
    }

    async void PickExtensionArchive()
    {
        using var dlg = new OpenFileDialog
        {
            Title = "Установить расширение (.zip или .crx)",
            Filter = "Пакеты расширений (*.zip;*.crx)|*.zip;*.crx|Все файлы|*.*"
        };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        await InstallExtensionFromArchiveAsync(dlg.FileName);
    }

    async Task ToggleExtensionAsync(string id)
    {
        try
        {
            var list = await shell.CoreWebView2.Profile.GetBrowserExtensionsAsync();
            var ext = list.FirstOrDefault(e => e.Id == id && e.Name != ShieldName);
            if (ext == null) return;
            await ext.EnableAsync(!ext.IsEnabled);
            await PublishExtensionsAsync();
        }
        catch (Exception ex) { Notify("Ошибка переключения: " + ex.Message); }
    }

    async Task RemoveExtensionAsync(string id)
    {
        try
        {
            var list = await shell.CoreWebView2.Profile.GetBrowserExtensionsAsync();
            var ext = list.FirstOrDefault(e => e.Id == id && e.Name != ShieldName);
            if (ext == null) return;
            string name = ext.Name;
            await ext.RemoveAsync();
            var map = LoadExtensionPaths();
            if (map.TryGetValue(id, out string? folder))
            {
                map.Remove(id);
                SaveExtensionPaths(map);
                try { if (Directory.Exists(folder)) Directory.Delete(folder, true); } catch (Exception) { }
            }
            Notify("Расширение удалено: " + name);
            await PublishExtensionsAsync();
        }
        catch (Exception ex) { Notify("Ошибка удаления: " + ex.Message); }
    }

    async Task WipeUserExtensionsAsync()
    {
        try
        {
            var list = await shell.CoreWebView2.Profile.GetBrowserExtensionsAsync();
            foreach (var ext in list.Where(e => e.Name != ShieldName))
            {
                try { await ext.RemoveAsync(); } catch (Exception) { }
            }
            if (Directory.Exists(ExtensionsRoot))
            {
                try { Directory.Delete(ExtensionsRoot, true); } catch (Exception) { }
            }
        }
        catch (Exception) { }
    }
}
