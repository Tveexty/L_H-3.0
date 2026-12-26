using System.Buffers.Binary;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json;

namespace LumaClient;

internal sealed partial class ShellPackages
{
    // Same fixed paths and signed PE overlay as internal/system/desktop_program.go.
    const int ProgramLimit = 48 << 20;
    sealed record ProgramSpec(string Name, string File, string Minimum);
    static readonly Dictionary<string, ProgramSpec> Programs = LoadPrograms();
    readonly Dictionary<string, (DateTime Updated, long Size, string Version)> checkedFiles = new();

    static Dictionary<string, ProgramSpec> LoadPrograms()
    {
        using var doc = JsonDocument.Parse(ReadEmbeddedText("addons.json") ?? "[]");
        return doc.RootElement.EnumerateArray().ToDictionary(
            x => x.GetProperty("id").GetString()!,
            x => new ProgramSpec(x.GetProperty("name").GetString()!, x.GetProperty("exe").GetString()!,
                                 x.GetProperty("desktopVersion").GetString()!));
    }

    static string ProgramPath(string id, bool bundle = false) =>
        bundle ? Path.Combine(AppContext.BaseDirectory, "Apps", Programs[id].File)
               : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                              "Luma", "Programs", id, Programs[id].File);

    static byte[] ReadProgram(string path)
    {
        using var stream = File.OpenRead(path);
        if (stream.Length > ProgramLimit) throw new InvalidDataException("Превышен размер приложения");
        var data = new byte[stream.Length];
        stream.ReadExactly(data);
        return data;
    }

    string VerifyProgram(string id, byte[] data)
    {
        var invalid = new InvalidDataException("Некорректное приложение или подпись издателя");
        if (data.Length < 80 || data.Length > ProgramLimit || !data.AsSpan().StartsWith("MZ"u8) ||
            !data.AsSpan(^72..^64).SequenceEqual("LUMAEXE2"u8)) throw invalid;
        int size = BinaryPrimitives.ReadInt32LittleEndian(data.AsSpan(^76..^72));
        if (size < 1 || size > 1024 || size > data.Length - 78 ||
            !publisherKey.VerifyData(data.AsSpan(..^64), data.AsSpan(^64..), HashAlgorithmName.SHA256,
                DSASignatureFormat.IeeeP1363FixedFieldConcatenation)) throw invalid;
        using var doc = JsonDocument.Parse(data.AsMemory(data.Length - 76 - size, size));
        var meta = doc.RootElement;
        var version = meta.GetProperty("version").GetString() ?? "";
        if (meta.GetProperty("format").GetInt32()!=2 || meta.GetProperty("id").GetString()!=id ||
            !VersionPattern.IsMatch(version) || OlderVersion(version,Programs[id].Minimum)) throw invalid;
        return version;
    }

    string? ProgramVersion(string id, bool bundle)
    {
        var path=ProgramPath(id,bundle);
        var info=new FileInfo(path);
        if(!info.Exists)return null;
        if(checkedFiles.TryGetValue(path,out var old) && old.Updated==info.LastWriteTimeUtc && old.Size==info.Length)
            return old.Version;
        var version=VerifyProgram(id,ReadProgram(path));
        checkedFiles[path]=(info.LastWriteTimeUtc,info.Length,version);
        return version;
    }

    static void Shortcut(string id, bool install)
    {
        if (!OperatingSystem.IsWindows()) return;
        try
        {
            string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Luma");
            string link=Path.Combine(folder,Programs[id].Name+".lnk");
            if(!install) {File.Delete(link);return;}
            Directory.CreateDirectory(folder);
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")!)!;
            dynamic shortcut=shell.CreateShortcut(link);
            shortcut.TargetPath=ProgramPath(id);
            shortcut.WorkingDirectory=Path.GetDirectoryName(ProgramPath(id));
            shortcut.Save();
        }
        catch(Exception e){Debug.WriteLine(e.Message);}
    }

    object ProgramAction(string op,string id,JsonElement message)
    {
        var path=ProgramPath(id);
        if(op=="launch")
        {
            VerifyProgram(id,ReadProgram(path));
            Process.Start(new ProcessStartInfo(path){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(path)!});
            return new {ok=true};
        }
        if(op=="uninstall")
        {
            File.Delete(path);
            checkedFiles.Remove(path);
            Shortcut(id,false);
            return LocalUninstall(id);
        }
        var data=op=="install-local" ? ReadProgram(ProgramPath(id,true)) : message.GetProperty("data").GetBytesFromBase64();
        string version=VerifyProgram(id,data);
        string? installed=null;
        try {installed=ProgramVersion(id,false);}catch(InvalidDataException){}
        if(installed!=null && OlderVersion(version,installed))throw new InvalidOperationException("Уже установлена более новая версия");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        string tmp=path+"."+Guid.NewGuid().ToString("N")+".part";
        try
        {
            File.WriteAllBytes(tmp,data);
            File.Move(tmp,path,true);
        }
        finally { File.Delete(tmp); }
        checkedFiles.Remove(path);
        Shortcut(id,true);
        return new {ok=true,version};
    }
}
