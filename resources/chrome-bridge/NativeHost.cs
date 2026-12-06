using System;
using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Threading.Tasks;
class NativeHost {
  static JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 65536, RecursionLimit = 12 };
  static string Mac(string secret, string value) { using (var h = new HMACSHA256(Encoding.UTF8.GetBytes(secret))) return BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(value))).Replace("-", "").ToLowerInvariant(); }
  static bool Same(string a, string b) { if (a == null || b == null || a.Length != b.Length) return false; int diff=0; for(int i=0;i<a.Length;i++) diff |= a[i]^b[i]; return diff==0; }
  static string Line(Stream input) { var bytes = new List<byte>(); int b; while ((b = input.ReadByte()) != -1) { if (b == 10) return Encoding.UTF8.GetString(bytes.ToArray()); if (bytes.Count >= 32768) throw new Exception(); bytes.Add((byte)b); } throw new Exception(); }
  static void Reply(object value) { byte[] data=Encoding.UTF8.GetBytes(Json.Serialize(value)); using(var output=Console.OpenStandardOutput()) { byte[] length=BitConverter.GetBytes(data.Length); output.Write(length,0,4); output.Write(data,0,data.Length); output.Flush(); } }
  static void Main(string[] args) {
    try {
      string folder=AppDomain.CurrentDomain.BaseDirectory;
      var config=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(folder,"native-config.json")));
      string origin="chrome-extension://"+(string)config["extensionId"]+"/";
      if(args.Length<1 || args[0]!=origin) { Reply(new { ok=false, code="origin_denied" }); return; }
      var input=new BinaryReader(Console.OpenStandardInput()); uint size=input.ReadUInt32();
      if(size==0 || size>16384) throw new Exception();
      byte[] bytes=input.ReadBytes((int)size); if(bytes.Length!=size) throw new Exception();
      string payload=Encoding.UTF8.GetString(bytes);
      string secret=File.ReadAllText(Path.Combine(folder,"bridge.key")).Trim();
      using(var pipe=new NamedPipeClientStream(".",(string)config["pipeName"],PipeDirection.InOut,PipeOptions.Asynchronous)) {
        pipe.Connect(1000);
        var handshakeTask=Task.Run(()=>Line(pipe)); if(!handshakeTask.Wait(3000)) throw new Exception();
        var handshake=Json.Deserialize<Dictionary<string,object>>(handshakeTask.Result);
        string nonce=(string)handshake["nonce"];
        if(!Same(Mac(secret,"server\n"+nonce),(string)handshake["mac"])) throw new Exception();
        string envelope=Json.Serialize(new { payload=payload, mac=Mac(secret,"client\n"+nonce+"\n"+payload) });
        byte[] request=Encoding.UTF8.GetBytes(envelope+"\n"); pipe.Write(request,0,request.Length); pipe.Flush();
        var answer=Task.Run(()=>Line(pipe)); if(!answer.Wait(90000)) throw new Exception();
        Reply(Json.DeserializeObject(answer.Result));
      }
    } catch { try { Reply(new { ok=false, code="app_unavailable", message="Откройте WaveCloud и проверьте связь с помощником." }); } catch {} }
  }
}
