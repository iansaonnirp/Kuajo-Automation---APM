# Modelo CAD ilustrativo AGUAS ARRIBA de la línea digital Kuajo (se suma a KUAJO_L1_DIGITAL sin tocarlo).
# Mismas unidades (mm) y mismo origen que modelo.py: X = sentido del flujo, Z arriba.
# Todo lo nuevo va en X < -1500 (y U-227 al lado del pulmón) y se une a la tubería existente
# que llega a LV-226 en (-1500, -600, 1700).
import cadquery as cq, math, json, os, sys
from cadquery import Vector as V

def box(x0,x1,y0,y1,z0,z1):
    return cq.Workplane().box(x1-x0,y1-y0,z1-z0,centered=False).translate((x0,y0,z0))
def cylz(d,x,y,z0,z1):
    return cq.Workplane().circle(d/2).extrude(z1-z0).translate((x,y,z0))
def cyl_pts(d,p0,p1):
    p0=V(*p0);p1=V(*p1);L=(p1-p0).Length
    return cq.Workplane().add(cq.Solid.makeCylinder(d/2,L,p0,(p1-p0).normalized()))
def sph(d,p): return cq.Workplane().add(cq.Solid.makeSphere(d/2,V(*p)))
def cone(d0,d1,x,y,z0,z1):
    return cq.Workplane().add(cq.Solid.makeCone(d0/2,d1/2,z1-z0,V(x,y,z0),V(0,0,1)))
def U(*ws):
    r=ws[0]
    for w in ws[1:]: r=r.union(w)
    return r
def pipe(d,pts):
    w=None
    for a,b in zip(pts[:-1],pts[1:]):
        s=cyl_pts(d,a,b); w=s if w is None else w.union(s)
    for p in pts[1:-1]: w=w.union(sph(d,p))
    return w
def valve(x,y,z,d=70,act=True):
    v=sph(d*1.3,(x,y,z))
    if act: v=U(v,cylz(14,x,y,z,z+d*0.9),cylz(d*1.4,x,y,z+d*0.9,z+d*1.5))
    return v
def label(txt,x,y,z,h=90,plano='XZ',girar=0):
    # placa con texto en relieve, mirando a -Y (plano XZ) o a -X (plano YZ)
    t=cq.Workplane(plano).text(txt,h,8,halign='center',valign='center')
    return t.translate((x,y,z))

C={'acero':(0.72,0.74,0.76),'oscuro':(0.18,0.2,0.21),'tanque':(0.62,0.78,0.86),'producto':(0.95,0.95,0.88),
   'fermento':(0.95,0.72,0.78),'motor':(0.24,0.36,0.52),'piso':(0.62,0.63,0.62),'rojo':(0.75,0.18,0.15),
   'placa':(0.55,0.6,0.66),'caliente':(0.85,0.35,0.2),'frio':(0.3,0.55,0.85),'texto':(0.05,0.35,0.32),
   'polvo':(0.9,0.85,0.7),'cip':(0.4,0.7,0.45)}
P=[]
def add(n,w,c,g,d): P.append(('UP_'+n,w,c,g,d))
D_TUB=60  # mismo diámetro que la tubería existente que llega al pulmón

# ============ U-211 Tanque de preparación (50-60 °C) + tolva de polvos ============
X211,Y211=-8300,0
t=cylz(1300,X211,Y211,400,2000).cut(cylz(1286,X211,Y211,407,1993))
t=U(t,cone(400,1300,X211,Y211,250,400).cut(cone(386,1286,X211,Y211,257,400)))
for a in (45,135,225,315):
    r=math.radians(a); t=t.union(cylz(70,X211+520*math.cos(r),Y211+520*math.sin(r),0,420))
