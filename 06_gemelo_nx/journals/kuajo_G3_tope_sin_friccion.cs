// Kuajo · G3: material sin fricción para el tope lateral y las guías de botellas
// (al retirarse, el tope arrastraba la botella hacia un lado y la dejaba trabada contra su cara).
using System;
using System.IO;
using System.Reflection;
using NXOpen;
public class NXJournal
{
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_G3.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    public static void Main(string[] args)
    {
        Session s = Session.GetSession(); Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo G3 " + wp.Leaf + Environment.NewLine);
        NXOpen.Mechatronics.CollisionMaterial mat = null;
        try {
            object col = wp.PhysicsManager.CollisionMaterials;
            MethodInfo mi = col.GetType().GetMethod("CreateCollisionMaterialBuilder");
            object b = mi.Invoke(col, new object[] { null });
            foreach (PropertyInfo p in b.GetType().GetProperties())
            {
                string v = "";
                try {
                    object val = p.GetValue(b, null);
                    if (val is Expression)
                    {
                        Expression e = (Expression)val;
                        if (p.Name.IndexOf("Friction") >= 0 || p.Name.IndexOf("Restitution") >= 0) { e.SetFormula(p.Name.IndexOf("Restitution") >= 0 ? "0" : "0.01"); }
                        v = e.RightHandSide;
                    }
                    else v = val == null ? "null" : val.ToString();
                } catch (Exception ex) { v = "?" + ex.Message; }
                L("  prop " + p.Name + " = " + v);
            }
            PropertyInfo pn = b.GetType().GetProperty("Name"); if (pn != null) pn.SetValue(b, "MAT_SIN_FRICCION", null);
            mat = (NXOpen.Mechatronics.CollisionMaterial)b.GetType().GetMethod("Commit").Invoke(b, null);
            b.GetType().GetMethod("Destroy").Invoke(b, null);
            L("material creado " + mat.Name);
        } catch (Exception e) { L("ERROR material: " + (e.InnerException != null ? e.InnerException.Message : e.Message)); return; }
        foreach (string n in new string[] { "CB_TOPE_BOT", "CB_GUIAS_BOT" })
        {
            try {
                NXOpen.Mechatronics.CollisionBody cb = null;
                foreach (NXOpen.Mechatronics.CollisionBody o in wp.PhysicsManager.CollisionBodies.ToArray()) if (o.Name == n) cb = o;
                NXOpen.Mechatronics.CollisionBodyBuilder bb = wp.PhysicsManager.CollisionBodies.CreateCollisionBodyBuilder(cb);
                bb.CollisionMaterial = mat;
                bb.Commit(); bb.Destroy(); L(n + " con material sin friccion");
            } catch (Exception e) { L("ERROR " + n + ": " + e.Message); }
        }
        L("FIN G3");
    }
}
