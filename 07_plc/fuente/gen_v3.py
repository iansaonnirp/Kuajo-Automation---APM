# Programa V3: misma secuencia G1 para dos líneas (vasos Y1/Y2, botellas Y3) + paletizado.
import re
exec(open('gen_l5x.py').read().split('# tags')[0])   # routines y order de V2 (incluye R01/R99 que se descartan)
for k in ('R01_Entradas_NX','R99_Salidas_NX'): routines.pop(k,None)
memb=[('Codigo','DINT'),('PesoNom','REAL'),('PesoMin','REAL'),('PesoMax','REAL'),('TLlenado_ms','DINT'),('VasosCaja','DINT'),('VasosLote','DINT'),('TMax','REAL'),('TNormal','REAL')]
Y=[dict(Codigo=1,PesoNom=152.0,PesoMin=150.0,PesoMax=156.0,TLlenado_ms=2000,VasosCaja=6,VasosLote=12,TMax=22.0,TNormal=20.0),
   dict(Codigo=2,PesoNom=505.0,PesoMin=500.0,PesoMax=512.0,TLlenado_ms=6600,VasosCaja=4,VasosLote=8,TMax=12.0,TNormal=10.0)]
def sub(rn,a,b,cnt=1):
    rs=routines[rn]; n=0
    for i,r in enumerate(rs):
        if a in r: rs[i]=r.replace(a,b); n+=1
    assert n>=cnt,(rn,a,n)
# --- C0: el pulmón LT226 solo condiciona la línea de vasos
sub('R10_G3_Marcha_Fallas','XIC(Marcha)XIC(LoteListo)GRT(LT226,20.0)','XIC(Marcha)XIC(LoteListo)[XIC(LineaBot) ,GRT(LT226,20.0) ]')
sub('R10_G3_Marcha_Fallas','LES(LT226,10.0)OTE(Alm_LTBaja)','XIO(LineaBot)LES(LT226,10.0)OTE(Alm_LTBaja)')
# --- transiciones con sensores "virtuales" de la línea activa
for a,b in [('XIC(YS232)','XIC(S_Llenado)'),('XIC(ZSC232)','XIC(S_Sellado)'),('XIC(YS234A)','XIC(S_Bascula)'),('XIC(YS234B)','XIC(S_Rechazo)'),('XIC(YS242A)','XIC(S_Pick)')]:
    sub('R20_G1_Transiciones',a,b)
sub('R20_G1_Transiciones','OTU(XY232B)','OTU(K_Tope)')
# --- acciones a comandos genéricos K_*
for a,b in [('OTL(XY232B)','OTL(K_Tope)'),('OTU(XY232B)','OTU(K_Tope)'),('OTE(XY232A)','OTE(K_Fuente)'),('OTE(M232)','OTE(K_Banda)'),
            ('OTE(XV232)','OTE(K_Valvula)'),('OTE(XY232C)','OTE(K_Sello)'),('OTE(XY234)','OTE(K_Expulsor)'),('OTE(XY242A)','OTE(K_Pick)'),
            ('GEQ(WT234,Receta.PesoMin)LEQ(WT234,Receta.PesoMax)','GEQ(W_Medido,Receta.PesoMin)LEQ(W_Medido,Receta.PesoMax)')]:
    sub('R21_G1_Acciones',a,b)
# --- recetas: 3 recetas
sub('R40_Recetas_Lote_Simulacion','LIM(1,HMI_Receta,2)[EQU(HMI_Receta,1) COP(Recetas[0],Receta,1) ,EQU(HMI_Receta,2) COP(Recetas[1],Receta,1) ]',
    'LIM(1,HMI_Receta,3)[EQU(HMI_Receta,1) COP(Recetas[0],Receta,1) ,EQU(HMI_Receta,2) COP(Recetas[1],Receta,1) ,EQU(HMI_Receta,3) COP(Recetas[2],Receta,1) ]')