t=U(t,cylz(1320,X211,Y211,1990,2010))  # tapa
add('U211_TANQUE',t,'tanque','visual','Tanque de preparación U-211 (10.000 L en planta). Hueco, translúcido')
add('U211_NIVEL',cylz(1270,X211,Y211,1000,1015),'producto','movil','Superficie del producto en U-211. Sliding Joint en Z (−550 a +900) para animar el nivel')
add('U211_AGITADOR',U(cylz(40,X211,Y211,600,2150),box(X211-300,X211+300,Y211-30,Y211+30,650,690),box(X211-30,X211+30,Y211-300,Y211+300,650,690)),'acero','movil','Eje y paletas del agitador M-211. Hinge Joint en Z + Speed Control')
add('M211_MOTOR',U(cylz(260,X211,Y211,2150,2450),box(X211-160,X211+160,Y211-160,Y211+160,2150,2200)),'motor','visual','Motorreductor del agitador M-211')
tol=U(cone(160,700,X211,-1300,1900,2400).cut(cone(146,686,X211,-1300,1907,2401)),cylz(700,X211,-1300,2400,2700).cut(cylz(686,X211,-1300,2405,2701)))
for dx,dy in ((-280,-280),(280,-280),(-280,280),(280,280)): tol=tol.union(cylz(50,X211+dx,-1300+dy,0,2100))
tol=U(tol,box(X211-320,X211+320,-1620,-980,2050,2100))
add('TOLVA_POLVOS',tol,'acero','visual','Tolva de polvos (azúcar, leche en polvo, estabilizantes) con su estructura')
add('POLVO',cone(170,600,X211,-1300,2000,2350),'polvo','visual','Polvo dentro de la tolva')
add('M212_VALVULA_ROTATIVA',U(cylz(220,X211,-1300,1700,1900),cyl_pts(130,(X211,-1300,1800),(X211+260,-1300,1800))),'motor','visual','Válvula rotativa dosificadora M-212 bajo la tolva')
add('TUB_POLVOS',pipe(120,[(X211,-1300,1700),(X211,-1300,1550),(X211,-450,2250),(X211,-300,2250),(X211,-300,2010)]),'acero','visual','Ducto de polvos de la tolva al tanque U-211')
add('WT212_CELDAS',U(*[box(X211+dx-60,X211+dx+60,-1300+dy-60,-1300+dy+60,2080,2110) for dx,dy in ((-280,-280),(280,-280),(-280,280),(280,280))]),'oscuro','visual','Celdas de carga WT-212 de la tolva')
# entrada de leche desde la matriz de válvulas
add('TUB_LECHE',pipe(D_TUB,[(-9600,600,1800),(X211-400,600,1800),(X211-400,300,1800),(X211-400,300,2010)]),'acero','visual','Tubería de leche desde la matriz de válvulas (área 100) a U-211')
add('FT211_XV211',U(valve(-9200,600,1800),box(-9000,-8880,540,660,1740,1860)),'rojo','visual','Válvula de entrada XV-211 y caudalímetro FT-211')
add('ROT_U211',U(label('U-211',X211,-720,1500,140),label('Preparación',X211,-720,1300,80)),'texto','texto','Rótulo U-211')

# ============ P-212 bomba de alimentación al HTST ============
X212P=-7350
add('P212_BOMBA',U(cylz(260,X212P,0,100,260).rotate((X212P,0,180),(X212P+1,0,180),90),box(X212P-130,X212P+500,-150,150,0,100),cyl_pts(200,(X212P+60,0,180),(X212P+460,0,180))),'motor','visual','Bomba centrífuga P-212 con su motor')
add('TUB_U211_P212',pipe(D_TUB,[(X211,0,250),(X211,0,180),(X212P-60,0,180)]),'acero','visual','Descarga de U-211 a P-212')
add('ROT_P212',label('P-212',X212P+150,-260,480,80),'texto','texto','Rótulo P-212')

