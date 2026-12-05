// Kuajo · G4: el tope de botellas queda solo visual (se borra CB_TOPE_BOT).
// La botella se detiene porque la banda M-233 para con YS-233; así no queda trabada contra el tope al retirarse.
using System;
using System.IO;
using System.Collections.Generic;
using NXOpen;
public class NXJournal
{
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_G4.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    public static void Main(string[] args)
    {
        Session s = Session.GetSession(); Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo G4 " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo G4");
        List<NXObject> d = new List<NXObject>();
        foreach (NXOpen.Mechatronics.CollisionBody o in wp.PhysicsManager.CollisionBodies.ToArray()) if (o.Name == "CB_TOPE_BOT") d.Add(o);
        if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
        L("CB_TOPE_BOT borrado: " + d.Count);
    }
}
