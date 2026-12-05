// Kuajo Automation · Etapa C: pulsadores de flanco (un vaso / una caja por cada 0->1)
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
    static double[] G_ZONA_YS234A = { 1200.0,0.0,930.0,30.0,200.0,40.0 };
    static double[] G_ZONA_YS234B = { 1200.0,350.0,715.0,200.0,200.0,50.0 };
    static double[] G_ZONA_YS242A = { 2320.0,0.0,930.0,30.0,200.0,40.0 };
    static double[] G_ZONA_YS242B = { 2800.0,85.0,835.0,200.0,10.0,50.0 };
    static double[] G_ZONA_PICK = { 2320.0,0.0,947.5,80.0,90.0,85.0 };
    static double[] G_ZONA_SALIDA_CAJAS = { 2800.0,725.0,850.0,280.0,70.0,100.0 };
    static Session s = Session.GetSession();
    static Part wp;
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_C.txt";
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

    static NXOpen.Mechatronics.RigidBody RBb(Body body, string name, double mass, double[] g)
    {
        NXOpen.Mechatronics.RigidBodyBuilder b = wp.PhysicsManager.RigidBodies.CreateRigidBodyBuilder(null);
        b.Geometry.Add(body);
        b.MassProperty = NXOpen.Mechatronics.RigidBodyBuilder.MassPropertiesOption.UserDefined;
        b.MassCenterPoint = Pt(g[0], g[1], g[2]);
        b.Orientation = Csys(g[0], g[1], g[2]);
        b.Mass.SetFormula(F(mass));
        double i = mass * (g[3] * g[3] * 2) / 12;
        b.InertiaIxx.SetFormula(F(i)); b.InertiaIyy.SetFormula(F(i)); b.InertiaIzz.SetFormula(F(i));
        b.Name = name;
        NXOpen.Mechatronics.RigidBody r = (NXOpen.Mechatronics.RigidBody)b.Commit(); b.Destroy(); L("RB ok " + name); return r;
    }
    static Body Bloque(string name, double x, double y, double z)
    {
        NXOpen.Features.BlockFeatureBuilder b = wp.Features.CreateBlockFeatureBuilder(null);
        b.Type = NXOpen.Features.BlockFeatureBuilder.Types.OriginAndEdgeLengths;
        b.BooleanOption.Type = NXOpen.GeometricUtilities.BooleanOperation.BooleanType.Create;
        b.SetOriginAndLengths(new Point3d(x, y, z), "20", "20", "20");
        NXOpen.Features.Feature f = b.CommitFeature(); b.Destroy();
        f.SetName(name);
        Body body = ((NXOpen.Features.BodyFeature)f).GetBodies()[0];
        L("bloque ok " + name);
        return body;
    }
    static void Pulsador(string tag, double x, double y, double z)
    {
        Body bo = Bloque("PULSO_" + tag, x, y, z);
        NXOpen.Mechatronics.RigidBody rb = RBb(bo, "RB_PULSO_" + tag, 0.1, new double[] { x + 10, y + 10, z + 10, 20, 20, 20 });
        NXOpen.Mechatronics.SlidingJoint sj = SJ(rb, "SJ_PULSO_" + tag, 1, 0, 0, "0", "100");
        PC(sj, "PC_PULSO_" + tag, "200");
        PS(sj, "PS_PULSO_" + tag);
        s.DisplayManager.BlankObjects(new DisplayableObject[] { bo });
    }

    public static void Main(string[] args)
    {
        wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo etapa C " + wp.Leaf + Environment.NewLine);
        Session.UndoMarkId mark = s.SetUndoMark(Session.MarkVisibility.Visible, "Kuajo C pulsadores");
        T("limpieza", delegate {
            List<NXObject> d0 = new List<NXObject>();
            foreach (NXOpen.Mechatronics.SignalAdapter o in wp.PhysicsManager.SignalAdapters.ToArray()) d0.Add(o);
            foreach (NXOpen.Mechatronics.Signal o in wp.PhysicsManager.Signals.ToArray()) d0.Add(o);
            if (d0.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d0.ToArray()); s.UpdateManager.DoUpdate(mark); }
            List<NXObject> d = new List<NXObject>();
            foreach (NXOpen.Mechatronics.PositionSensor o in wp.PhysicsManager.PositionSensors.ToArray()) if (o.Name.IndexOf("_PULSO_") >= 0) d.Add(o);
            foreach (NXOpen.Mechatronics.PositionControl o in wp.PhysicsManager.PositionControls.ToArray()) if (o.Name.IndexOf("_PULSO_") >= 0) d.Add(o);
            if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
            d.Clear();
            foreach (NXOpen.Mechatronics.SlidingJoint o in wp.PhysicsManager.SlidingJoints.ToArray()) if (o.Name.IndexOf("_PULSO_") >= 0) d.Add(o);
            if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
            d.Clear();
            foreach (NXOpen.Mechatronics.RigidBody o in wp.PhysicsManager.RigidBodies.ToArray()) if (o.Name.IndexOf("_PULSO_") >= 0) d.Add(o);
            if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
            d.Clear();
            foreach (NXOpen.Features.Feature f in wp.Features.ToArray()) if (f.Name != null && f.Name.StartsWith("PULSO_")) d.Add(f);
            if (d.Count > 0) { s.UpdateManager.AddObjectsToDeleteList(d.ToArray()); s.UpdateManager.DoUpdate(mark); }
            L("limpieza ok");
        });
        T("pulsador vaso", delegate { Pulsador("V", -2600, 1500, 500); });
        T("pulsador caja", delegate { Pulsador("C", -2600, 1600, 500); });
        T("pulsador pick", delegate { Pulsador("P", -2600, 1700, 500); });
        L("FIN etapa C");
    }
}
