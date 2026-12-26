using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
namespace LumaBrowser;

sealed partial class Browser
{
    static readonly HttpClient AccountApi = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
    {
        Timeout = TimeSpan.FromSeconds(10),
        MaxResponseContentBufferSize = 512 * 1024
    };
    long lastProfileRefresh = -60000;

    async Task RefreshProfileAsync()
    {
        if (Program.Incognito || Environment.TickCount64 - lastProfileRefresh < 15000) return;
        lastProfileRefresh = Environment.TickCount64;
        try
        {
            const string origin = "https://account.luma-os.download";
            var stamp = LumaClient.LumaSso.LastWriteUtc();
            if (LumaClient.LumaSso.ReadRawJson() is not JsonElement session ||
                session.GetProperty("server").GetString() != origin ||
                !session.TryGetProperty("token", out var bearer) || string.IsNullOrEmpty(bearer.GetString())) return;
            using var request = new HttpRequestMessage(HttpMethod.Post, origin + "/v1/me");
            request.Headers.Authorization = new("Bearer", bearer.GetString());
            request.Content = new StringContent("{}", Encoding.UTF8, "application/json");
            using var response = await AccountApi.SendAsync(request);
            bool signedOut = response.StatusCode == System.Net.HttpStatusCode.Unauthorized;
            if (!response.IsSuccessStatusCode && !signedOut) return;
            var profile = signedOut ? (JsonElement?)null :
                JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync());
            if (IsDisposed || exiting || LumaClient.LumaSso.LastWriteUtc()!=stamp) return;
            if (profile is JsonElement p && session.TryGetProperty("profile", out var old) &&
                old.ValueKind==JsonValueKind.Object && new[]{"id","name","avatar","avatar_image","email"}.All(
                    key=>old.TryGetProperty(key,out var prev) && prev.GetString()==p.GetProperty(key).GetString())) return;
            LumaClient.LumaSso.SaveRawJson(JsonSerializer.Serialize(new {
                server=origin, token=signedOut ? "" : bearer.GetString(), signedOut,
                updatedAt=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(), profile
            }));
            PushAccountProfile();
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            // Leave the cached profile available offline.
        }
    }

    async Task OpenCloud(JsonElement arg)
    {
        if (Program.Incognito) return;
        var original = selected;
        string text = "";
        if (Web(original.Url) && original.View?.CoreWebView2 is { } web)
        {
            try
            {
                var raw = await web.ExecuteScriptAsync("document.body?.innerText.slice(0,200000) || ''");
                text = JsonSerializer.Deserialize<string>(raw) ?? "";
            }
            catch { /* Some document types have no text representation. */ }
        }
        if (IsDisposed || selected != original) return;
        var snapshot = new {
            url = original.Url,
            bookmarks = arg.GetProperty("bookmarks"),
            article = new { title=original.Title, text },
            history = prefs.history.Take(250).Select(v=>new {v.url,v.title,time=new DateTimeOffset(v.date).ToUnixTimeMilliseconds()}),
            tabs = tabs.Where(t=>Web(t.Url)).Take(50).Select(t=>new {url=t.Url,title=t.Title,group=prefs.groups.Find(g=>g.id==t.GroupId)?.name??""})
        };
        var client = new LumaClient.Client("browser", JsonSerializer.SerializeToElement(snapshot), result => {
            if (result.TryGetProperty("open", out var address) && Web(address.GetString())) NewTab(address.GetString()!);
            if (result.TryGetProperty("bookmarks", out var marks)) Send(new { cloudBookmarks = marks });
            if (result.TryGetProperty("history", out var history))
            {
                foreach(var v in history.EnumerateArray().Take(250))
                {
                    var url=v.GetProperty("url").GetString()??"";
                    if(!Web(url)||prefs.history.Any(i=>i.url==url))continue;
                    if(!v.GetProperty("time").TryGetInt64(out long time)||time<0||time>253402300799999)continue;
                    prefs.history.Add(new Visit(url,v.GetProperty("title").GetString()??url,DateTimeOffset.FromUnixTimeMilliseconds(time).UtcDateTime));
                }
                prefs.history=prefs.history.OrderByDescending(v=>v.date).Take(500).ToList();
                Dirty(); Send(new {prefs.history});
            }
            if(result.TryGetProperty("restoreTabs",out var group))
            {
                foreach(var t in group.EnumerateArray().Take(50))
                {
                    var url=t.GetProperty("url").GetString()??"";
                    if(!Web(url))continue;
                    var name=t.GetProperty("group").GetString()??"";
                    var gid="";
                    if(name.Length>0){
                        var entry=prefs.groups.Find(g=>g.name==name);
                        if(entry==null){entry=new TabGroup{id=Guid.NewGuid().ToString("N"),name=name};prefs.groups.Add(entry);}
                        gid=entry.id;
                    }
                    NewTab(url,true,gid);
                }
                Dirty();Send(new {groups=prefs.groups});
            }
        });
        client.VaultRequest=SyncPasswords;
        client.SsoChanged+=PushAccountProfile;
        client.Show(this);
    }

    // The password list and passphrase stay in the native process.
    async Task<object?> SyncPasswords(JsonElement message)
    {
        if(Program.Incognito)return null;
        bool save=message.GetProperty("vaultSync").GetString()=="vaultPut";
        using var dialog=new Form{Text=save?"Создать защищённую копию":"Объединить пароли с этим ПК",
            Width=470,Height=260,StartPosition=FormStartPosition.CenterParent,MaximizeBox=false,MinimizeBox=false};
        var phrase=new TextBox{Left=18,Top=78,Width=416,UseSystemPasswordChar=true,MaxLength=256};
        var repeat=new TextBox{Left=18,Top=112,Width=416,UseSystemPasswordChar=true,PlaceholderText="Повторите фразу",Visible=save};
        var submit=new Button{Left=240,Top=156,Width=194,Height=32,Text=save?"Зашифровать":"Получить пароли",DialogResult=DialogResult.OK};
        dialog.Controls.AddRange([new Label{Left=18,Top=14,Width=415,Height=60,Text=save?
            "Введите отдельную фразу от 12 символов дважды. Без неё расшифровать копию невозможно.":
            "Введите фразу от защищённой копии. Существующие пароли останутся на ПК."},phrase,repeat,submit]);
        dialog.AcceptButton=submit;
        if(dialog.ShowDialog()!=DialogResult.OK)return null;
        if(phrase.Text.Length<12||save&&phrase.Text!=repeat.Text){MessageBox.Show("Проверьте длину и совпадение фраз");return null;}
        var envelope=message.GetProperty("envelope");
        byte[] salt=save?RandomNumberGenerator.GetBytes(16):envelope.GetProperty("salt").GetBytesFromBase64();
        byte[] iv=save?RandomNumberGenerator.GetBytes(12):envelope.GetProperty("iv").GetBytesFromBase64();
        var secret=Encoding.UTF8.GetBytes(phrase.Text);
        phrase.Clear();repeat.Clear();
        var key=await Task.Run(()=>Rfc2898DeriveBytes.Pbkdf2(secret,salt,600000,HashAlgorithmName.SHA256,32));
        CryptographicOperations.ZeroMemory(secret);
        using var aes=new AesGcm(key,16);
        CryptographicOperations.ZeroMemory(key);
        if(save){
            byte[] plain=JsonSerializer.SerializeToUtf8Bytes(vault.Where(v=>v.password.Length>0));
            try{
                if(plain.Length>330000)throw new InvalidDataException();
                byte[] cipher=new byte[plain.Length+16];
                aes.Encrypt(iv,plain,cipher.AsSpan(0,plain.Length),cipher.AsSpan(plain.Length));
                return new {v=1,salt,iv,cipher};
            }finally{CryptographicOperations.ZeroMemory(plain);}
        }
        var data=envelope.GetProperty("cipher").GetBytesFromBase64();
        byte[] decoded=new byte[data.Length-16];
        try{
            aes.Decrypt(iv,data.AsSpan(0,decoded.Length),data.AsSpan(decoded.Length),decoded);
            var imported=JsonSerializer.Deserialize<List<VaultEntry>>(decoded)??[];
            var next=new List<VaultEntry>(vault);
            foreach(var v in imported.Where(v=>!string.IsNullOrEmpty(v.password))){
                if(next.Any(i=>i.url==v.url&&i.username==v.username&&i.password==v.password))continue;
                next.Add(v with {id=Guid.NewGuid().ToString("N")});
            }
            if(next.Count>5000)throw new InvalidDataException();
            PasswordVault.Save(profile,next);
            var added=next.Count-vault.Count;
            vault.Clear();vault.AddRange(next);SendVaultList();
            MessageBox.Show("Добавлено паролей · "+added);
        }finally{CryptographicOperations.ZeroMemory(decoded);}
        return null;
    }
}