# ============ U-212 Tren térmico HTST (regeneración, homogenizador, calentamiento, retención, enfriamiento) ============
skid=box(-7000,-5300,-1100,900,0,120)
add('U212_SKID',skid,'oscuro','visual','Bastidor (skid) del tren térmico U-212')
def placas(x0,x1,y0=-450,y1=450,z0=120,z1=1500,col='placa',nombre='',desc=''):
    w=U(box(x0,x0+60,y0,y1,z0,z1),box(x1-60,x1,y0,y1,z0,z1),box(x0,x1,y0+20,y0+60,z1-60,z1),box(x0,x1,y1-60,y1-20,z1-60,z1))
    x=x0+80
    while x<x1-80:
        w=w.union(box(x,x+12,y0+60,y1-60,z0+100,z1-120)); x+=28
    add(nombre,w,col,'visual',desc)
placas(-6950,-6550,nombre='U212_REGENERACION',desc='Sección de regeneración del intercambiador de placas')
placas(-6250,-5900,col='caliente',nombre='U212_CALENTAMIENTO',desc='Sección de calentamiento (agua caliente)')
placas(-5800,-5400,col='frio',nombre='U212_ENFRIAMIENTO',desc='Sección de enfriamiento a temperatura de inoculación (43 °C Y1/Y2, 24 °C Y3)')
hom=U(box(-6500,-6300,450,880,120,900),cyl_pts(260,(-6400,880,500),(-6400,1050,500)),box(-6520,-6280,450,880,900,960))
add('M214_HOMOGENIZADOR',hom,'motor','visual','Homogenizador M-214 (entre regeneración y calentamiento)')
ret=[(-6300,-800,300)]; z=300
for k in range(6):
    xa,xb=(-6300,-5500) if k%2==0 else (-5500,-6300)
    ret+= [(xb,-800,z)]; z+=180; ret+=[(xb,-800,z)]
add('U212_TUBO_RETENCION',pipe(80,ret),'acero','visual','Tubo de retención (835 L en planta) en zig-zag: mantiene el producto a temperatura de pasteurización')
add('FDV212_VALVULA_DESVIO',valve(-6300,-800,1500,90),'rojo','movil','Válvula de desvío de flujo FDV-212 (PCC 1): si la temperatura cae bajo el SP devuelve el producto a U-211')
add('TT212_TRANSMISOR',U(cyl_pts(30,(-6300,-800,1380),(-6300,-950,1380)),box(-6340,-6260,-1010,-950,1340,1420)),'oscuro','visual','Transmisor TT-212B a la salida de la retención')
# recorrido: P-212 -> regeneración -> homogenizador -> calentamiento -> retención -> FDV -> regeneración -> enfriamiento -> fermentadores
ruta=[(X212P-60,0,180),(-7150,0,180),(-7150,0,800),(-6950,0,800)]
add('TUB_P212_REGEN',pipe(D_TUB,ruta),'acero','visual','Producto crudo de P-212 a la regeneración')
add('TUB_REGEN_HOMO',pipe(D_TUB,[(-6550,300,1300),(-6400,300,1300),(-6400,600,1300),(-6400,600,960)]),'acero','visual','Regeneración al homogenizador')
add('TUB_HOMO_CAL',pipe(D_TUB,[(-6300,600,700),(-6100,600,700),(-6100,450,700)]),'acero','visual','Homogenizador a calentamiento')
add('TUB_CAL_RET',pipe(D_TUB,[(-6100,-450,400),(-6100,-650,400),(-6300,-650,300),(-6300,-800,300)]),'acero','visual','Calentamiento al tubo de retención')
add('TUB_RET_FDV',pipe(D_TUB,[(-6300,-800,z),(-6300,-800,1450)]),'acero','visual','Retención a FDV-212')
add('TUB_FDV_REGEN',pipe(D_TUB,[(-6300,-800,1560),(-6300,-800,1650),(-6750,-800,1650),(-6750,-450,1650),(-6750,-450,1300)]),'acero','visual','FDV-212 (paso normal) de vuelta a la regeneración')
add('TUB_DESVIO_U211',pipe(45,[(-6260,-800,1500),(-6260,-1000,1500),(-6260,-1000,2300),(X211,-1000,2300),(X211,-600,2300),(X211,-600,2010)]),'rojo','visual','Línea de desvío FDV-212 → U-211 cuando T < SP')
add('TUB_REGEN_ENF',pipe(D_TUB,[(-6550,-300,700),(-6400,-300,700),(-6400,-300,1700),(-5600,-300,1700),(-5600,-300,1500)]),'acero','visual','Regeneración (producto pasteurizado) a enfriamiento')
add('ROT_U212',U(label('U-212 HTST',-6150,-1120,1800,130),label('10.000 L/h',-6150,-1120,1640,80)),'texto','texto','Rótulo U-212')

