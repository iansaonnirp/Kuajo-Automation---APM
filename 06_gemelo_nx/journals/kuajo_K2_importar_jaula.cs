// Kuajo · K2: importa KUAJO_L1_JAULA_V3.step (componente CEL_JAULA) en la pieza de trabajo
using System;
using System.IO;
using NXOpen;
using NXOpen.Assemblies;
public class NXJournal
{
    static string DIR = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\";
    static string LOG = DIR + "log_K2.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    public static void Main(string[] args)
    {
        Session s = Session.GetSession(); Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo K2 " + wp.Leaf + Environment.NewLine);
        try {
            Step214Importer imp = s.DexManager.CreateStep214Importer();
            string bas = s.GetEnvironmentVariableValue("UGII_BASE_DIR");
            string def = Path.Combine(bas, @"step214ug\step214ug.def");
            if (!File.Exists(def)) def = Path.Combine(bas, @"translators\step214\step214ug.def");
            L("def " + def + " existe=" + File.Exists(def));
            if (File.Exists(def)) imp.SettingsFile = def;
            imp.ObjectTypes.Curves = true; imp.ObjectTypes.Surfaces = true; imp.ObjectTypes.Solids = true;
            imp.ObjectTypes.PmiData = false;
            imp.ImportTo = Step214Importer.ImportToOption.WorkPart;
            imp.InputFile = DIR + @"fin_linea\v3\KUAJO_L1_JAULA_V3.step";
            imp.OutputFile = DIR + "KUAJO_L1_JAULA_V3.prt";
            imp.FileOpenFlag = false;
            imp.ProcessHoldFlag = true;
            NXObject r = imp.Commit();
            imp.Destroy();
            L("import ok " + (r == null ? "null" : r.ToString()));
        } catch (Exception e) { L("ERROR import: " + e.ToString()); }
        foreach (Component c in wp.ComponentAssembly.RootComponent.GetChildren())
            if (c.Name.ToUpper().Contains("JAULA")) L("componente " + c.Name);
        L("FIN K2");
    }
}
