// Kuajo Automation · Etapa E: en External Signal Configuration (OPC DA, RSLinx) declara como Bool las 16 senales discretas
// (RSLinx publica los BOOL de Logix como Int y las formulas de los adaptadores de NX solo aceptan senales bool)
using System;
using System.IO;
using NXOpen;

public class NXJournal
{
    static Session s = Session.GetSession();
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_E.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }

    public static void Main(string[] args)
    {
        Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo etapa E " + wp.Leaf + Environment.NewLine);
        string[] discretas = { "M232", "M242", "XY232A", "XY232B", "XY232C", "XY234", "XY242A", "XY242B", "LV226", "XV232",
                               "YS232", "ZSC232", "YS234A", "YS234B", "YS242A", "YS242B" };
        // borra expresiones de pieza que quedaron con el nombre de una senal (de una prueba anterior): confunden a las formulas
        foreach (string nm in new string[] { "M232", "M242", "XY232A", "XY232B", "XY232C", "XY234", "XY242A", "XY242B", "LV226", "XV232", "SIM_WNOM", "SIM_WERR", "SIM_TT" })
        {
            try { Expression ex = (Expression)wp.Expressions.FindObject(nm); if (ex != null) { wp.Expressions.Delete(ex); L("expresion borrada " + nm); } } catch (Exception) { }
        }
        try
        {
            NXOpen.Mechatronics.ExternalSignalConfigurationObject[] objs = wp.PhysicsManager.ExternalSignalConfigurations.ToArray();
            L("configuraciones: " + objs.Length);
            NXOpen.Mechatronics.ExternalSignalConfigurationBuilder b = wp.PhysicsManager.ExternalSignalConfigurations.CreateExternalSignalConfigurationBuilder(objs.Length > 0 ? objs[0] : null);
            NXOpen.Mechatronics.OPCClientBuilder opc = b.OPCDAClient;
            string srv = "RSLinx OPC Server";
            foreach (NXOpen.Mechatronics.OPCClientBuilder.ServerInfo si in opc.GetServers()) { L("servidor: " + si.ProgID + " upd=" + si.UpdateTime); srv = si.ProgID; }
            NXOpen.Mechatronics.OPCClientBuilder.TagInfoEx[] tags;
            opc.GetServerTagsEx(srv, out tags);
            L("tags: " + tags.Length);
            int n = 0;
            for (int i = 0; i < tags.Length; i++)
            {
                string nm = tags[i].Name;
                string corto = nm.Substring(nm.LastIndexOf('.') + 1);
                if (Array.IndexOf(discretas, corto) >= 0)
                {
                    L("  " + nm + " " + tags[i].DataTypeName + " -> Bool");
                    tags[i].DataTypeName = "Bool"; n++;
                }
            }
            opc.SetServerTagsEx(srv, tags);
            b.Commit(); b.Destroy();
            L("tags cambiados a Bool: " + n);
            // verificacion
            NXOpen.Mechatronics.ExternalSignalConfigurationBuilder b2 = wp.PhysicsManager.ExternalSignalConfigurations.CreateExternalSignalConfigurationBuilder(wp.PhysicsManager.ExternalSignalConfigurations.ToArray()[0]);
            NXOpen.Mechatronics.OPCClientBuilder.TagInfoEx[] t2;
            b2.OPCDAClient.GetServerTagsEx(srv, out t2);
            foreach (NXOpen.Mechatronics.OPCClientBuilder.TagInfoEx t in t2) if (t.Name.EndsWith(".M232") || t.Name.EndsWith(".YS232")) L("  verificacion " + t.Name + " = " + t.DataTypeName);
            b2.Destroy();
        }
        catch (Exception e) { L("ERROR: " + e.Message); }
        L("FIN etapa E");
    }
}
