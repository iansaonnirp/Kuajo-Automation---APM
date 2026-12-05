// Kuajo · G2: la colisión de la botella pasa de cilindro a caja (el cilindro quedaba acostado y rodaba sin avanzar)
// y el centro de masa de la botella baja para que no se vuelque al frenar contra el tope.
using System;
using System.IO;
using NXOpen;
public class NXJournal
{
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_G2.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    public static void Main(string[] args)
    {
        Session s = Session.GetSession(); Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo G2 " + wp.Leaf + Environment.NewLine);
        try {
            NXOpen.Mechatronics.CollisionBody cb = null;
            foreach (NXOpen.Mechatronics.CollisionBody o in wp.PhysicsManager.CollisionBodies.ToArray()) if (o.Name == "CB_BOTELLA") cb = o;
            NXOpen.Mechatronics.CollisionBodyBuilder b = wp.PhysicsManager.CollisionBodies.CreateCollisionBodyBuilder(cb);
            b.CollisionShape = NXOpen.Mechatronics.CollisionBodyBuilder.CollisionShapeTypes.Box;
            b.Length.SetFormula("70"); b.Width.SetFormula("70"); b.Height.SetFormula("205");
            b.Commit(); b.Destroy(); L("CB_BOTELLA ahora es caja 70 x 70 x 205");
        } catch (Exception e) { L("ERROR CB: " + e.Message); }
        try {
            NXOpen.Mechatronics.RigidBody rb = null;
            foreach (NXOpen.Mechatronics.RigidBody o in wp.PhysicsManager.RigidBodies.ToArray()) if (o.Name == "RB_BOTELLA") rb = o;
            NXOpen.Mechatronics.RigidBodyBuilder b = wp.PhysicsManager.RigidBodies.CreateRigidBodyBuilder(rb);
            b.MassCenterPoint = wp.Points.CreatePoint(new Point3d(-20, -2000, 950));
            b.Commit(); b.Destroy(); L("RB_BOTELLA centro de masa en Z = 950");
        } catch (Exception e) { L("ERROR RB: " + e.Message); }
        L("FIN G2");
    }
}
