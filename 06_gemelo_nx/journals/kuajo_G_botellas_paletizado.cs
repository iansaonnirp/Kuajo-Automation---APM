// Kuajo Automation · Etapa G: física y señales de la línea de botellas (Y3) y de la salida al paletizador.
// No toca los adaptadores existentes; solo quita el sumidero SNK_CAJAS para que las cajas sigan al paletizador.
using System;
using System.IO;
using System.Collections.Generic;
using NXOpen;
using NXOpen.Assemblies;

public class NXJournal
{
    static Session s = Session.GetSession();
    static Part wp;
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_G.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }

    static Component C(string n) { return (Component)wp.ComponentAssembly.RootComponent.FindObject("COMPONENT " + n + " 1"); }
    static List<Body> Bodies(Component c)
    {
        List<Body> r = new List<Body>();
        Part proto = (Part)c.Prototype;
        foreach (Body b in proto.Bodies) r.Add((Body)c.FindOccurrence(b));
        return r;
    }
    static Face TopFace(Component c)
    {
        Face best = null; double bestZ = -1e9;
        foreach (Body b in Bodies(c))
            foreach (Face f in b.GetFaces())
            {
                double zmin = 1e9, zmax = -1e9; int n = 0;
                foreach (Edge e in f.GetEdges())
                {
                    Point3d v1, v2; e.GetVertices(out v1, out v2);
                    zmin = Math.Min(zmin, Math.Min(v1.Z, v2.Z)); zmax = Math.Max(zmax, Math.Max(v1.Z, v2.Z)); n++;
                }
                if (n > 0 && Math.Abs(zmax - zmin) < 0.01 && zmax > bestZ) { bestZ = zmax; best = f; }
            }
        return best;
    }
    static Direction Dir(double x, double y, double z) { return wp.Directions.CreateDirection(new Point3d(0, 0, 0), new Vector3d(x, y, z), SmartObject.UpdateOption.WithinModeling); }

    static Point Pt(double x, double y, double z) { return wp.Points.CreatePoint(new Point3d(x, y, z)); }
    static CoordinateSystem Csys(double x, double y, double z)
    {
        Matrix3x3 m = new Matrix3x3(); m.Xx = 1; m.Yy = 1; m.Zz = 1;
        return wp.CoordinateSystems.CreateCoordinateSystem(new Point3d(x, y, z), m, true);
    }
    // g = {cx, cy, cz, dx, dy, dz} desde la caja envolvente de la pieza
    static NXOpen.Mechatronics.RigidBody RB(string comp, string name, double mass, double[] g)
    {
        NXOpen.Mechatronics.RigidBodyBuilder b = wp.PhysicsManager.RigidBodies.CreateRigidBodyBuilder(null);
        b.Geometry.Add(C(comp));
        b.MassProperty = NXOpen.Mechatronics.RigidBodyBuilder.MassPropertiesOption.UserDefined;
        b.MassCenterPoint = Pt(g[0], g[1], g[2]);
        b.Orientation = Csys(g[0], g[1], g[2]);
        b.Mass.SetFormula(mass.ToString(System.Globalization.CultureInfo.InvariantCulture));
        double ix = mass * (g[4] * g[4] + g[5] * g[5]) / 12, iy = mass * (g[3] * g[3] + g[5] * g[5]) / 12, iz = mass * (g[3] * g[3] + g[4] * g[4]) / 12;
        b.InertiaIxx.SetFormula(ix.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture));
        b.InertiaIyy.SetFormula(iy.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture));
        b.InertiaIzz.SetFormula(iz.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture));
        b.Name = name;
        NXOpen.Mechatronics.RigidBody r = (NXOpen.Mechatronics.RigidBody)b.Commit(); b.Destroy(); L("RB ok " + name); return r;
    }
    static string F(double v) { return v.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture); }
    static NXOpen.Mechatronics.CollisionBody CB(string comp, string name, NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes shape, int cat, double[] g)
    {
        NXOpen.Mechatronics.CollisionBodyBuilder b = wp.PhysicsManager.CollisionBodies.CreateCollisionBodyBuilder(null);
        b.Geometry.Add(C(comp));
        b.CollisionShape = shape;
        if (shape == NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Mesh) b.CalculateMesh();
        if (g != null)
        {
            b.Orientation = Csys(g[0], g[1], g[2]);
            b.CenterPoint = Pt(g[0], g[1], g[2]);
            if (shape == NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Cylinder)
            { b.Height.SetFormula(F(g[5])); b.Radius.SetFormula(F(Math.Max(g[3], g[4]) / 2)); }
            else { b.Length.SetFormula(F(g[3])); b.Width.SetFormula(F(g[4])); b.Height.SetFormula(F(g[5])); }
        }
        b.Category = cat;
        b.Name = name;
        NXOpen.Mechatronics.CollisionBody r = (NXOpen.Mechatronics.CollisionBody)b.Commit(); b.Destroy(); L("CB ok " + name); return r;
    }
    static NXOpen.Mechatronics.TransportSurface TS(string comp, string name, double dx, double dy)
    {
        NXOpen.Mechatronics.TransportSurfaceBuilder b = wp.PhysicsManager.TransportSurfaces.CreateTransportSurfaceBuilder(null);
        Face f = TopFace(C(comp));
        b.SetFaces(new NXObject[] { f });
        b.VelocityVector = Dir(dx, dy, 0);
        b.ParallelVelocity.SetFormula("0");
        b.Name = name;
        NXOpen.Mechatronics.TransportSurface r = (NXOpen.Mechatronics.TransportSurface)b.Commit(); b.Destroy(); L("TS ok " + name); return r;
    }
    static NXOpen.Mechatronics.SlidingJoint SJ(NXOpen.Mechatronics.RigidBody att, string name, double vx, double vy, double vz, string lo, string hi)
    {
        NXOpen.Mechatronics.SlidingJointBuilder b = wp.PhysicsManager.SlidingJoints.CreateSlidingJointBuilder(null);
        if (att == null) throw new Exception("sin cuerpo rigido");
        b.SetAttachment(att);
        b.Vector = Dir(vx, vy, vz);
        b.EnableLowerLimit = true; b.LowerLimit.SetFormula(lo);
        b.EnableUpperLimit = true; b.UpperLimit.SetFormula(hi);
        b.Name = name;
        NXOpen.Mechatronics.SlidingJoint r = (NXOpen.Mechatronics.SlidingJoint)b.Commit(); b.Destroy(); L("SJ ok " + name); return r;
    }
    static NXOpen.Mechatronics.PositionControl PC(NXOpen.Mechatronics.SlidingJoint j, string name, string speed)
    {
        NXOpen.Mechatronics.PositionControlBuilder b = wp.PhysicsManager.PositionControls.CreatePositionControlBuilder(null);
        b.SetAxisJoint(j);
        b.Destination.SetFormula("0");
        b.Speed.SetFormula(speed);
        b.Name = name;
        NXOpen.Mechatronics.PositionControl r = (NXOpen.Mechatronics.PositionControl)b.Commit(); b.Destroy(); L("PC ok " + name); return r;
    }
    static NXOpen.Mechatronics.SpeedControl SC(NXOpen.Mechatronics.SlidingJoint j, string name)
    {
        NXOpen.Mechatronics.SpeedControlBuilder b = wp.PhysicsManager.SpeedControls.CreateSpeedControlBuilder(null);
        b.SetAxisJoint(j);
        b.Speed.SetFormula("0");
        b.Name = name;
        NXOpen.Mechatronics.SpeedControl r = (NXOpen.Mechatronics.SpeedControl)b.Commit(); b.Destroy(); L("SC ok " + name); return r;
    }
    static NXOpen.Mechatronics.PositionSensor PS(NXOpen.Mechatronics.SlidingJoint j, string name)
    {
        NXOpen.Mechatronics.PositionSensorBuilder b = wp.PhysicsManager.PositionSensors.CreatePositionSensorBuilder(null);
        b.AxisJoint.Value = j;
        b.Name = name;
        NXOpen.Mechatronics.PositionSensor r = (NXOpen.Mechatronics.PositionSensor)b.Commit(); b.Destroy(); L("PS ok " + name); return r;
    }
    static NXOpen.Mechatronics.CollisionSensor CS(string comp, string name, double[] g, int cat)
    {
        NXOpen.Mechatronics.CollisionSensorBuilder b = wp.PhysicsManager.CollisionSensors.CreateCollisionSensorBuilder(null);
        b.SetGeometry(new NXObject[] { C(comp) });
        b.CollisionShape = NXOpen.Mechatronics.CollisionSensorBuilder.CollisionShapeTypes.Box;
        b.ShapeProperties = NXOpen.Mechatronics.CollisionSensorBuilder.ShapePropertiesOption.UserDefined;
        b.Orientation = Csys(g[0], g[1], g[2]);
        b.CenterPoint = Pt(g[0], g[1], g[2]);
        b.Length.SetFormula(F(g[3])); b.Width.SetFormula(F(g[4])); b.Height.SetFormula(F(g[5]));
        b.Category = cat;
        b.Name = name;
        NXOpen.Mechatronics.CollisionSensor r = (NXOpen.Mechatronics.CollisionSensor)b.Commit(); b.Destroy(); L("CS ok " + name); return r;
    }
    static NXOpen.Mechatronics.ObjectSource SRC(NXOpen.Mechatronics.RigidBody rb, string name)
    {
        NXOpen.Mechatronics.ObjectSourceBuilder b = wp.PhysicsManager.ObjectSources.CreateObjectSourceBuilder(null);
        if (rb == null) throw new Exception("sin cuerpo rigido");
        b.SetObjectsToCopy(new NXObject[] { rb });
        b.CopyEventTrigger = NXOpen.Mechatronics.ObjectSourceBuilder.CopyEventTriggerOption.OncePerActivation;
        b.Name = name;
        NXOpen.Mechatronics.ObjectSource r = (NXOpen.Mechatronics.ObjectSource)b.Commit(); b.Destroy(); L("SRC ok " + name); return r;
    }
    static NXOpen.Mechatronics.ObjectSink SNK(NXOpen.Mechatronics.CollisionSensor cs, string name)
    {
        NXOpen.Mechatronics.ObjectSinkBuilder b = wp.PhysicsManager.ObjectSinks.CreateObjectSinkBuilder(null);
        b.TriggerOption = NXOpen.Mechatronics.ObjectSinkBuilder.TriggerOptions.Triggerbycollision;
        if (cs == null) throw new Exception("sin sensor");
        b.SetCollisionSensor(new NXOpen.Mechatronics.CollisionSensor[] { cs });
        b.DeleteSource = NXOpen.Mechatronics.ObjectSinkBuilder.DeleteSourceType.Anycopiedobjects;
        b.Name = name;
        NXOpen.Mechatronics.ObjectSink r = (NXOpen.Mechatronics.ObjectSink)b.Commit(); b.Destroy(); L("SNK ok " + name); return r;
    }
    delegate void Paso();
    static void T(string what, Paso p) { try { p(); } catch (Exception e) { L("ERROR en " + what + ": " + e.Message); } }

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

    static Dictionary<string, NXObject> idx = new Dictionary<string, NXObject>();
    static NXObject N(string n) { if (!idx.ContainsKey(n)) throw new Exception("falta " + n); return idx[n]; }
    static void Reg(NXObject o) { if (o != null) idx[o.Name] = o; }
    public static void Main(string[] args)
    {
        wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo etapa G (botellas, paletizado) " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo G");
        NXOpen.Mechatronics.PhysicsManager pm = wp.PhysicsManager;
        foreach (NXOpen.Mechatronics.SignalAdapter a in pm.SignalAdapters.ToArray())
            if (a.Name == "SA_BOTELLAS" || a.Name == "SA_SENSORES_BOT" || a.Name == "SA_PALETIZADO") { L("YA EXISTE " + a.Name + ": restaurar respaldo antes de repetir G"); return; }
        // las cajas ya no desaparecen al salir de la celda: siguen al paletizador
        T("quitar SNK_CAJAS", delegate {
            List<NXObject> d = new List<NXObject>();
            foreach (NXOpen.Mechatronics.ObjectSink o in pm.ObjectSinks.ToArray()) if (o.Name == "SNK_CAJAS") d.Add(o);
            if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("SNK_CAJAS quitado: " + d.Count);
        });
        NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes BOX = NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Box;
        NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes MESH = NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Mesh;
        NXOpen.Mechatronics.RigidBody rbBot = null, rbTope = null, rbExp = null;
        T("RB_BOTELLA", delegate { rbBot = RB("BOT_BOTELLA", "RB_BOTELLA", 0.1, new double[] { -20, -2000, 1002.5, 70, 70, 205 }); });
        T("RB_TOPE_BOT", delegate { rbTope = RB("BOT_TOPE", "RB_TOPE_BOT", 1, new double[] { 1130, -1870, 975, 20, 160, 50 }); });
        T("RB_EXP_BOT", delegate { rbExp = RB("BOT_EXPULSOR", "RB_EXP_BOT", 1, new double[] { 2270, -1870, 970, 120, 40, 80 }); });
        T("CB_BOTELLA", delegate { CB("BOT_BOTELLA", "CB_BOTELLA", NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Cylinder, 1, new double[] { -20, -2000, 1002.5, 70, 70, 205 }); });
        T("CB_TOPE_BOT", delegate { CB("BOT_TOPE", "CB_TOPE_BOT", BOX, 0, new double[] { 1130, -1870, 975, 20, 160, 50 }); });
        T("CB_EXP_BOT", delegate { CB("BOT_EXPULSOR", "CB_EXP_BOT", BOX, 0, new double[] { 2270, -1870, 970, 120, 40, 80 }); });
        T("CB_BANDA_BOT", delegate { CB("BOT_BANDA", "CB_BANDA_BOT", BOX, 0, new double[] { 1130, -2000, 890, 2460, 150, 20 }); });
        T("CB_BANDA_SUBIDA", delegate { CB("BOT_BANDA_SUBIDA", "CB_BANDA_SUBIDA", BOX, 0, new double[] { 2430, -1187.5, 890, 140, 1775, 20 }); });
        T("CB_GUIAS_BOT", delegate { CB("BOT_GUIAS", "CB_GUIAS_BOT", MESH, 0, null); });
        T("CB_RECHAZO_BOT", delegate { CB("BOT_CAJA_RECHAZO", "CB_RECHAZO_BOT", MESH, 0, null); });
        T("CB_BANDA_SALIDA", delegate { CB("PAL_BANDA_SALIDA", "CB_BANDA_SALIDA", BOX, 0, new double[] { 2800, 1645, 790, 300, 1710, 20 }); });
        T("CB_TOPE_PALET", delegate { CB("PAL_TOPE_FINAL", "CB_TOPE_PALET", BOX, 0, new double[] { 2800, 2515, 850, 300, 30, 100 }); });
        T("TS_M233", delegate { Reg(TS("BOT_BANDA", "TS_M233", 1, 0)); });
        T("TS_M233B", delegate { Reg(TS("BOT_BANDA_SUBIDA", "TS_M233B", 0, 1)); });
        T("TS_M241", delegate { Reg(TS("PAL_BANDA_SALIDA", "TS_M241", 0, 1)); });
        NXOpen.Mechatronics.SlidingJoint sjT = null, sjE = null;
        T("SJ_TOPE_BOT", delegate { sjT = SJ(rbTope, "SJ_TOPE_BOT", 0, -1, 0, "0", "160"); });
        T("SJ_EXP_BOT", delegate { sjE = SJ(rbExp, "SJ_EXP_BOT", 0, -1, 0, "0", "300"); });
        T("PC_TOPE_BOT", delegate { Reg(PC(sjT, "PC_TOPE_BOT", "400")); });
        T("PC_EXP_BOT", delegate { Reg(PC(sjE, "PC_EXP_BOT", "600")); });
        T("CS_YS233", delegate { Reg(CS("BOT_ZONA_YS233", "CS_YS233", new double[] { 1075, -2000, 950, 30, 180, 40 }, 1)); });
        T("CS_DISP_BOT", delegate { Reg(CS("BOT_ZONA_DISP", "CS_DISP_BOT", new double[] { 527.5, -2000, 960, 1175, 70, 60 }, 1)); });
        T("CS_YS234C", delegate { Reg(CS("BOT_ZONA_YS234C", "CS_YS234C", new double[] { 2265, -2000, 1060, 120, 180, 20 }, 1)); });
        T("CS_YS234D", delegate { Reg(CS("BOT_ZONA_YS234D", "CS_YS234D", new double[] { 2250, -2295, 550, 240, 270, 60 }, 1)); });
        T("CS_YS242C", delegate { Reg(CS("BOT_ZONA_YS242C", "CS_YS242C", new double[] { 2430, -360, 950, 120, 80, 40 }, 1)); });
        NXOpen.Mechatronics.CollisionSensor csPB = null, csPal = null;
        T("CS_PICK_BOT", delegate { csPB = CS("BOT_ZONA_PICK", "CS_PICK_BOT", new double[] { 2430, -340, 952.5, 120, 80, 95 }, 1); });
        T("CS_YS241", delegate { Reg(CS("PAL_ZONA_YS241", "CS_YS241", new double[] { 2800, 2432.5, 850, 200, 125, 40 }, 2)); });
        T("CS_PALET", delegate { csPal = CS("PAL_ZONA_PICK", "CS_PALET", new double[] { 2800, 2400, 850, 240, 200, 100 }, 2); });
        T("SRC_BOTELLA", delegate { Reg(SRC(rbBot, "SRC_BOTELLA")); });
        T("SNK_PICK_BOT", delegate { Reg(SNK(csPB, "SNK_PICK_BOT")); });
        T("SNK_PALET", delegate { Reg(SNK(csPal, "SNK_PALET")); });
        T("ocultar zonas", delegate {
            List<DisplayableObject> z = new List<DisplayableObject>();
            foreach (string n in new string[] { "BOT_ZONA_YS233", "BOT_ZONA_DISP", "BOT_ZONA_YS234C", "BOT_ZONA_YS234D", "BOT_ZONA_YS242C", "BOT_ZONA_PICK", "PAL_ZONA_YS241", "PAL_ZONA_PICK" }) z.Add(C(n));
            s.DisplayManager.BlankObjects(z.ToArray()); L("zonas ocultas");
        });
        T("SA_BOTELLAS", delegate {
            List<Par> p = new List<Par>();
            p.Add(new Par("ts233", N("TS_M233"), 1000, "If M233 > 0 Then 300 Else 0"));
            p.Add(new Par("ts233b", N("TS_M233B"), 1000, "If M233 > 0 Then 300 Else 0"));
            p.Add(new Par("tope_bot", N("PC_TOPE_BOT"), 3000, "If XY233B > 0 Then 160 Else 0"));
            p.Add(new Par("expulsor_bot", N("PC_EXP_BOT"), 3000, "If XY234B > 0 Then 300 Else 0"));
            p.Add(new Par("disp_bot", N("CS_DISP_BOT"), 2000, null));
            p.Add(new Par("fuente_bot", N("SRC_BOTELLA"), 1000, "If disp_bot Then false Else (If XY233A > 0 Then true Else false)"));
            p.Add(new Par("sumidero_bot", N("SNK_PICK_BOT"), 1000, "If XY242C > 0 Then true Else false"));
            List<Sig> g = new List<Sig>();
            foreach (string n in new string[] { "M233", "XY233A", "XY233B", "XY234B", "XY242C" }) g.Add(new Sig(n, true, false, null));
            Adapter("SA_BOTELLAS", p, g);
        });
        T("SA_SENSORES_BOT", delegate {
            List<Par> p = new List<Par>(); List<Sig> g = new List<Sig>();
            foreach (string n in new string[] { "YS233", "YS234C", "YS234D", "YS242C" })
            {
                p.Add(new Par("cs_" + n.ToLower(), N("CS_" + n), 2000, null));
                g.Add(new Sig(n, false, false, "If cs_" + n.ToLower() + " Then 1 Else 0"));
            }
            Adapter("SA_SENSORES_BOT", p, g);
        });
        T("SA_PALETIZADO", delegate {
            List<Par> p = new List<Par>(); List<Sig> g = new List<Sig>();
            p.Add(new Par("ts241", N("TS_M241"), 1000, "If M241 > 0 Then 200 Else 0"));
            p.Add(new Par("sumidero_palet", N("SNK_PALET"), 1000, "If XY241 > 0 Then true Else false"));
            p.Add(new Par("cs_ys241", N("CS_YS241"), 2000, null));
            g.Add(new Sig("M241", true, false, null));
            g.Add(new Sig("XY241", true, false, null));
            g.Add(new Sig("YS241", false, false, "If cs_ys241 Then 1 Else 0"));
            Adapter("SA_PALETIZADO", p, g);
        });
        L("FIN etapa G");
    }
}
