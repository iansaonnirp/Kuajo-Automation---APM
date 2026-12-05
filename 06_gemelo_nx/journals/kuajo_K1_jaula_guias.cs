// Kuajo · K1: (1) guías de botellas: la guía izquierda deja de chocar (la botella se trababa en su punta al pasar
//                de la banda X a la banda de subida); quedan como colisión solo la guía exterior y el tope final.
//              (2) jaula nueva de la celda U-242: se quita CEL_CERCO y se importa KUAJO_L1_JAULA_V3.step (CEL_JAULA).
using System;
using System.IO;
using System.Reflection;
using System.Collections.Generic;
using NXOpen;
using NXOpen.Assemblies;
public class NXJournal
{
    static Session s = Session.GetSession();
    static Part wp;
    static string DIR = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\";
    static string LOG = DIR + "log_K1.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    static Component C(string n) { return (Component)wp.ComponentAssembly.RootComponent.FindObject("COMPONENT " + n + " 1"); }
    static string F(double v) { return v.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture); }
    static Point Pt(double x, double y, double z) { return wp.Points.CreatePoint(new Point3d(x, y, z)); }
    static CoordinateSystem Csys(double x, double y, double z)
    {
        Matrix3x3 m = new Matrix3x3(); m.Xx = 1; m.Yy = 1; m.Zz = 1;
        return wp.CoordinateSystems.CreateCoordinateSystem(new Point3d(x, y, z), m, true);
    }
    static void CBBox(string comp, string name, double[] g, NXOpen.Mechatronics.CollisionMaterial mat)
    {
        NXOpen.Mechatronics.CollisionBodyBuilder b = wp.PhysicsManager.CollisionBodies.CreateCollisionBodyBuilder(null);
        b.Geometry.Add(C(comp));
        b.CollisionShape = NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Box;
        b.Orientation = Csys(g[0], g[1], g[2]);
        b.CenterPoint = Pt(g[0], g[1], g[2]);
        b.Length.SetFormula(F(g[3])); b.Width.SetFormula(F(g[4])); b.Height.SetFormula(F(g[5]));
        b.Category = 0;
        if (mat != null) b.CollisionMaterial = mat;
        b.Name = name;
        b.Commit(); b.Destroy(); L("CB ok " + name);
    }
    public static void Main(string[] args)
    {
        wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo K1 " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo K1");
        // ---------- 1. guías de botellas ----------
        try {
            NXOpen.Mechatronics.CollisionMaterial mat = null;
            foreach (NXOpen.Mechatronics.CollisionMaterial m in wp.PhysicsManager.CollisionMaterials.ToArray()) if (m.Name == "MAT_SIN_FRICCION") mat = m;
            L("material " + (mat == null ? "NO encontrado" : mat.Name));
            List<NXObject> d = new List<NXObject>();
            foreach (NXOpen.Mechatronics.CollisionBody o in wp.PhysicsManager.CollisionBodies.ToArray())
                if (o.Name == "CB_GUIAS_BOT" || o.Name == "CB_GUIA_EXT_BOT" || o.Name == "CB_TOPE_FIN_BOT") d.Add(o);
            if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("CB guias borrados: " + d.Count);
            CBBox("BOT_GUIAS", "CB_GUIA_EXT_BOT", new double[] { 2512.5, -1195, 950, 15, 1790, 100 }, mat);
            CBBox("BOT_GUIAS", "CB_TOPE_FIN_BOT", new double[] { 2440, -292.5, 950, 160, 15, 100 }, mat);
        } catch (Exception e) { L("ERROR guias: " + e.ToString()); }
        // ---------- 2. quitar CEL_CERCO ----------
        try {
            List<NXObject> del = new List<NXObject>();
            foreach (Component c in wp.ComponentAssembly.RootComponent.GetChildren())
                if (c.Name.ToUpper() == "CEL_CERCO" || c.Name.ToUpper() == "CEL_JAULA") { del.Add(c); L("quitar " + c.Name); }
            if (del.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(del.ToArray()); s.UpdateManager.DoUpdate(mark); }
        } catch (Exception e) { L("ERROR quitar cerco: " + e.ToString()); }
        // ---------- 3. importar la jaula nueva ----------
        try {
            string stp = DIR + @"fin_linea\v3\KUAJO_L1_JAULA_V3.step";
            object dex = s.DexManager;
            MethodInfo mi = dex.GetType().GetMethod("CreateStep214Importer");
            if (mi == null) mi = dex.GetType().GetMethod("CreateStepImporter");
            object imp = mi.Invoke(dex, null);
            L("importador " + imp.GetType().Name);
            foreach (PropertyInfo p in imp.GetType().GetProperties())
            {
                string v; try { object o = p.GetValue(imp, null); v = o == null ? "null" : o.ToString(); } catch { v = "?"; }
                L("  prop " + p.Name + " = " + v);
            }
            Action<string, object> SetP = delegate (string n, object val) {
                PropertyInfo p = imp.GetType().GetProperty(n);
                if (p == null) { L("  (sin " + n + ")"); return; }
                if (p.PropertyType.IsEnum && val is string) val = Enum.Parse(p.PropertyType, (string)val);
                p.SetValue(imp, val, null); L("  set " + n);
            };
            SetP("ImportTo", "WorkPart");
            SetP("InputFile", stp);
            SetP("FileOpenFlag", false);
            SetP("ProcessHoldFlag", true);
            object r = imp.GetType().GetMethod("Commit").Invoke(imp, null);
            imp.GetType().GetMethod("Destroy").Invoke(imp, null);
            L("import commit: " + (r == null ? "null" : r.ToString()));
        } catch (Exception e) { L("ERROR import: " + (e.InnerException != null ? e.InnerException.ToString() : e.ToString())); }
        try {
            foreach (Component c in wp.ComponentAssembly.RootComponent.GetChildren())
                if (c.Name.ToUpper().Contains("JAULA") || c.Name.ToUpper().Contains("CERCO")) L("componente " + c.Name);
        } catch (Exception e) { L("ERROR lista: " + e.Message); }
        L("FIN K1");
    }
}
