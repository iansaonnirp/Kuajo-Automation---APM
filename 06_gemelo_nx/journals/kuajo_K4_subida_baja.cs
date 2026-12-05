// Kuajo · K4: la cara superior de CB_BANDA_SUBIDA estaba al mismo nivel (Z 900) que la banda X; la botella, que penetra
// un poco en la banda, enganchaba su arista contra el costado del cuerpo de la subida (X 2360) y quedaba quieta en la esquina.
// Se baja CB_BANDA_SUBIDA 3 mm (cara superior Z 897): la botella pasa con un escalón mínimo hacia abajo.
using System;
using System.IO;
using NXOpen;
public class NXJournal
{
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_K4.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }
    public static void Main(string[] args)
    {
        Session s = Session.GetSession(); Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo K4 " + wp.Leaf + Environment.NewLine);
        try {
            NXOpen.Mechatronics.CollisionBody cb = null;
            foreach (NXOpen.Mechatronics.CollisionBody o in wp.PhysicsManager.CollisionBodies.ToArray()) if (o.Name == "CB_BANDA_SUBIDA") cb = o;
            if (cb == null) { L("no esta CB_BANDA_SUBIDA"); return; }
            NXOpen.Mechatronics.CollisionBodyBuilder b = wp.PhysicsManager.CollisionBodies.CreateCollisionBodyBuilder(cb);
            Point3d c0 = b.CenterPoint != null ? b.CenterPoint.Coordinates : new Point3d(0, 0, 0);
            L("antes centro " + c0.X + "," + c0.Y + "," + c0.Z + " L " + b.Length.RightHandSide + " W " + b.Width.RightHandSide + " H " + b.Height.RightHandSide);
            b.CenterPoint = wp.Points.CreatePoint(new Point3d(2430, -1187.5, 887));
            b.Height.SetFormula("20");
            b.Commit(); b.Destroy();
            L("CB_BANDA_SUBIDA centro Z 887 (cara superior 897)");
        } catch (Exception e) { L("ERROR: " + e.ToString()); }
        L("FIN K4");
    }
}
