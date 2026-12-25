using System.Net.Http;
using System.Net.Http.Json;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace LumaClient;

// Keep the kernel session in native code. Web content can request only Store operations.
internal sealed class ShellPackages : IDisposable
{
    readonly HttpClient client = new(new HttpClientHandler { AllowAutoRedirect = false, UseProxy = false })
    {
        BaseAddress = new Uri("http://127.0.0.1:49216/"),
        Timeout = TimeSpan.FromSeconds(8),
        MaxResponseContentBufferSize = 1024 * 1024
    };
    public void Dispose() => client.Dispose();

    public async Task<object> Execute(JsonElement message)
    {
        int ticket = message.GetProperty("ticket").GetInt32();
        try
        {
            var op = message.GetProperty("operation").GetString();
            var id = message.GetProperty("id").GetString() ?? "";
            if (!Regex.IsMatch(id, "^[a-z0-9_]{0,64}$")) throw new InvalidDataException();
            bool browser = id == "browser";
            string path = browser ? "api/kernel/browser/standalone" : "api/kernel/store/";
            if (op != "apps" && op != "install" && op != "launch" && op != "uninstall")
                throw new InvalidDataException();
            if (!browser) path += op + "?id=" + id;
            using var request = new HttpRequestMessage(op == "apps" ? HttpMethod.Get : HttpMethod.Post, path);
            if (op != "apps")
            {
                using var session = await client.GetAsync("/");
                session.EnsureSuccessStatusCode();
                if (browser)
                    request.Content = JsonContent.Create(new { action = op });
                else if (op == "install")
                {
                    var data = message.GetProperty("data").GetBytesFromBase64();
                    if (data.Length > 2 * 1024 * 1024) throw new InvalidDataException();
                    request.Content = new ByteArrayContent(data);
                    request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
                }
            }
            using var response = await client.SendAsync(request);
            var result = await response.Content.ReadAsStringAsync();
            if (response.IsSuccessStatusCode)
                return new {ticket, result = JsonSerializer.Deserialize<JsonElement>(result)};
            if (response.StatusCode == System.Net.HttpStatusCode.BadRequest && result.Length < 250)
                return new {ticket, error = result};
            return new {ticket, error = "Операция недоступна. Проверьте версию Luma OS."};
        }
        catch (Exception)
        {
            return new {ticket, error = "Запустите Luma OS 2.2.2 или новее и повторите попытку."};
        }
    }
}
