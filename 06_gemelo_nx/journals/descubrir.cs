// Kuajo · descubre la API de Mechatronics de esta version de NX y la escribe en un txt
using System;
using System.IO;
using System.Text;
using System.Reflection;
using NXOpen;

public class NXJournal
{
    static string[] want = { "PhysicsManager", "Transport", "SlidingJoint", "PositionControl", "SpeedControl",
        "PositionSensor", "CollisionSensor", "ObjectSource", "ObjectSink", "SignalAdapter", "Signal", "LimitSwitch",
        "DisplayChanger", "ExternalSignal", "SignalMapping", "SymbolTable", "Opc", "RuntimeParameter", "SignalConnection",
        "CollisionBody", "RigidBody", "FixedJoint", "Expression" };
    static bool Want(string n) { foreach (string w in want) if (n.IndexOf(w, StringComparison.OrdinalIgnoreCase) >= 0) return true; return false; }

    public static void Main(string[] args)
    {
        string outp = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\api_mcd.txt";
        StringBuilder sb = new StringBuilder();
        try
        {
            Assembly asm = typeof(NXOpen.Mechatronics.RigidBodyBuilder).Assembly;
            Type[] types;
            try { types = asm.GetTypes(); } catch (ReflectionTypeLoadException e) { types = e.Types; }
            foreach (Type t in types)
            {
                if (t == null || t.Namespace == null) continue;
                if (!t.Namespace.StartsWith("NXOpen.Mechatronics")) continue;
                if (!Want(t.Name)) continue;
                sb.AppendLine("### " + t.FullName + (t.BaseType != null ? " : " + t.BaseType.Name : ""));
                if (t.IsEnum) { sb.AppendLine("  enum: " + string.Join(", ", Enum.GetNames(t))); continue; }
                foreach (PropertyInfo p in t.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
                    sb.AppendLine("  P " + p.Name + " : " + p.PropertyType.Name + (p.CanWrite ? " [rw]" : ""));
                foreach (MethodInfo m in t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
                {
                    if (m.IsSpecialName) continue;
                    StringBuilder ps = new StringBuilder();
                    foreach (ParameterInfo pi in m.GetParameters()) ps.Append(pi.ParameterType.Name + " " + pi.Name + ", ");
                    sb.AppendLine("  M " + m.ReturnType.Name + " " + m.Name + "(" + ps.ToString().TrimEnd(',', ' ') + ")");
                }
            }
            // PhysicsManager concreto
            Part wp = Session.GetSession().Parts.Work;
            sb.AppendLine("### workPart.PhysicsManager type = " + wp.PhysicsManager.GetType().FullName);
        }
        catch (Exception ex) { sb.AppendLine("ERROR " + ex.ToString()); }
        File.WriteAllText(outp, sb.ToString());
        Session.GetSession().ListingWindow.Open();
        Session.GetSession().ListingWindow.WriteLine("Kuajo: API escrita en " + outp);
    }
}
