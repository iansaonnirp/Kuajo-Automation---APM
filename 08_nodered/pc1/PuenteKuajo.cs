using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Win32;
using Opc.Da;

public static class PuenteKuajo
{
    private const string Url = "opcda://localhost/RSLinx OPC Server/{A05BB6D5-2F8A-11D1-9BB0-080009D01446}";
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static readonly string DirectoryPath = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly HashSet<string> Pulses = new HashSet<string> {
        "HMI_Start", "HMI_Stop", "HMI_Reset", "HMI_Ack", "HMI_CargarLote", "HMI_LoteAck", "HMI_FallaPeso"
    };

    [STAThread]
    public static int Main(string[] args)
    {
        try
        {
            var rockwell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                "Rockwell Software", "RSLinx");
            Assembly.LoadFrom(Path.Combine(rockwell, "OpcNetApi.dll"));
            Assembly.LoadFrom(Path.Combine(rockwell, "OpcNetApi.Com.dll"));
            return Run(args.Length == 1 && args[0] == "--persistente");
        }
        catch (Exception error)
        {
            Console.WriteLine(Json.Serialize(new { ok = false, error = error.GetType().Name + ": " + error.Message }));
            return 1;
        }
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    private static int Run(bool persistent)
    {
        Server server = null;
        try
        {
            string line;
            while ((line = Console.ReadLine()) != null)
            {
                try
                {
                    var request = Json.Deserialize<Dictionary<string, object>>(line);
                    Console.WriteLine(Json.Serialize(Execute(request, ref server)));
                    if (!persistent) return 0;
                }
                catch (Exception error)
                {
                    if (server != null) { try { server.Dispose(); } catch { } server = null; }
                    Console.WriteLine(Json.Serialize(new { ok = false, error = error.GetType().Name + ": " + error.Message }));
                    if (!persistent) return 1;
                }
            }
            return 0;
        }
        finally { if (server != null) server.Dispose(); }
    }

    private static object Execute(Dictionary<string, object> request, ref Server server)
    {
        string topic = Convert.ToString(request["topic"], CultureInfo.InvariantCulture);
        if (!Regex.IsMatch(topic, @"\A[A-Za-z0-9_]{1,32}\z")) throw new ArgumentException("Tópico OPC inválido");
        string prefix = "[" + topic + "]";
        string operation = Convert.ToString(request["op"], CultureInfo.InvariantCulture);
        if (server == null)
        {
            server = new Server(new OpcCom.Factory(), new Opc.URL(Url));
            server.Connect();
        }
        if (operation == "read") return Read(server, prefix);
        if (operation != "write") throw new ArgumentException("Operación desconocida");
        if (!IsLocalEmulator(topic))
            throw new InvalidOperationException("El tópico OPC no apunta al chasis virtual local AB_VBP-1, ranura 2");
        foreach (var entry in (Dictionary<string, object>)request["values"])
        {
            if (!Writable(entry.Key, entry.Value)) throw new ArgumentException("Valor o tag no permitido: " + entry.Key);
            var result = server.Write(new[] { new ItemValue(prefix + entry.Key) { Value = entry.Value } })[0];
            if (!result.ResultID.Succeeded()) throw new InvalidOperationException(entry.Key + " " + result.ResultID);
        }
        return new { ok = true };
    }

    private static bool Writable(string tag, object value)
    {
        if (Pulses.Contains(tag)) return value is bool && (bool)value;
        if (tag == "HMI_Receta") return value is int && (int)value >= 1 && (int)value <= 3;
        return value is bool && (tag == "HMI_FallaTT" || tag == "RB_PickOk" || tag == "RB_CajaLlena");
    }

    private static bool IsLocalEmulator(string topic)
    {
        const string topicFolder = @"SOFTWARE\Rockwell Software\RSLinx\Project\Default\";
        using (var registry = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
        using (var config = registry.OpenSubKey(topicFolder + topic))
        {
            if (config == null) return false;
            var target = config.GetValue("Target") as string ?? "";
            var harmony = config.GetValue("HarmonyPath") as string ?? "";
            return target.StartsWith(@"RSLinx:!AB_VBP-1\A2:", StringComparison.OrdinalIgnoreCase)
                && harmony.Equals(Environment.MachineName + @"!AB_VBP-1\2", StringComparison.OrdinalIgnoreCase);
        }
    }

    private static object Read(Server server, string prefix)
    {
        var types = Json.Deserialize<Dictionary<string, string>>(File.ReadAllText(Path.Combine(DirectoryPath, "tags.json")));
        var tags = new List<string>(types.Keys);
        var items = tags.ConvertAll(tag => new Item { ItemName = prefix + tag, MaxAge = 0, MaxAgeSpecified = true });
        var values = new Dictionary<string, object>();
        var errors = new Dictionary<string, string>();
        var results = server.Read(items.ToArray());
        for (int i = 0; i < tags.Count; i++)
        {
            string tag = tags[i];
            var result = results[i];
            if (!result.ResultID.Succeeded() || ((int)result.Quality.QualityBits & 192) != 192 || result.Value == null)
            {
                errors[tag] = result.ResultID + " / " + result.Quality;
                continue;
            }
            try
            {
                if (types[tag] == "BOOL") values[tag] = Convert.ToBoolean(result.Value, CultureInfo.InvariantCulture);
                else if (types[tag] == "DINT") values[tag] = Convert.ToInt32(result.Value, CultureInfo.InvariantCulture);
                else
                {
                    var analog = Convert.ToDouble(result.Value, CultureInfo.InvariantCulture);
                    if (Double.IsNaN(analog) || Double.IsInfinity(analog)) throw new FormatException("REAL no finito");
                    values[tag] = analog;
                }
            }
            catch (Exception error) { errors[tag] = error.Message; }
        }
        return new { ok = true, values, errors };
    }
}