# ============ Fermentadores U-221 a U-224 (colector de llenado y de descarga, ISA-88) ============
XF=-4300; YF=[-2250,-750,750,2250]
ZT0,ZT1=600,2200
# colector de llenado (arriba) desde la salida del enfriamiento
add('TUB_ENF_COLECTOR',pipe(D_TUB,[(-5400,0,800),(-5100,0,800),(-5100,0,2700),(-4900,0,2700)]),'acero','visual','Salida de U-212 (enfriamiento) al colector de llenado')
add('COLECTOR_LLENADO',U(cyl_pts(D_TUB,(-4900,YF[0],2700),(-4900,YF[-1],2700)),sph(D_TUB,(-4900,YF[0],2700)),sph(D_TUB,(-4900,YF[-1],2700))),'acero','visual','Colector de llenado de los fermentadores (válvulas automáticas XV-22xA)')
add('COLECTOR_DESCARGA',U(cyl_pts(D_TUB,(-3700,YF[0],150),(-3700,YF[-1],150)),sph(D_TUB,(-3700,YF[0],150)),sph(D_TUB,(-3700,YF[-1],150))),'acero','visual','Colector de descarga: el PLC asigna el fermentador libre, limpio y habilitado (arbitraje ISA-88)')
for i,y in enumerate(YF):
    n=f'U22{i+1}'
    t=cylz(1100,XF,y,ZT0,ZT1).cut(cylz(1086,XF,y,ZT0+7,ZT1-7))
    t=U(t,cone(200,1100,XF,y,400,ZT0).cut(cone(186,1086,XF,y,407,ZT0)),cylz(1120,XF,y,ZT1-10,ZT1+10))
    for zc in (900,1300,1700): t=t.union(cylz(1130,XF,y,zc,zc+60).cut(cylz(1100,XF,y,zc-1,zc+61)))  # camisa
    for a in (30,150,270):
        r=math.radians(a); t=t.union(cylz(70,XF+450*math.cos(r),y+450*math.sin(r),0,ZT0+50))
    add(f'{n}_TANQUE',t,'tanque','visual',f'Fermentador {n} (10.000 L en planta) con camisa de agua. Hueco, translúcido')
    add(f'{n}_NIVEL',cylz(1070,XF,y,1300,1315),'fermento','movil',f'Superficie del producto en {n}. Sliding Joint en Z (−700 a +850)')
    add(f'{n}_AGITADOR',U(cylz(40,XF,y,800,2350),box(XF-260,XF+260,y-30,y+30,850,890),box(XF-30,XF+30,y-260,y+260,850,890)),'acero','movil',f'Agitador de {n}. Hinge Joint en Z + Speed Control')
    add(f'{n}_MOTOR',U(cylz(240,XF,y,2350,2620),box(XF-150,XF+150,y-150,y+150,2350,2390)),'motor','visual',f'Motorreductor del agitador de {n}')
    add(f'XV22{i+1}A',valve(-4650,y,2700),'rojo','movil',f'Válvula de llenado XV-22{i+1}A')
    add(f'TUB_{n}_ENTRADA',pipe(D_TUB,[(-4900,y,2700),(-4450,y,2700),(-4450,y,2210)]),'acero','visual',f'Colector de llenado → {n}')
    add(f'XV22{i+1}B',valve(XF,y,260),'rojo','movil',f'Válvula de descarga XV-22{i+1}B')
    add(f'TUB_{n}_SALIDA',pipe(D_TUB,[(XF,y,400),(XF,y,150),(-3700,y,150)]),'acero','visual',f'{n} → colector de descarga')
    add(f'TT22{i+1}_AT22{i+1}',U(cyl_pts(30,(XF+550,y,1100),(XF+680,y,1100)),box(XF+680,XF+740,y-40,y+40,1060,1140),cyl_pts(30,(XF+550,y,800),(XF+680,y,800)),box(XF+680,XF+740,y-40,y+40,760,840)),'oscuro','visual',f'Transmisores TT-22{i+1} (temperatura) y AT-22{i+1} (pH)')
    add(f'ROT_{n}',U(label(f'U-22{i+1}',XF+580,y,2050,120,'YZ'),label('Fermentador',XF+580,y,1900,70,'YZ')),'texto','texto',f'Rótulo {n}')

