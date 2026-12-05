// Kuajo · H0: quita del ensamble los componentes FL_* (versión solo visual) y los que se reemplazan (CERCO_CELDA, MOTOR_M232)
using System;
using System.IO;
using System.Collections.Generic;
using NXOpen;
using NXOpen.Assemblies;
public class NXJournal
{
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_H0.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    public static void Main(string[] args)
    {
        Session s = Session.GetSession(); Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo H0 " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo H0");
        List<NXObject> del = new List<NXObject>();
        foreach (Component c in wp.ComponentAssembly.RootComponent.GetChildren())
        {
            string n = c.Name.ToUpper();
            if (n.StartsWith("FL_") || n == "CERCO_CELDA" || n == "MOTOR_M232") { del.Add(c); L("quitar " + n); }
        }
        if (del.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(del.ToArray()); s.UpdateManager.DoUpdate(mark); }
        L("FIN H0, quitados " + del.Count);
    }
}
