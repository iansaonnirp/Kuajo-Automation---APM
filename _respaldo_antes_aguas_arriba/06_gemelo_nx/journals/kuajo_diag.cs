// Diagnostico: lista todas las colecciones de PhysicsManager y las expresiones de la pieza
using System;
using System.IO;
using System.Reflection;
using NXOpen;

public class NXJournal
{
    public static void Main(string[] args)
    {
        Session s = Session.GetSession();
        Part wp = s.Parts.Work;
        string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_diag.txt";
        File.WriteAllText(LOG, "diag " + wp.Leaf + Environment.NewLine);
        object pm = wp.PhysicsManager;
        foreach (PropertyInfo p in pm.GetType().GetProperties())
        {
            try
            {
                object col = p.GetValue(pm, null);
                if (col == null) continue;
                MethodInfo ta = col.GetType().GetMethod("ToArray", Type.EmptyTypes);
                if (ta == null) continue;
                Array arr = (Array)ta.Invoke(col, null);
                if (arr.Length == 0) continue;
                string n = "";
                foreach (object o in arr) { try { n += ((NXObject)o).JournalIdentifier + " | "; } catch (Exception) { n += "? | "; } }
                File.AppendAllText(LOG, p.Name + " (" + arr.Length + "): " + n + Environment.NewLine);
            }
            catch (Exception e) { File.AppendAllText(LOG, p.Name + " ERR " + e.Message + Environment.NewLine); }
        }
        File.AppendAllText(LOG, "--- expresiones ---" + Environment.NewLine);
        foreach (Expression e in wp.Expressions.ToArray())
            File.AppendAllText(LOG, e.Name + " [" + e.Type + "] = " + e.RightHandSide + Environment.NewLine);
    }
}