# --- R10: Falla_TT requiere TT226 y SIM_TT > TMax (al pasar Y1->Y3 TT226 quedaba en 20 > 12)
sub('R10_G3_Marcha_Fallas','GRT(TT226,Receta.TMax)OTL(Falla_TT);','GRT(TT226,Receta.TMax)GRT(SIM_TT,Receta.TMax)OTL(Falla_TT);')
# --- modo ensayo: Ensayo = 1 corre 2 lotes Y1 y luego 2 lotes Y3 sin intervención
routines['R40_Recetas_Lote_Simulacion']+=[
 # flanco de subida: reconoce fallas, reinicia GRAFCET G1 a E0 y descarta el lote anterior
 'XIC(Ensayo.0)ONS(Ensayo.1)CLR(Ensayo_N)OTL(HMI_Ack)OTU(LoteListo)OTU(HMI_LoteAck)CLR(G1)OTL(G1.0)CLR(N_Caja)OTU(K_Tope)OTU(CajaSalio)RES(T_Llenado);',
 'XIC(Ensayo.0)XIC(G1.11)ONS(Ensayo.2)ADD(Ensayo_N,1,Ensayo_N)OTL(HMI_LoteAck);',
 'XIC(Ensayo.0)XIC(G1.0)XIO(LoteListo)LES(Ensayo_N,2)MOV(1,HMI_Receta)OTL(HMI_CargarLote);',
 'XIC(Ensayo.0)XIC(G1.0)XIO(LoteListo)GEQ(Ensayo_N,2)LES(Ensayo_N,4)MOV(3,HMI_Receta)OTL(HMI_CargarLote);',
 'XIC(Ensayo.0)GEQ(Ensayo_N,4)OTU(Ensayo.0);',
 # arranque automático mientras dure el ensayo (si no hay falla activa)
 'XIC(Ensayo.0)XIO(Marcha)XIO(FallaActiva)OTL(HMI_Start);',
]
# --- selección de línea (antes de G1)
routines['R05_Seleccion_Linea']=[
 'EQU(Receta.Codigo,3)OTE(LineaBot);',
 '[XIO(LineaBot) XIC(YS232) ,XIC(LineaBot) XIC(YS233) ]OTE(S_Llenado);',
 '[XIO(LineaBot) XIC(ZSC232) ,XIC(LineaBot) XIC(T_Tapado.DN) ]OTE(S_Sellado);',
 '[XIO(LineaBot) XIC(YS234A) ,XIC(LineaBot) XIC(YS234C) ]OTE(S_Bascula);',
 '[XIO(LineaBot) XIC(YS234B) ,XIC(LineaBot) XIC(YS234D) ]OTE(S_Rechazo);',
 '[XIO(LineaBot) XIC(YS242A) ,XIC(LineaBot) XIC(YS242C) ]OTE(S_Pick);',
 '[XIO(LineaBot) MOV(WT234,W_Medido) ,XIC(LineaBot) XIC(YS234C) ADD(SIM_WNOM,SIM_WERR,W_Medido) ,XIC(LineaBot) XIO(YS234C) MOV(0.0,W_Medido) ];',
]
# --- salidas a la línea activa (la otra queda quieta)
routines['R22_Salidas_Linea']=[
 'XIO(LineaBot)XIC(K_Tope)OTE(XY232B);', 'XIC(LineaBot)XIC(K_Tope)OTE(XY233B);',
 'XIO(LineaBot)XIC(K_Fuente)OTE(XY232A);', 'XIC(LineaBot)XIC(K_Fuente)OTE(XY233A);',
 'XIO(LineaBot)XIC(K_Banda)OTE(M232);', 'XIC(LineaBot)XIC(K_Banda)OTE(M233);',
 'XIO(LineaBot)XIC(K_Valvula)OTE(XV232);',
 'XIO(LineaBot)XIC(K_Sello)OTE(XY232C);', 'XIC(LineaBot)XIC(K_Sello)TON(T_Tapado,1000,0);',
 'XIO(LineaBot)XIC(K_Expulsor)OTE(XY234);', 'XIC(LineaBot)XIC(K_Expulsor)OTE(XY234B);',
 'XIO(LineaBot)XIC(K_Pick)OTE(XY242A);', 'XIC(LineaBot)XIC(K_Pick)OTE(XY242C);',
]
# --- paletizado U-241
routines['R70_Paletizado']=[
 'XIC(Marcha)OTE(M241);',
 'XIC(YS241)TON(T_Palet,1500,0);',
 'XIC(T_Palet.DN)OTE(XY241);',
 'XIC(T_Palet.DN)ONS(Ons_Palet)ADD(N_CajasPallet,1,N_CajasPallet)ADD(N_CajasTotal,1,N_CajasTotal);',
 'GEQ(N_CajasPallet,CajasPorPallet)ONS(Ons_Pallet)ADD(N_Pallets,1,N_Pallets)CLR(N_CajasPallet);',
]
order=['R05_Seleccion_Linea','R10_G3_Marcha_Fallas','R20_G1_Transiciones','R21_G1_Acciones','R22_Salidas_Linea','R30_G2_Nivel','R40_Recetas_Lote_Simulacion','R60_Robot','R70_Paletizado']
routines['MainRoutine']=['JSR(%s,0);'%o for o in order]
# --- tags
BOOL=lambda *n:[(x,'BOOL',None) for x in n]
nx_bool='M232 M242 XY232A XY232B XY232C XY234 XY242A XY242B LV226 XV232 YS232 ZSC232 YS234A YS234B YS242A YS242B'.split()
nx_bot='M233 XY233A XY233B XY234B XY242C M241 XY241 YS233 YS234C YS234D YS242C YS241'.split()
nx_real='LT226 TT226 WT234 SIM_WNOM SIM_WERR SIM_TT'.split()
tags=BOOL(*nx_bool)+BOOL(*nx_bot)+[(x,'REAL',None) for x in nx_real]
tags+=[('G1','DINT',None)]+BOOL('X20','X21','X30','X31','Marcha','C0','HMI_Start','HMI_Stop','HMI_Reset','HMI_Ack')
tags+=[('HMI_Receta','DINT','1')]+[('HMI_CargarLote','BOOL','1')]+BOOL('HMI_LoteAck','HMI_FallaPeso','HMI_FallaTT')
tags+=[('Receta','UDT_Receta',None),('Recetas','UDT_Receta[3]',None)]
tags+=BOOL('LoteListo','LoteCerrado')+[(x,'DINT',None) for x in 'Lote_Num N_Caja N_Lote N_Buenos N_Rech N_RechSeg SimN'.split()]
tags+=BOOL('PesoOK','CajaSalio')+[(x,'TIMER',None) for x in 'T_Llenado T_Pesaje T_RobotTO T_SimRobot T_SimRobot2 T_Tapado T_Palet'.split()]
tags+=BOOL('Falla_TT','Falla_Robot','FallaActiva','Alm_Rechazos','Alm_LTBaja','Alm_Discrepancia','RB_Marcha','RB_SolPick')
tags+=[('RB_Receta','DINT',None)]+BOOL('RB_PickOk','RB_CajaLlena','Ons_E6','Ons_E7','Ons_E9','Ons_E10','Ons_Disc','Ons_Palet','Ons_Pallet')
tags+=[('SimRobot','BOOL','1')]
tags+=BOOL('LineaBot','S_Llenado','S_Sellado','S_Bascula','S_Rechazo','S_Pick','K_Tope','K_Fuente','K_Banda','K_Valvula','K_Sello','K_Expulsor','K_Pick')
tags+=[('W_Medido','REAL',None)]+[(x,'DINT',None) for x in 'N_CajasPallet N_CajasTotal N_Pallets'.split()]+[('CajasPorPallet','DINT','4'),('Ensayo_N','DINT',None),('Ensayo','DINT',None)]
names=[t[0] for t in tags]; assert len(names)==len(set(names))
used=set()
for rs in routines.values():
    for r in rs:
        for tok in re.findall(r'[A-Za-z_][A-Za-z0-9_]*',r): used.add(tok)
