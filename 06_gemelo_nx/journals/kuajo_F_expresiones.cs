// Kuajo Automation · Etapa F: expresiones de pieza con el nombre de cada senal de ENTRADA mapeada por OPC
// (NX escribe ahi el valor que llega del PLC; sin ellas sale "Expression named ... could not be found")
using System;
using System.IO;
using NXOpen;

public class NXJournal
{
    static Session s = Session.GetSession();
    static string LOG = @"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_F.txt";
    static void L(string m) { File.AppendAllText(LOG, DateTime.Now.ToString("HH:mm:ss ") + m + Environment.NewLine); }

    public static void Main(string[] args)
    {
        Part wp = s.Parts.Work;
        File.WriteAllText(LOG, "Kuajo etapa F " + wp.Leaf + Environment.NewLine);
        string[] bools = { "M232", "M242", "XY232A", "XY232B", "XY232C", "XY234", "XY242A", "XY242B", "LV226", "XV232" };
        string[] nums = { "SIM_WNOM", "SIM_WERR", "SIM_TT" };
        foreach (string n in bools) Crear(wp, n, "Boolean", "false");
        foreach (string n in nums) Crear(wp, n, "Number", "0");
        L("FIN etapa F");
    }
    static void Crear(Part wp, string n, string tipo, string valor)
    {
        try
        {
            Expression e = null;
            try { e = (Expression)wp.Expressions.FindObject(n); } catch (Exception) { e = null; }
            if (e != null) { L("ya existe " + n + " = " + e.RightHandSide); return; }
            e = wp.Expressions.CreateExpression(tipo, n + "=" + valor);
            L("creada " + n + " (" + tipo + ") = " + e.RightHandSide);
        }
        catch (Exception ex) { L("ERROR " + n + ": " + ex.Message); }
    }
}
