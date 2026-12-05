using System;
using NXOpen;
public class NXJournal
{
    public static void Main(string[] args)
    {
        Session s = Session.GetSession();
        PartSaveStatus st = s.Parts.Work.SaveAs(@"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\KUAJO_L1_MCD.prt");
        System.IO.File.WriteAllText(@"C:\Users\DVN\Downloads\Proyecto APM\06_gemelo_nx\log_guardar.txt", "guardado, sin guardar: " + st.NumberUnsavedParts);
    }
}
