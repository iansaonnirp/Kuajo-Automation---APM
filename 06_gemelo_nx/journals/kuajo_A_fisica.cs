// Kuajo Automation · Etapa A: fisica del gemelo (cuerpos, bandas, juntas, controles, sensores, fuentes y sumideros)
using System;
using System.IO;
using System.Collections.Generic;
using NXOpen;
using NXOpen.Assemblies;

public class NXJournal
{
    static double[] G_VASO = { 150, 0, 945, 78, 78, 80 };
    static double[] G_CAJA = { 2800.0,-650.0,842.0,255.0,175.0,80.0 };
    static double[] G_CABEZAL_SELLO = { 598.0,0.0,1122.5,76.0,140.0,155.0 };
    static double[] G_TOPE = { 645.0,0.0,1100.0,15.0,200.0,200.0 };
    static double[] G_EXPULSOR = { 1200.0,-260.0,935.0,60.0,140.0,60.0 };
    static double[] G_FLOTADOR = { -800.0,-600.0,960.0,760.0,760.0,20.0 };
    static double[] G_BANDA_VASOS = { 1200.0,0.0,890.0,2400.0,300.0,20.0 };
    static double[] G_BANDA_CAJAS = { 2800.0,0.0,790.0,300.0,1500.0,20.0 };
    static double[] G_TOPE_FINAL = { 2380.0,0.0,930.0,40.0,300.0,60.0 };
    static double[] G_PISO = { 950.0,0.0,-10.0,5300.0,2200.0,20.0 };
    static double[] G_ZONA_YS232 = { 600.0,0.0,930.0,30.0,200.0,40.0 };
    static double[] G_ZONA_ZSC232 = { 600.0,0.0,1005.0,20.0,80.0,10.0 };
    static double[] G_ZONA_YS234A = { 1215.0,0.0,978.0,120.0,200.0,20.0 }; // ancha en X (latencia OPC) y por encima del expulsor
    static double[] G_ZONA_YS234B = { 1200.0,350.0,715.0,200.0,200.0,50.0 };
    static double[] G_ZONA_YS242A = { 2290.0,0.0,930.0,120.0,200.0,40.0 }; // ancha en X (latencia OPC)
    static double[] G_ZONA_YS242B = { 2800.0,85.0,835.0,200.0,10.0,50.0 };
    static double[] G_ZONA_PICK = { 2290.0,0.0,947.5,160.0,90.0,85.0 };
    static double[] G_ZONA_SALIDA_CAJAS = { 2800.0,725.0,850.0,280.0,70.0,100.0 };
    static Session s = Session.GetSession();
    static Part wp;
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_A.txt";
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

    public static void Main(string[] args)
    {
        wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo etapa A " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo A fisica");

