using System;
using System.IO;
using System.Text;
using System.Reflection;
using NXOpen;

public class NXJournal
{
    static StringBuilder sb = new StringBuilder();
    static void Dump(Type t)
    {
        if (t == null) return;
        sb.AppendLine("### " + t.FullName + (t.BaseType != null ? " : " + t.BaseType.FullName : ""));
        if (t.IsEnum) { sb.AppendLine("  enum: " + string.Join(", ", Enum.GetNames(t))); return; }
        foreach (FieldInfo f in t.GetFields(BindingFlags.Public | BindingFlags.Instance))
            sb.AppendLine("  F " + f.Name + " : " + f.FieldType.FullName);
        foreach (PropertyInfo p in t.GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            sb.AppendLine("  P " + p.Name + " : " + p.PropertyType.FullName + (p.CanWrite ? " [rw]" : ""));
        foreach (MethodInfo m in t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
        {
            if (m.IsSpecialName) continue;
            StringBuilder ps = new StringBuilder();
            foreach (ParameterInfo pi in m.GetParameters()) ps.Append(pi.ParameterType.Name + " " + pi.Name + ", ");
            sb.AppendLine("  M " + m.ReturnType.Name + " " + m.Name + "(" + ps.ToString().TrimEnd(',', ' ') + ")");
        }
        foreach (Type n in t.GetNestedTypes(BindingFlags.Public)) Dump(n);
    }
    public static void Main(string[] args)
    {
        string outp = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\api_mcd2.txt";
        try
        {
            Assembly asm = typeof(NXOpen.Mechatronics.RigidBodyBuilder).Assembly;
            string[] names = { "ObjectSourceBuilder", "ObjectSinkBuilder", "CollisionSensorBuilder", "CollisionShapeBuilder",
                "PhysicsJointBuilder", "PhysicsConstraintBuilder", "SignalBuilder", "SignalAdapterBuilder", "GenericSignal",
                "Signal", "ParameterData", "AdapterFormulaBuilder", "AdapterFormulaCollection", "AdapterSignalBuilder",
                "AdapterSignalCollection", "SelectPhysicsJoint", "SignalMappingConnectionBuilder", "SignalMappingBuilder",
                "OPCClientBuilder", "ExternalSignalConfigurationBuilder", "RuntimeFormulaBuilder", "RuntimeFormulaCollection",
                "DisplayChangerBuilder", "SlidingJointBuilder", "TransportSurfaceBuilder", "PositionSensorBuilder", "RigidBody",
                "CollisionSensor", "SignalAdapter", "SignalCollection", "ExternalConnectionCollection" };
            foreach (string n in names)
            {
                Type t = asm.GetType("NXOpen.Mechatronics." + n);
                if (t == null) { sb.AppendLine("### (no existe) " + n); continue; }
                Dump(t);
                // cadena de clases base
                Type b = t.BaseType; int k = 0;
                while (b != null && k < 4 && b.Namespace != null && b.Namespace.StartsWith("NXOpen.Mechatronics")) { Dump(b); b = b.BaseType; k++; }
            }
            Dump(typeof(NXOpen.SelectNXObjectList));
            Dump(typeof(NXOpen.SelectNXObject));
        }
        catch (Exception ex) { sb.AppendLine("ERROR " + ex.ToString()); }
        File.WriteAllText(outp, sb.ToString());
    }
}