instr=set('XIC XIO OTE OTL OTU TON RTO RES MOV ADD CLR GRT GEQ LES LEQ EQU LIM COP ONS JSR S FS DN PRE'.split())
missing=sorted(u for u in used if u not in instr and u not in names and u not in routines and u not in [m for m,_ in memb])
assert not missing, missing
Y.append(dict(Codigo=3,PesoNom=1000.0,PesoMin=990.0,PesoMax=1015.0,TLlenado_ms=3000,VasosCaja=6,VasosLote=12,TMax=12.0,TNormal=9.0))
# --- XML: se reusa la cabecera, módulos y tareas del proyecto V2 que está en el Emulate
base=open('/mnt/user-data/outputs/respaldo/07_plc/KUAJO_L1_V2.L5X',encoding='utf-8').read()
def rad(dt): return 'Float' if dt=='REAL' else 'Decimal'
def val(dt,v): return ('%.1f'%v) if dt=='REAL' else str(v)
def struct(v):
    s='<Structure DataType="UDT_Receta">'
    for m,dt in memb: s+='<DataValueMember Name="%s" DataType="%s" Radix="%s" Value="%s"/>'%(m,dt,rad(dt),val(dt,v[m]))
    return s+'</Structure>'
T=['<Tags>']
for n,dt,init in tags:
    if dt=='UDT_Receta[3]':
        T.append('<Tag Name="%s" TagType="Base" DataType="UDT_Receta" Dimensions="3" Constant="false" ExternalAccess="Read/Write">'%n)
        T.append('<Data Format="Decorated"><Array DataType="UDT_Receta" Dimensions="3">'+''.join('<Element Index="[%d]">%s</Element>'%(i,struct(Y[i])) for i in range(3))+'</Array></Data></Tag>')
        continue
    if dt=='UDT_Receta':
        T.append('<Tag Name="%s" TagType="Base" DataType="UDT_Receta" Constant="false" ExternalAccess="Read/Write"/>'%n); continue
    radix='' if dt=='TIMER' else ' Radix="%s"'%rad(dt)
    if init is None: T.append('<Tag Name="%s" TagType="Base" DataType="%s"%s Constant="false" ExternalAccess="Read/Write"/>'%(n,dt,radix))
    else:
        T.append('<Tag Name="%s" TagType="Base" DataType="%s"%s Constant="false" ExternalAccess="Read/Write">'%(n,dt,radix))
        T.append('<Data Format="Decorated"><DataValue DataType="%s"%s Value="%s"/></Data></Tag>'%(dt,radix,init))
