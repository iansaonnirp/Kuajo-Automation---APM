// Kuajo · K3: guías de botellas separadas. La colisión Box/Mesh de BOT_GUIAS envolvía las tres guías como un bloque
// macizo en la esquina (X 2345..2520, Y -2090..-285): la botella se trababa y el sensor YS242C quedaba siempre activo.
// Se borra BOT_GUIAS con sus Collision Bodies, se importan BOT_GUIA_EXT / BOT_GUIA_INT / BOT_TOPE_FIN y
// solo la guía exterior y el tope final llevan Collision Body (material sin fricción).
using System;
using System.IO;
using System.Collections.Generic;
using NXOpen;
using NXOpen.Assemblies;
public class NXJournal
{
    static Session s = Session.GetSession();
    static Part wp;
    static string DIR = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\";
    static string LOG = DIR + "log_K3.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    static Component C(string n)
    {
        foreach (Component c in wp.ComponentAssembly.RootComponent.GetChildren()) if (c.Name.ToUpper() == n) return c;
        return null;
    }
    public static void Main(string[] args)
    {
        wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo K3 " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo K3");
        NXOpen.Mechatronics.CollisionMaterial mat = null;
        foreach (NXOpen.Mechatronics.CollisionMaterial m in wp.PhysicsManager.CollisionMaterials.ToArray()) if (m.Name == "MAT_SIN_FRICCION") mat = m;
        // 1. borrar CBs de guías y el componente BOT_GUIAS
        try {
            List<NXObject> d = new List<NXObject>();
            foreach (NXOpen.Mechatronics.CollisionBody o in wp.PhysicsManager.CollisionBodies.ToArray())
                if (o.Name == "CB_GUIAS_BOT" || o.Name == "CB_GUIA_EXT_BOT" || o.Name == "CB_TOPE_FIN_BOT") d.Add(o);
            if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("CB borrados " + d.Count);
            List<NXObject> dc = new List<NXObject>();
            foreach (string n in new string[] { "BOT_GUIAS", "BOT_GUIA_EXT", "BOT_GUIA_INT", "BOT_TOPE_FIN" }) { Component c = C(n); if (c != null) dc.Add(c); }
            if (dc.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(dc.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("componentes borrados " + dc.Count);
        } catch (Exception e) { L("ERROR borrar: " + e.ToString()); }
        // 2. importar las guías separadas
        try {
            Step214Importer imp = s.DexManager.CreateStep214Importer();
            string def = Path.Combine(s.GetEnvironmentVariableValue("UGII_BASE_DIR"), @"step214ug\step214ug.def");
            if (File.Exists(def)) imp.SettingsFile = def;
            imp.ObjectTypes.Curves = true; imp.ObjectTypes.Surfaces = true; imp.ObjectTypes.Solids = true;
            imp.ImportTo = Step214Importer.ImportToOption.WorkPart;
            imp.InputFile = DIR + @"fin_linea\v3\KUAJO_L1_GUIAS_V3.step";
            imp.OutputFile = DIR + "KUAJO_L1_GUIAS_V3.prt";
            imp.FileOpenFlag = false; imp.ProcessHoldFlag = true;
            imp.Commit(); imp.Destroy();
            L("import ok");
        } catch (Exception e) { L("ERROR import: " + e.ToString()); }
        // 3. Collision Bodies (Box ajustado a cada pieza)
        foreach (string[] p in new string[][] { new string[] { "BOT_GUIA_EXT", "CB_GUIA_EXT_BOT" }, new string[] { "BOT_TOPE_FIN", "CB_TOPE_FIN_BOT" } })
        {
            try {
                Component c = C(p[0]);
                if (c == null) { L("no esta " + p[0]); continue; }
                NXOpen.Mechatronics.CollisionBodyBuilder b = wp.PhysicsManager.CollisionBodies.CreateCollisionBodyBuilder(null);
                b.Geometry.Add(c);
                b.CollisionShape = NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Box;
                b.Category = 0;
                if (mat != null) b.CollisionMaterial = mat;
                b.Name = p[1];
                b.Commit(); b.Destroy(); L("CB ok " + p[1]);
            } catch (Exception e) { L("ERROR CB " + p[1] + ": " + e.ToString()); }
        }
        foreach (Component c in wp.ComponentAssembly.RootComponent.GetChildren())
            if (c.Name.ToUpper().StartsWith("BOT_GUIA") || c.Name.ToUpper() == "BOT_TOPE_FIN") L("componente " + c.Name);
        L("FIN K3");
    }
}
