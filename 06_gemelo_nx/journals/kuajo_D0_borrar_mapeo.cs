// Kuajo Automation · Etapa D0: borra el mapeo OPC DA (para rehacerlo con Signal Mapping) (RSLinx, topico KUAJO) de las 22 senales del gemelo
// Modo: sin argumentos = lee y registra las conexiones existentes, las borra y crea las 22 de nuevo.
using System;
using System.IO;
using System.Collections.Generic;
using NXOpen;

public class NXJournal
{
    static Session s = Session.GetSession();
    static Part wp;
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_D0.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    delegate void Paso();
    static void T(string what, Paso p) { try { p(); } catch (Exception e) { L("ERROR en " + what + ": " + e.Message); } }

    public static void Main(string[] args)
    {
        wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo etapa D0 " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo D mapeo");
        NXOpen.Mechatronics.PhysicsManager pm = wp.PhysicsManager;
        string fmt = null, cfg = "RSLinx OPC Server";

        T("leer existentes", delegate {
            foreach (NXOpen.Mechatronics.SignalMappingConnection c in pm.SignalMappingConnections.ToArray())
            {
                L("  conexion: " + c.JournalIdentifier);
                NXOpen.Mechatronics.SignalMappingConnectionBuilder b = pm.SignalMappingConnections.CreateConnectionBuilder(c);
                string ext = b.ExternalSignalName, sig = b.Signal == null ? "null" : b.Signal.JournalIdentifier;
                L("  existe: conn=" + b.ConnectionName + " ext=" + ext + " cfg=" + b.ConfigurationName + " tipo=" + b.ClientType + " signal=" + sig + " adapter=" + (b.Adapter == null ? "null" : b.Adapter.Name));
                if (b.ConfigurationName != null && b.ConfigurationName.Length > 0) cfg = b.ConfigurationName;
                if (fmt == null && ext != null && b.Signal != null)
                {
                    string[] parts = b.Signal.JournalIdentifier.Split(':');
                    if (parts.Length > 1 && ext.EndsWith(parts[1])) fmt = ext.Substring(0, ext.Length - parts[1].Length) + "{0}";
                }
                b.Destroy();
            }
        });
        fmt = "KUAJO.Online.{0}"; // nombre tal como lo guarda External Signal Configuration (RSLinx: topico.Online.tag)
        L("formato externo: " + fmt + "  configuracion: " + cfg);

        T("borrar existentes", delegate {
            List<NXObject> del = new List<NXObject>();
            foreach (NXOpen.Mechatronics.SignalMappingConnection c in pm.SignalMappingConnections.ToArray()) del.Add(c);
            if (del.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(del.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("conexiones borradas " + del.Count);
        });

        L("FIN etapa D0");
    }
}