T.append('</Tags>')
R=['<Programs>\n<Program Name="Kuajo" TestEdits="false" MainRoutineName="MainRoutine" Disabled="false" UseAsFolder="false">\n<Tags/>\n<Routines>']
for rn in ['MainRoutine']+order:
    R.append('<Routine Name="%s" Type="RLL">\n<RLLContent>'%rn)
    for i,r in enumerate(routines[rn]): R.append('<Rung Number="%d" Type="N">\n<Text>\n<![CDATA[%s]]>\n</Text>\n</Rung>'%(i,r))
    R.append('</RLLContent>\n</Routine>')
R.append('</Routines>\n</Program>\n</Programs>')
i0=base.index('<Tags>'); i1=base.index('</Tags>')+len('</Tags>')
j0=base.index('<Programs>'); j1=base.index('</Programs>')+len('</Programs>')
assert i1<j0
out=base[:i0]+'\n'.join(T)+base[i1:j0]+'\n'.join(R)+base[j1:]
out=out.replace('Receta de la llenadora de vasos (Y1, Y2)','Receta de la linea 1 (Y1, Y2 vasos; Y3 botellas)')
open('KUAJO_L1_V3.L5X','w',encoding='utf-8').write(out)
with open('Kuajo_Rungs_V3.txt','w',encoding='utf-8') as f:
    for rn in ['MainRoutine']+order: f.write('=== %s ===\n'%rn+'\n'.join(routines[rn])+'\n\n')
print('tags',len(tags),'rutinas',len(order))