        // limpiar todo lo de fisica que no sea del piso de la plantilla
        T("limpieza", delegate {
            List<NXObject> del0 = new List<NXObject>();
            foreach (NXOpen.Mechatronics.SignalAdapter o in wp.PhysicsManager.SignalAdapters.ToArray()) del0.Add(o);
            foreach (NXOpen.Mechatronics.Signal o in wp.PhysicsManager.Signals.ToArray()) del0.Add(o);
            if (del0.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(del0.ToArray()); s.UpdateManager.DoUpdate(mark); }
            List<NXObject> del = new List<NXObject>();
            foreach (NXOpen.Mechatronics.ObjectSink o in wp.PhysicsManager.ObjectSinks.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.ObjectSource o in wp.PhysicsManager.ObjectSources.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.PositionSensor o in wp.PhysicsManager.PositionSensors.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.PositionControl o in wp.PhysicsManager.PositionControls.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.SpeedControl o in wp.PhysicsManager.SpeedControls.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.SlidingJoint o in wp.PhysicsManager.SlidingJoints.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.TransportSurface o in wp.PhysicsManager.TransportSurfaces.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.CollisionSensor o in wp.PhysicsManager.CollisionSensors.ToArray()) del.Add(o);
            foreach (NXOpen.Mechatronics.CollisionBody o in wp.PhysicsManager.CollisionBodies.ToArray()) if (o.Name.IndexOf("loor") < 0) del.Add(o);
            foreach (NXOpen.Mechatronics.RigidBody o in wp.PhysicsManager.RigidBodies.ToArray()) if (o.Name.IndexOf("loor") < 0) del.Add(o);
            if (del.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(del.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("borrados " + del.Count);
        });

        // la plantilla del vaso va en el dispensador (las copias aparecen ahi mismo)
        T("ubicar vaso", delegate {
            Component cv = C("VASO"); Point3d o; Matrix3x3 m; cv.GetPosition(out o, out m);
            if (Math.Abs(o.X) > 1 || Math.Abs(o.Y) > 1 || Math.Abs(o.Z) > 1)
            {
                Matrix3x3 id = new Matrix3x3(); id.Xx = 1; id.Yy = 1; id.Zz = 1;
                wp.ComponentAssembly.MoveComponent(cv, new Vector3d(-o.X, -o.Y, -o.Z), id);
                L("vaso devuelto al dispensador");
            }
            else L("vaso ya estaba en el dispensador");
        });
        NXOpen.Mechatronics.RigidBody rbVaso = null, rbCaja = null, rbCab = null, rbTope = null, rbExp = null, rbFlot = null;
        T("RB_VASO", delegate { rbVaso = RB("VASO", "RB_VASO", 0.15, G_VASO); });
        T("RB_CAJA", delegate { rbCaja = RB("CAJA", "RB_CAJA", 0.2, G_CAJA); });
        T("RB_CABEZAL", delegate { rbCab = RB("CABEZAL_SELLO", "RB_CABEZAL", 2, G_CABEZAL_SELLO); });
        T("RB_TOPE", delegate { rbTope = RB("TOPE", "RB_TOPE", 1, G_TOPE); });
        T("RB_EXPULSOR", delegate { rbExp = RB("EXPULSOR", "RB_EXPULSOR", 1, G_EXPULSOR); });
        T("RB_FLOTADOR", delegate { rbFlot = RB("FLOTADOR", "RB_FLOTADOR", 1, G_FLOTADOR); });

        NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes BOX = NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Box;
        T("CB_VASO", delegate { CB("VASO", "CB_VASO", NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Cylinder, 1, G_VASO); });
        T("CB_CAJA", delegate { CB("CAJA", "CB_CAJA", BOX, 2, G_CAJA); });
        T("CB_CABEZAL", delegate { CB("CABEZAL_SELLO", "CB_CABEZAL", BOX, 3, G_CABEZAL_SELLO); });
        T("CB_TOPE", delegate { CB("TOPE", "CB_TOPE", BOX, 0, G_TOPE); });
        T("CB_EXPULSOR", delegate { CB("EXPULSOR", "CB_EXPULSOR", BOX, 0, G_EXPULSOR); });
        T("CB_BANDA_VASOS", delegate { CB("BANDA_VASOS", "CB_BANDA_VASOS", BOX, 0, G_BANDA_VASOS); });
        T("CB_BANDA_CAJAS", delegate { CB("BANDA_CAJAS", "CB_BANDA_CAJAS", BOX, 0, G_BANDA_CAJAS); });
        T("CB_RECHAZO", delegate { CB("CAJA_RECHAZO", "CB_RECHAZO", NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Mesh, 0, null); });
        T("CB_PISO", delegate { CB("PISO", "CB_PISO", BOX, 0, G_PISO); });

        T("TS_M232", delegate { TS("BANDA_VASOS", "TS_M232", 1, 0); });
        T("TS_M242", delegate { TS("BANDA_CAJAS", "TS_M242", 0, 1); });

        NXOpen.Mechatronics.SlidingJoint sjTope = null, sjCab = null, sjExp = null, sjFlot = null;
        T("SJ_TOPE", delegate { sjTope = SJ(rbTope, "SJ_TOPE", 0, 0, 1, "-90", "0"); });
        T("SJ_CABEZAL", delegate { sjCab = SJ(rbCab, "SJ_CABEZAL", 0, 0, 1, "-60", "0"); });
        T("SJ_EXPULSOR", delegate { sjExp = SJ(rbExp, "SJ_EXPULSOR", 0, 1, 0, "0", "380"); });
        T("SJ_FLOTADOR", delegate { sjFlot = SJ(rbFlot, "SJ_FLOTADOR", 0, 0, 1, "-600", "400"); });
        T("PC_TOPE", delegate { PC(sjTope, "PC_TOPE", "300"); });
        T("PC_SELLO", delegate { PC(sjCab, "PC_SELLO", "300"); });
        T("PC_EXPULSOR", delegate { PC(sjExp, "PC_EXPULSOR", "600"); });
        T("SC_FLOTADOR", delegate { SC(sjFlot, "SC_FLOTADOR"); });
        T("PS_FLOTADOR", delegate { PS(sjFlot, "PS_FLOTADOR"); });

        NXOpen.Mechatronics.CollisionSensor csPick = null, csSal = null;
        T("CS_YS232", delegate { CS("ZONA_YS232", "CS_YS232", G_ZONA_YS232, 1); });
        T("CS_ZSC232", delegate { CS("ZONA_ZSC232", "CS_ZSC232", G_ZONA_ZSC232, 3); });
        T("CS_YS234A", delegate { CS("ZONA_YS234A", "CS_YS234A", G_ZONA_YS234A, 1); });
        T("CS_YS234B", delegate { CS("ZONA_YS234B", "CS_YS234B", G_ZONA_YS234B, 1); });
        T("CS_YS242A", delegate { CS("ZONA_YS242A", "CS_YS242A", G_ZONA_YS242A, 1); });
        T("CS_YS242B", delegate { CS("ZONA_YS242B", "CS_YS242B", G_ZONA_YS242B, 2); });
        T("CS_DISP_VASO", delegate { CS("DISPENSADOR_VASOS", "CS_DISP_VASO", new double[] { 380, 0, 945, 540, 70, 70 }, 1); }); // enclavamiento: del dispensador hasta el tope (un vaso por ciclo con XY232A sostenido)
        T("CS_DISP_CAJA", delegate { CS("DISPENSADOR_CAJAS", "CS_DISP_CAJA", new double[] { 2800, -265, 842, 200, 890, 60 }, 2); }); // enclavamiento: del dispensador hasta la posicion de llenado YS242B
        T("CS_PICK", delegate { csPick = CS("ZONA_PICK", "CS_PICK", G_ZONA_PICK, 1); });
        T("CS_SALIDA", delegate { csSal = CS("ZONA_SALIDA_CAJAS", "CS_SALIDA", G_ZONA_SALIDA_CAJAS, 2); });

        T("SRC_VASO", delegate { SRC(rbVaso, "SRC_VASO"); });
        T("SRC_CAJA", delegate { SRC(rbCaja, "SRC_CAJA"); });
        T("SNK_PICK", delegate { SNK(csPick, "SNK_PICK"); });
        T("SNK_CAJAS", delegate { SNK(csSal, "SNK_CAJAS"); });

        // ocultar zonas
        T("ocultar zonas", delegate {
            List<DisplayableObject> z = new List<DisplayableObject>();
            foreach (string n in new string[] { "ZONA_YS232", "ZONA_ZSC232", "ZONA_YS234A", "ZONA_YS234B", "ZONA_YS242A", "ZONA_YS242B", "ZONA_PICK", "ZONA_SALIDA_CAJAS" }) z.Add(C(n));
            s.DisplayManager.BlankObjects(z.ToArray()); L("zonas ocultas");
        });
        L("FIN etapa A");
    }
}
