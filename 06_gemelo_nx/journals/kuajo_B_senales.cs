// Kuajo Automation · Etapa B: senales y adaptadores del gemelo (22 senales)
using System;
using System.IO;
using System.Collections.Generic;
using NXOpen;

public class NXJournal
{
    static Session s = Session.GetSession();
    static Part wp;
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_B.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }

    class Par { public string alias; public NXObject obj; public int tag; public string formula; public Par(string a, NXObject o, int t, string f) { alias = a; obj = o; tag = t; formula = f; } }
    class Sig { public string name; public bool input; public bool dbl; public string formula; public string unit; public Sig(string n, bool i, bool d, string f) { name = n; input = i; dbl = d; formula = f; } }

    static void Adapter(string name, List<Par> pars, List<Sig> sigs)
    {
        NXOpen.Mechatronics.SignalAdapterBuilder b = wp.PhysicsManager.SignalAdapters.CreateSignalAdapterBuilder(null);
        b.Name = name;
        NXOpen.Mechatronics.SignalAdapterBuilder.ParameterData[] pd = new NXOpen.Mechatronics.SignalAdapterBuilder.ParameterData[pars.Count];
        for (int i = 0; i < pars.Count; i++)
        {
            pd[i].AliasName = pars[i].alias;
            pd[i].PhysicsObject = pars[i].obj;
            pd[i].PhysicsPropTag = pars[i].tag;
            pd[i].AssignedFormula = null;
            pd[i].Formula = pars[i].formula;
            pd[i].Comment = "";
        }
        b.SetParameterData(pd);
        NXOpen.Mechatronics.GenericSignal[] gs = new NXOpen.Mechatronics.GenericSignal[sigs.Count];
        int id = 1000;
        for (int i = 0; i < sigs.Count; i++)
        {
            NXOpen.Mechatronics.GenericSignal g = wp.PhysicsManager.NewSignal();
            g.SlotType = NXOpen.Mechatronics.GenericSignal.SlotTypes.None;
            g.AdapterName = "";
            g.Name = sigs[i].name;
            g.PhysicsObject = null;
            g.PropertyIndex = -1;
            g.IOType = sigs[i].input ? NXOpen.Mechatronics.GenericSignal.IOTypes.Input : NXOpen.Mechatronics.GenericSignal.IOTypes.Output;
            if (sigs[i].dbl) { g.DataType = NXOpen.Mechatronics.GenericSignal.DataTypes.Double; g.ExternalDataType = NXOpen.Mechatronics.GenericSignal.ExternalDataTypes.Real; g.DoubleValue = 0; }
            else { g.DataType = NXOpen.Mechatronics.GenericSignal.DataTypes.Int; g.ExternalDataType = NXOpen.Mechatronics.GenericSignal.ExternalDataTypes.Int; g.IntegerValue = 0; } // RSLinx publica los BOOL de Logix como Int (0/1)
            g.BoolExpression = null; g.IntegerExpression = null; g.DoubleExpression = null; g.StringExpression = null; g.ArrayExpression = null;
            g.Address = ""; g.Comment = ""; g.ConnectionName = ""; g.ExternalSignalName = ""; g.Unit = null;
            if (sigs[i].unit != null) g.Unit = wp.UnitCollection.FindObject(sigs[i].unit);
            id++; g.SignalId = id;
            g.AssignedFormula = null;
            g.FormulaText = sigs[i].formula == null ? "" : sigs[i].formula;
            gs[i] = g;
        }
        b.SetSignals(gs);
        foreach (NXOpen.Mechatronics.GenericSignal g in gs) g.Dispose();
        b.MaxSignalId = id;
        b.Commit();
        b.Destroy();
        L("Adaptador ok " + name + " (" + pars.Count + " parametros, " + sigs.Count + " senales)");
    }
    static void Directa(string name, NXObject obj)
    {
        NXOpen.Mechatronics.SignalBuilder b = wp.PhysicsManager.Signals.CreateSignalBuilder(null);
        NXOpen.Mechatronics.GenericSignal g = wp.PhysicsManager.NewSignal();
        g.SlotType = NXOpen.Mechatronics.GenericSignal.SlotTypes.None;
        g.AdapterName = "";
        g.Name = name;
        g.PhysicsObject = obj;
        g.PropertyIndex = 1000;
        g.IOType = NXOpen.Mechatronics.GenericSignal.IOTypes.Input;
        g.DataType = NXOpen.Mechatronics.GenericSignal.DataTypes.Bool;
        g.ExternalDataType = NXOpen.Mechatronics.GenericSignal.ExternalDataTypes.Bool;
        g.BoolValue = false;
        Expression e = null; string usado = "";
        foreach (string mn in new string[] { "CreateSystemExpressionWithType", "CreateWithType", "CreateExpression" })
        {
            System.Reflection.MethodInfo mi = typeof(ExpressionCollection).GetMethod(mn, new Type[] { typeof(string), typeof(string) });
            if (mi == null) continue;
            try { e = (Expression)mi.Invoke(wp.Expressions, new object[] { "Boolean", "false" }); usado = mn; break; } catch (Exception ex) { L("  " + mn + " fallo: " + (ex.InnerException != null ? ex.InnerException.Message : ex.Message)); }
        }
        L("  expresion booleana con " + usado);
        g.BoolExpression = e;
        g.Address = ""; g.Comment = ""; g.ConnectionName = ""; g.ExternalSignalName = "";
        g.FormulaText = "";
        b.SetSignal(g);
        b.Name = name;
        g.Dispose();
        b.Commit();
        b.Destroy();
        L("Senal directa ok " + name);
    }
    static Dictionary<string, NXObject> idx = new Dictionary<string, NXObject>();
    static void Indexar(NXOpen.Mechatronics.PhysicsManager pm)
    {
        List<NXObject> all = new List<NXObject>();
        foreach (NXObject o in pm.TransportSurfaces.ToArray()) all.Add(o);
        foreach (NXObject o in pm.PositionControls.ToArray()) all.Add(o);
        foreach (NXObject o in pm.SpeedControls.ToArray()) all.Add(o);
        foreach (NXObject o in pm.PositionSensors.ToArray()) all.Add(o);
        foreach (NXObject o in pm.CollisionSensors.ToArray()) all.Add(o);
        foreach (NXObject o in pm.ObjectSources.ToArray()) all.Add(o);
        foreach (NXObject o in pm.ObjectSinks.ToArray()) all.Add(o);
        foreach (NXObject o in all) { idx[o.Name] = o; }
        L("objetos de fisica: " + string.Join(", ", new List<string>(idx.Keys).ToArray()));
    }
    static NXObject N(string n) { if (!idx.ContainsKey(n)) { L("FALTA " + n); throw new Exception("falta " + n); } return idx[n]; }
    delegate void Paso();
    static void T(string what, Paso p) { try { p(); } catch (Exception e) { L("ERROR en " + what + ": " + e.Message); } }

    public static void Main(string[] args)
    {
        wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo etapa B " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo B senales");
        NXOpen.Mechatronics.PhysicsManager pm = wp.PhysicsManager;
        Indexar(pm);

        T("limpieza", delegate {
            List<NXObject> del = new List<NXObject>();
            foreach (NXOpen.Mechatronics.SignalAdapter a in pm.SignalAdapters.ToArray()) del.Add(a);
            foreach (NXOpen.Mechatronics.Signal a in pm.Signals.ToArray()) del.Add(a);
            if (del.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(del.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("adaptadores borrados " + del.Count);
            // formulas de adaptador que quedan huerfanas al borrar un adaptador: NX las sigue evaluando
            // ("Runtime expression has invalid physics object for assignment"); se borran todas y se recrean
            List<NXObject> f = new List<NXObject>();
            object col = pm.GetType().GetProperty("AdapterFormulas").GetValue(pm, null);
            foreach (object o in (Array)col.GetType().GetMethod("ToArray", Type.EmptyTypes).Invoke(col, null)) f.Add((NXObject)o);
            if (f.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(f.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("formulas borradas " + f.Count);
        });

        T("SA_ACTUADORES", delegate {
            List<Par> p = new List<Par>();
            p.Add(new Par("ts232", N("TS_M232"), 1000, "If M232 > 0 Then 300 Else 0"));
            p.Add(new Par("ts242", N("TS_M242"), 1000, "If M242 > 0 Then 150 Else 0"));
            p.Add(new Par("tope", N("PC_TOPE"), 3000, "If XY232B > 0 Then -90 Else 0"));
            p.Add(new Par("sello", N("PC_SELLO"), 3000, "If XY232C > 0 Then -60 Else 0"));
            p.Add(new Par("expulsor", N("PC_EXPULSOR"), 3000, "If XY234 > 0 Then 380 Else 0"));
            p.Add(new Par("disp_vaso", N("CS_DISP_VASO"), 2000, null));
            p.Add(new Par("disp_caja", N("CS_DISP_CAJA"), 2000, null));
            p.Add(new Par("fuente_vaso", N("SRC_VASO"), 1000, "If disp_vaso Then false Else (If XY232A > 0 Then true Else false)"));
            p.Add(new Par("fuente_caja", N("SRC_CAJA"), 1000, "If disp_caja Then false Else (If XY242B > 0 Then true Else false)"));
            p.Add(new Par("sumidero_pick", N("SNK_PICK"), 1000, "If XY242A > 0 Then true Else false"));
            List<Sig> g = new List<Sig>();
            foreach (string n in new string[] { "M232", "M242", "XY232A", "XY232B", "XY232C", "XY234", "XY242A", "XY242B" }) g.Add(new Sig(n, true, false, null));
            Adapter("SA_ACTUADORES", p, g);
        });
        T("SA_SENSORES", delegate {
            List<Par> p = new List<Par>(); List<Sig> g = new List<Sig>();
            foreach (string n in new string[] { "YS232", "ZSC232", "YS234A", "YS234B", "YS242A", "YS242B" })
            {
                p.Add(new Par("cs_" + n.ToLower(), N("CS_" + n), 2000, null));
                g.Add(new Sig(n, false, false, "If cs_" + n.ToLower() + " Then 1 Else 0"));
            }
            Adapter("SA_SENSORES", p, g);
        });
        T("SA_PULMON", delegate {
            List<Par> p = new List<Par>();
            p.Add(new Par("vel_flotador", N("SC_FLOTADOR"), 2000, "(If LV226 > 0 Then 40 Else 0) - (If XV232 > 0 Then 25 Else 0)"));
            p.Add(new Par("pos_flotador", N("PS_FLOTADOR"), 2000, null));
            List<Sig> g = new List<Sig>();
            g.Add(new Sig("LV226", true, false, null));
            g.Add(new Sig("XV232", true, false, null));
            Sig lt = new Sig("LT226", false, true, "(pos_flotador + 600) / 10"); lt.unit = "MilliMeter"; g.Add(lt);
            Adapter("SA_PULMON", p, g);
        });
        T("SA_SIM", delegate {
            List<Par> p = new List<Par>();
            p.Add(new Par("cs_bascula", N("CS_YS234A"), 2000, null));
            List<Sig> g = new List<Sig>();
            g.Add(new Sig("SIM_WNOM", true, true, null));
            g.Add(new Sig("SIM_WERR", true, true, null));
            g.Add(new Sig("SIM_TT", true, true, null));
            g.Add(new Sig("WT234", false, true, "If cs_bascula Then SIM_WNOM + SIM_WERR Else 0"));
            g.Add(new Sig("TT226", false, true, "SIM_TT"));
            Adapter("SA_SIM", p, g);
        });
        T("listar", delegate {
            foreach (NXOpen.Mechatronics.AdapterSignal a in pm.AdapterSignals.ToArray()) L("  senal: " + a.JournalIdentifier);
        });

        // Fuentes: senal conectada directo al parametro "active" (asi crea una sola copia por flanco)
        T("listar senales directas", delegate { foreach (NXOpen.Mechatronics.Signal a in pm.Signals.ToArray()) L("  directa: " + a.JournalIdentifier); });
        L("FIN etapa B");
    }
}
