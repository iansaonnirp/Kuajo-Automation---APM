using System;
using System.IO;
using NXOpen;
public class NXJournal
{
    public static void Main(string[] args)
    {
        Session s = Session.GetSession(); Part wp = s.Parts.Work;
        string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_leer.txt";
        File.WriteAllText(LOG, "");
        foreach (NXOpen.Mechatronics.SignalAdapter a in wp.PhysicsManager.SignalAdapters.ToArray())
        {
            if (a.Name.StartsWith("SA_")) continue;
            NXOpen.Mechatronics.SignalAdapterBuilder b = wp.PhysicsManager.SignalAdapters.CreateSignalAdapterBuilder(a);
            foreach (NXOpen.Mechatronics.SignalAdapterBuilder.ParameterData p in b.GetParameterData())
                File.AppendAllText(LOG, a.Name + " | " + p.AliasName + " | " + (p.PhysicsObject != null ? p.PhysicsObject.Name : "") + " | " + p.PhysicsPropTag + Environment.NewLine);
            b.Destroy();
            Session.UndoMarkId m = s.SetUndoMark(Session.MarkVisibility.Invisible, "borrar");
            s.UpdateManager.AddObjectsToDeleteList(new NXObject[] { a }); s.UpdateManager.DoUpdate(m);
            File.AppendAllText(LOG, "borrado " + a.Name + Environment.NewLine);
        }
    }
}