# ============ P-220 bomba de descarga ============
XP220=-3300
add('P220_BOMBA',U(cylz(260,XP220,-600,100,260),box(XP220-130,XP220+500,-750,-450,0,100),cyl_pts(200,(XP220+60,-600,180),(XP220+460,-600,180))),'motor','visual','Bomba de descarga P-220')
add('TUB_COLECTOR_P220',pipe(D_TUB,[(-3700,-600,150),(XP220-130,-600,150)]),'acero','visual','Colector de descarga → P-220')
add('ROT_P220',label('P-220',XP220+150,-860,480,80),'texto','texto','Rótulo P-220')

# ============ U-228 Separador (suero ácido, solo Y2 griego) ============
X228,Y228=-2800,900
sep=U(cylz(600,X228,Y228,0,600),cone(600,300,X228,Y228,600,900),cylz(300,X228,Y228,900,1000),cone(300,700,X228,Y228,1000,1250),cylz(700,X228,Y228,1250,1350))
add('U228_SEPARADOR',sep,'acero','visual','Separador centrífugo U-228: concentra Y2 y saca el suero ácido S-551')
add('U228_MOTOR',U(cyl_pts(300,(X228+300,Y228,300),(X228+700,Y228,300)),box(X228+300,X228+700,Y228-200,Y228+200,0,140)),'motor','visual','Motor del separador')
add('TUB_P220_U228',pipe(50,[(XP220+460,-600,320),(-2950,-600,320),(-2950,Y228-450,320),(-2950,Y228-450,1300),(X228,Y228-450,1300),(X228,Y228,1300)]),'acero','visual','Derivación a U-228 (receta Y2)')
add('TUB_SUERO',pipe(45,[(X228,Y228+300,700),(X228,Y228+1500,700)]),'polvo','visual','Salida de suero ácido S-551')
add('TUB_U228_U225',pipe(50,[(X228+350,Y228,1100),(-2150,Y228,1100),(-2150,-300,1100),(-2150,-400,1100)]),'acero','visual','Producto concentrado de U-228 a U-225')
add('ROT_U228',label('U-228',X228,Y228-360,1550,100),'texto','texto','Rótulo U-228')

# ============ U-225 Enfriador (canal ancho) ============
placas(-2400,-1950,y0=-800,y1=-400,z0=0,z1=1450,col='frio',nombre='U225_ENFRIADOR',desc='Enfriador de canal ancho U-225: rompe el coágulo y enfría a 20/10/9 °C según receta')
add('TUB_P220_U225',pipe(D_TUB,[(XP220+460,-600,180),(-2400,-600,180)]),'acero','visual','P-220 → U-225 (Y1 y Y3, sin concentrar)')
# salida de U-225: se une EXACTAMENTE al extremo de la tubería existente (-1500,-600,1700) que entra a LV-226
add('TUB_U225_U226',pipe(D_TUB,[(-1950,-600,1300),(-1700,-600,1300),(-1700,-600,1700),(-1500,-600,1700)]),'acero','visual','U-225 → LV-226 → pulmón U-226. Empalma con la tubería existente en (−1500, −600, 1700)')
add('TT225',U(cyl_pts(30,(-1820,-600,1330),(-1820,-600,1460)),box(-1860,-1780,-640,-560,1460,1520)),'oscuro','visual','Transmisor TT-225 a la salida del enfriador')
add('XV225_Y3',valve(-1700,-1100,1300),'rojo','movil','Válvula XV-225 hacia U-227 (receta Y3)')
add('TUB_U225_U227',pipe(50,[(-1700,-600,1300),(-1700,-2000,1300),(-1700,-2000,1750),(-1000,-2000,1750),(-1000,-2000,1610)]),'acero','visual','U-225 → U-227 (Y3)')
add('ROT_U225',label('U-225',-2175,-830,1650,100),'texto','texto','Rótulo U-225')

# ============ U-227 Maduración (Y3) ============
X227,Y227=-1000,-2000
t=cylz(900,X227,Y227,300,1600).cut(cylz(886,X227,Y227,307,1593))
t=U(t,cylz(920,X227,Y227,1590,1610))
for a in (45,135,225,315):
    r=math.radians(a); t=t.union(cylz(60,X227+360*math.cos(r),Y227+360*math.sin(r),0,320))
add('U227_TANQUE',t,'tanque','visual','Tanque de maduración U-227 (Y3, 12 h a 9 °C). Hueco, translúcido')
add('U227_NIVEL',cylz(870,X227,Y227,900,915),'producto','movil','Superficie del producto en U-227. Sliding Joint en Z')
add('TUB_U227_U233',pipe(50,[(X227+450,Y227,400),(-200,Y227,400)]),'acero','visual','Salida de U-227 hacia la llenadora de botellas U-233 (fuera del gemelo)')
add('ROT_U227',U(label('U-227',X227,Y227-470,1400,100),label('Maduración Y3',X227,Y227-470,1260,60)),'texto','texto','Rótulo U-227')

# ============ CIP-200 (ilustrativo) ============
cip=box(-7000,-5300,1500,2600,0,120)
for k,(x,nom) in enumerate(((-6750,'Soda'),(-6150,'Ácido'),(-5550,'Agua'))):
    cip=U(cip,cylz(500,x,2050,120,1500).cut(cylz(490,x,2050,125,1495)),cylz(510,x,2050,1495,1505))
add('CIP200_TANQUES',cip,'cip','visual','Estación CIP-200: tanques de soda, ácido y agua (3 circuitos)')
add('ROT_CIP',label('CIP-200',-6150,1480,1750,110),'texto','texto','Rótulo CIP-200')

# ============ Piso de la zona nueva ============
add('PISO',U(box(-9700,-1700,-3000,3300,-20,0),box(-1700,-200,-2700,-1100,-20,0)),'piso','colision','Piso de la zona aguas arriba (junto al piso existente, sin traslape)')

if __name__=='__main__' and 'noexport' not in sys.argv:
    os.makedirs('piezas_up',exist_ok=True)
    asm=cq.Assembly(name='KUAJO_L1_AGUAS_ARRIBA')
    info=[]
    for n,w,c,g,d in P:
        asm.add(w,name=n,color=cq.Color(*C[c]))
        bb=w.val().BoundingBox()
        info.append(dict(nombre=n,grupo=g,descripcion=d,bbox=[round(v,1) for v in (bb.xmin,bb.xmax,bb.ymin,bb.ymax,bb.zmin,bb.zmax)],color=c))
    asm.save('KUAJO_L1_AGUAS_ARRIBA.step')
    json.dump(info,open('piezas_up.json','w'),ensure_ascii=False,indent=1)
    print(len(P),'piezas')
