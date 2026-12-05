# Versión funcional del fin de línea (reemplaza a FL_*):
#   BOT_*  línea de botellas Y3 con tope, expulsor, guías y zonas de sensores; sube por el sur a la celda U-242
#   CEL_*  cambios en la celda U-242: cerco con abertura para botellas, motor M-232 al otro lado, 2.º delta
#   PAL_*  salida de cajas al paletizador (con tope y zonas), robot de pallets, envolvedora, etiquetadora y cámara A-611
import sys, math, json
sys.argv.append('noexport')
g={}; exec(open('/home/claude/cad/modelo_aguas_arriba.py').read(),g)
cq=g['cq']; box=g['box']; cylz=g['cylz']; cyl_pts=g['cyl_pts']; sph=g['sph']; cone=g['cone']
U=g['U']; pipe=g['pipe']; label=g['label']
C=dict(g['C']); C.update({'banda':(0.12,0.13,0.14),'botella':(0.96,0.96,0.96),'tapa':(0.15,0.45,0.75),
   'carton':(0.72,0.56,0.36),'madera':(0.68,0.52,0.32),'seguridad':(0.98,0.78,0.05),'robotn':(0.95,0.6,0.1),
   'panel':(0.93,0.94,0.95),'film':(0.8,0.88,0.92),'actuador':(0.93,0.55,0.13),'sensor':(0.78,0.85,0.29),
   'zona':(0.98,0.9,0.2),'robot':(0.88,0.88,0.86),'neumatico':(0.6,0.65,0.7)})
P=[]   # (nombre, wp, color, grupo, descripcion)
def add(n,w,c,gr,d): P.append((n,w,c,gr,d))
G={}   # geometría para la física: centro y dimensiones
def zona(n,x0,x1,y0,y1,z0,z1,d):
    add(n,box(x0,x1,y0,y1,z0,z1),'zona','zona',d)
    G[n]=[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,x1-x0,y1-y0,z1-z0]

def transportador(x0,x1,y0,y1,ztop,eje='x',paso=800,sin_riel_izq_hasta=None):
    sup=box(x0,x1,y0,y1,ztop-20,ztop)
    if eje=='x':
        est=U(box(x0,x1,y1+5,y1+25,ztop-50,ztop+5),box(x0,x1,y0-25,y0-5,ztop-50,ztop+5))
        x=x0+60
        while x<x1:
            for y in (y0-15,y1+15): est=est.union(box(x-20,x+20,y-20,y+20,0,ztop-50))
            x+=paso
    else:
        ya=y0 if sin_riel_izq_hasta is None else sin_riel_izq_hasta
        est=U(box(x1+5,x1+25,y0,y1,ztop-50,ztop+5),box(x0-25,x0-5,ya,y1,ztop-50,ztop+5))
        y=y0+60
        while y<y1:
            for x in (x0-15,x1+15): est=est.union(box(x-20,x+20,y-20,y+20,0,ztop-50))
            y+=paso
    return sup,est
def botella(x,y,z):
    return U(cylz(70,x,y,z,z+150),cone(70,30,x,y,z+150,z+190),cylz(30,x,y,z+190,z+205))

# =================== BOT: LÍNEA DE BOTELLAS ===================
YB=-2000; ZB=900
XB1=2360                     # fin de la banda X; empieza la banda que sube a la celda
sup,est=transportador(-100,XB1,YB-75,YB+75,ZB)
add('BOT_BANDA',sup,'banda','colision','Banda de botellas M-233 (+X), cara superior Z = 900. Collision Body Box + Transport Surface TS_M233')
G['BOT_BANDA']=[(-100+XB1)/2,YB,ZB-10,XB1+100,150,20]
add('BOT_BANDA_ESTRUCTURA',est,'acero','visual','Rieles y patas de la banda de botellas')
add('BOT_MOTOR_M233',U(box(-160,-60,YB+100,YB+180,820,920),cyl_pts(100,(-110,YB+180,870),(-110,YB+340,870))),'motor','visual','Motorreductor M-233 (mueve las dos bandas de botellas)')
add('BOT_DESENREDADOR',U(cylz(700,-450,YB-600,0,1300).cut(cylz(680,-450,YB-600,600,1301)),box(-300,-200,YB-300,YB-80,900,960),box(-200,-120,YB-160,YB-80,900,960)),'acero','visual','Ordenador de botellas PEAD vacías; la fuente SRC_BOTELLA crea las botellas a su salida')
add('BOT_BOTELLA',botella(-20,YB,ZB),'botella','movil','Plantilla de botella (Ø70 × 205). Rigid Body 0,1 kg + Collision Body Cylinder, categoría 1. La copia SRC_BOTELLA')
G['BOT_BOTELLA']=[-20,YB,ZB+102.5,70,70,205]
# U-233 llenadora y tapadora (estación en X = 1085)
X233=650; XST=1085
add('BOT_U233_BASE',U(box(X233-550,X233+550,YB-1000,YB-130,0,820),cylz(780,X233,YB-520,820,880)),'acero','visual','Bastidor de la llenadora U-233')
car=cylz(860,X233,YB-520,1150,1220)
for k in range(12):
    a=math.radians(k*30); x=X233+380*math.cos(a); y=YB-520+380*math.sin(a)
    car=car.union(cylz(40,x,y,1060,1150)).union(cylz(70,x,y,1220,1300))
add('BOT_U233_CARRUSEL',U(car,cylz(80,X233,YB-520,880,1150),cylz(500,X233,YB-520,1300,1550)),'acero','movil','Carrusel de 12 válvulas con tanque pulmón (puede girar con Hinge Joint)')
add('BOT_U233_LLENADO_TAPADO',U(box(XST-70,XST-10,YB+260,YB+330,0,1500),box(XST-70,XST+60,YB-60,YB+330,1440,1500),cylz(50,XST,YB,1250,1440),cylz(120,XST,YB,1200,1250),cylz(300,XST-10,YB+180,1500,1700)),'tapa','visual','Cabezal de llenado y tapado sobre la estación (la botella se detiene debajo)')
add('BOT_TOPE',U(box(XST+35,XST+55,YB+50,YB+210,950,1000),cyl_pts(16,(XST+45,YB+210,975),(XST+45,YB+270,975))),'actuador','movil','Tope lateral XY-233B: sale en −Y 160 mm y detiene la botella en la estación. Rigid Body + Collision Body Box + Sliding Joint en −Y')
G['BOT_TOPE']=[XST+45,YB+130,975,20,160,50]
add('BOT_CILINDRO_TOPE',U(cyl_pts(40,(XST+45,YB+270,975),(XST+45,YB+430,975)),box(XST+25,XST+65,YB+410,YB+450,0,960)),'neumatico','visual','Cilindro del tope de botellas')
zona('BOT_ZONA_YS233',XST-25,XST+5,YB-90,YB+90,930,970,'Collision Sensor CS_YS233 (botella en la estación de llenado), categoría 1')
zona('BOT_ZONA_DISP',-60,XST+30,YB-35,YB+35,930,990,'Enclavamiento de la fuente: una sola botella entre el ordenador y la estación')
add('BOT_U233_MANGA',U(box(1350,1750,YB-250,YB+250,820,1350).cut(box(1340,1760,YB-110,YB+110,800,1280)),cylz(400,1550,YB+500,1000,1100),box(1500,1600,YB+250,YB+500,1000,1100)),'actuador','visual','Túnel de manga termoencogible con su bobina')
add('BOT_ROT_U233',U(label('U-233 Llenadora de botellas',X233+250,YB-1080,1650,90),label('Llenado - tapado - manga · 6.000 bot/h',X233+250,YB-1080,1510,55)),'texto','texto','Rótulo U-233')
add('BOT_TUB_U227_U233',pipe(50,[(-200,YB,400),(-200,YB,1700),(-200,YB-520,1700),(X233,YB-520,1700),(X233,YB-520,1550)]),'acero','visual','Producto de U-227 a la llenadora. Empalma con la tubería existente en (−200, −2000, 400)')
# U-234 inspección y báscula de botellas
X234=1950; XW=2250
add('BOT_U234_INSPECCION',U(box(X234-200,X234+200,YB-260,YB+260,880,1500).cut(box(X234-210,X234+210,YB-110,YB+110,870,1290)),box(X234-60,X234+60,YB-330,YB-260,1150,1250)),'oscuro','visual','Túnel de inspección de botellas U-234 (visión de tapa y etiqueta, metales)')
add('BOT_U234_BASCULA',U(box(XW-100,XW+100,YB-70,YB+70,860,875),box(XW-95,XW-65,YB+300,YB+330,0,1150),box(XW-110,XW-50,YB+290,YB+340,1150,1230)),'acero','visual','Báscula de botellas (WT-234 en receta Y3) con indicador')
zona('BOT_ZONA_YS234C',XW-45,XW+75,YB-90,YB+90,1050,1070,'Collision Sensor CS_YS234C (botella en la báscula), categoría 1; ancha en X por la latencia OPC')
add('BOT_EXPULSOR',U(box(XW-40,XW+80,YB+110,YB+150,930,1010),cyl_pts(16,(XW,YB+150,970),(XW,YB+260,970))),'actuador','movil','Paleta del expulsor XY-234B: empuja en −Y 300 mm la botella rechazada. Rigid Body + Collision Body Box + Sliding Joint en −Y')
G['BOT_EXPULSOR']=[XW+20,YB+130,970,120,40,80]
add('BOT_CILINDRO_EXPULSOR',U(cyl_pts(50,(XW,YB+260,970),(XW,YB+480,970)),box(XW-20,XW+20,YB+460,YB+500,0,950)),'neumatico','visual','Cilindro del expulsor de botellas')
rb=box(XW-140,XW+140,YB-460,YB-130,500,880).cut(box(XW-135,XW+135,YB-455,YB-135,505,881))
for x in (XW-135,XW+110):
    for y in (YB-455,YB-160): rb=rb.union(box(x,x+25,y,y+25,0,500))
add('BOT_CAJA_RECHAZO',rb,'rojo','colision','Caja de rechazo de botellas (Collision Body Mesh)')
zona('BOT_ZONA_YS234D',XW-120,XW+120,YB-430,YB-160,520,580,'Collision Sensor CS_YS234D (botella rechazada), categoría 1')
add('BOT_ROT_U234',label('U-234 Inspección y pesaje',X234+100,YB-340,1680,70),'texto','texto','Rótulo U-234 botellas')
# subida a la celda U-242 por el sur (banda en +Y)
YT1=-300
sup2,est2=transportador(XB1,2500,YB-75,YT1,ZB,eje='y',paso=500,sin_riel_izq_hasta=YB+100)
add('BOT_BANDA_SUBIDA',sup2,'banda','colision','Banda de botellas que sube a la celda U-242 (+Y, misma señal M-233). Collision Body Box + Transport Surface TS_M233B')
G['BOT_BANDA_SUBIDA']=[(XB1+2500)/2,(YB-75+YT1)/2,ZB-10,2500-XB1,YT1-(YB-75),20]
add('BOT_BANDA_SUBIDA_ESTRUCTURA',est2,'acero','visual','Estructura de la banda de subida')
gu=U(box(2505,2520,YB-90,YT1,ZB,ZB+100),box(2345,2360,YB+90,YT1,ZB,ZB+100),box(XB1,2520,YT1,YT1+15,ZB,ZB+100))
add('BOT_GUIAS',gu,'acero','colision','Guías laterales y tope final de la subida (la botella que llega por X choca con la guía y sube). Collision Body Mesh')
zona('BOT_ZONA_YS242C',2370,2490,-400,-320,930,970,'Collision Sensor CS_YS242C (botella en la zona de pick del delta 2), categoría 1')
zona('BOT_ZONA_PICK',2370,2490,-380,YT1,905,1000,'Volumen del Object Sink SNK_PICK_BOT (el delta 2 retira la botella)')

# =================== CEL: CAMBIOS EN LA CELDA U-242 ===================
def malla(axis,c,a0,a1,z0,z1,huecos=()):
    def B(r0,r1,zz0,zz1): return box(c-3,c+3,r0,r1,zz0,zz1) if axis=='x' else box(r0,r1,c-3,c+3,zz0,zz1)
    parts=[B(a0,a1,z0,z0+20),B(a0,a1,z1-20,z1)]
    a=a0+75
    while a<a1-40: parts.append(B(a-3,a+3,z0,z1)); a+=150
    z=z0+150
    while z<z1-40: parts.append(B(a0,a1,z-3,z+3)); z+=150
    w=parts[0]
    for p in parts[1:]: w=w.union(p)
    for h in huecos: w=w.cut(h)
    return w
def post(x,y): return box(x-20,x+20,y-20,y+20,0,2000)
cer=None
for x in (2150,2650,3150):
    for y in (-700,700): cer=post(x,y) if cer is None else cer.union(post(x,y))
cer=U(cer,post(2150,0),post(3150,-400),post(3150,400))
pw=malla('x',2150,-700,700,200,2000,[box(2140,2160,-210,210,780,1060)])
ps=malla('y',-700,2150,3150,200,2000,[box(2610,2990,-710,-690,740,960),box(2330,2540,-710,-690,760,1200)])
pn=malla('y',700,2150,3150,200,2000,[box(2610,2990,690,710,740,960)])
pe=U(malla('x',3150,-700,-400,200,2000),malla('x',3150,400,700,200,2000))
add('CEL_CERCO',U(cer,pw,ps,pn,pe),'seguridad','visual','Cerco de la celda U-242 con abertura sur para la banda de botellas (reemplaza a CERCO_CELDA)')
add('CEL_MOTOR_M232',U(box(2340,2460,180,260,800,920),cyl_pts(110,(2400,260,860),(2400,460,860))),'motor','visual','Motorreductor M-232 movido al lado +Y para dejar pasar la banda de botellas (reemplaza a MOTOR_M232)')
# segundo delta para botellas, colgado del mismo pórtico
cx,cy,sc=2380,-470,0.55
rob=U(cylz(500*sc,cx,cy,1950,2050),box(2330,2620,-560,-380,2050,2100))
plat_z=1150
for a in (105,225,345):
    r=math.radians(a); ux,uy=math.cos(r),math.sin(r)
    mx,my=cx+200*sc*ux,cy+200*sc*uy
    rob=rob.union(box(mx-60,mx+60,my-60,my+60,1880,1960))
    tip=(cx+430*sc*ux,cy+430*sc*uy,1830)
    rob=rob.union(cyl_pts(44,(cx+230*sc*ux,cy+230*sc*uy,1900),tip))
    tx,ty=-uy,ux
    for s in (-30,30):
        a0=(tip[0]+s*tx,tip[1]+s*ty,tip[2]); a1=(cx+60+60*ux+s*tx,cy+120+60*uy+s*ty,plat_z+30)
        rob=rob.union(cyl_pts(16,a0,a1))
rob=U(rob,cylz(130,cx+60,cy+120,plat_z,plat_z+30),cylz(36,cx+60,cy+120,plat_z-40,plat_z))
add('CEL_DELTA_BOTELLAS',rob,'robot','visual','Delta 2 (botellas), colgado del pórtico. El delta 1 existente queda para vasos. Solo visual: el robot real se simula en RobotStudio')
add('CEL_ROT_DELTAS',U(label('Delta 1 · vasos',2560,705,2250,70),label('Delta 2 · botellas',2560,-705,2250,70)),'texto','texto','Rótulos de los deltas')

# =================== PAL: SALIDA DE CAJAS Y PALETIZADO ===================
YS0,YS1=790,2500
sup3,est3=transportador(2650,2950,YS0,YS1,800,eje='y')
add('PAL_BANDA_SALIDA',sup3,'banda','colision','Banda de salida de cajas M-241 (+Y) de U-242 al paletizador, cara superior Z = 800. Collision Body Box + Transport Surface TS_M241')
G['PAL_BANDA_SALIDA']=[2800,(YS0+YS1)/2,790,300,YS1-YS0,20]
add('PAL_BANDA_SALIDA_ESTRUCTURA',est3,'acero','visual','Estructura de la banda de salida')
add('PAL_MOTOR_M241',U(box(2985,3065,YS1-100,YS1,720,820),cyl_pts(100,(3065,YS1-50,770),(3245,YS1-50,770))),'motor','visual','Motorreductor M-241')
add('PAL_TOPE_FINAL',box(2650,2950,YS1,YS1+30,800,900),'oscuro','colision','Tope fijo al final de la banda de salida: la caja espera al robot de pallets. Collision Body Box')
G['PAL_TOPE_FINAL']=[2800,YS1+15,850,300,30,100]
zona('PAL_ZONA_YS241',2700,2900,YS1-130,YS1-5,830,870,'Collision Sensor CS_YS241 (caja lista para paletizar), categoría 2')
zona('PAL_ZONA_PICK',2680,2920,YS1-200,YS1,800,900,'Volumen del Object Sink SNK_PALET (el robot de pallets toma la caja)')
XP0,XP1=1200,2200
rod=box(XP0-40,XP0,1400,6300,300,400).union(box(XP1,XP1+40,1400,6300,300,400))
y=1450
while y<6300: rod=rod.union(cyl_pts(60,(XP0,y,370),(XP1,y,370))); y+=150
for y in range(1500,6300,800):
    for x in (XP0-30,XP1+10): rod=rod.union(box(x,x+20,y-20,y+20,0,300))
add('PAL_TRANSPORTADOR_PALLETS',rod,'acero','visual','Transportador de rodillos de pallets: magazín → paletizado → envolvedora → etiquetado → cámara')
def pallet(xc,yc,z):
    p=U(*[box(xc-600,xc+600,yc-500+k*450,yc-500+k*450+100,z,z+22) for k in range(3)])
    p=U(p,*[box(xc-600+k*540,xc-600+k*540+120,yc-500,yc+500,z+22,z+122) for k in range(3)])
    return U(p,*[box(xc-600,xc+600,yc-500+k*170,yc-500+k*170+100,z+122,z+144) for k in range(6)])
XPc=(XP0+XP1)/2
add('PAL_PALLETS_VACIOS',U(*[pallet(XPc,1900,400+k*144) for k in range(5)]),'madera','visual','Magazín de pallets vacíos')
add('PAL_PALLET_PALETIZANDO',pallet(XPc,2950,400),'madera','visual','Pallet en la estación de paletizado')
for k in range(3):
    capa=None
    for i in range(4):
        for j in range(5):
            b=box(XPc-520+i*260,XPc-520+i*260+255,2950-450+j*180,2950-450+j*180+175,544+k*82,544+k*82+80)
            capa=b if capa is None else capa.union(b)
    add(f'PAL_CAPA_{k+1}',capa,'carton','visual',f'Capa {k+1} de cajas sobre el pallet (se puede mostrar u ocultar según el conteo)')
XR,YR=2800,3150
rob=U(cylz(700,XR,YR,0,250),cylz(560,XR,YR,250,650),box(XR-250,XR+250,YR-250,YR+250,650,1000))
sh=(XR,YR,950); el=(XR-150,YR+80,1950); wr=(XR-1050,YR-120,1850)
rob=U(rob,cyl_pts(200,sh,el),cyl_pts(140,(XR+120,YR,900),(XR-30,YR+80,1990)),cyl_pts(160,el,wr),cyl_pts(80,(XR,YR,1000),(XR-150,YR+80,1800)),
      sph(260,el),cylz(140,wr[0],wr[1],1500,wr[2]+60),box(wr[0]-200,wr[0]+200,wr[1]-150,wr[1]+150,1420,1500))
for dx in (-180,-60,60,180): rob=rob.union(box(wr[0]+dx-15,wr[0]+dx+15,wr[1]-140,wr[1]+140,1300,1420))
add('PAL_ROBOT_IRB460',rob,'robotn','visual','Robot paletizador de 4 ejes (forma de referencia del ABB IRB 460). Solo visual')
def cerca(x0,y0,x1,y1,huecos=()):
    L=math.hypot(x1-x0,y1-y0); n=max(1,int(L//1000)); w=None
    for k in range(n+1):
        x=x0+(x1-x0)*k/n; y=y0+(y1-y0)*k/n
        p=box(x-25,x+25,y-25,y+25,0,2000); w=p if w is None else w.union(p)
    for z in (300,1000,1700,1980):
        r=box(x0-10,x0+10,min(y0,y1),max(y0,y1),z,z+20) if x0==x1 else box(min(x0,x1),max(x0,x1),y0-10,y0+10,z,z+20)
        w=w.union(r)
    for h in huecos: w=w.cut(h)
    return w
add('PAL_CERCO',U(cerca(1000,2300,3600,2300,[box(XP0-130,XP1+130,2280,2320,0,1700),box(2620,2980,2280,2320,0,1700)]),
      cerca(3600,2300,3600,3900),cerca(3600,3900,1000,3900,[box(XP0-130,XP1+130,3880,3920,0,1700)]),cerca(1000,3900,1000,2300)),'seguridad','visual','Cerco del paletizador')
add('PAL_ROT_U241',U(label('U-241 Paletizado',3610,3100,2300,110,'YZ'),label('Robot IRB 460 · 1.200 cajas/h',3610,3100,2150,60,'YZ')),'texto','texto','Rótulo U-241')
YE=4900
env=U(cylz(1700,XPc,YE,0,120).cut(box(XP0-40,XP1+40,YE-900,YE+900,0,121)),box(XPc-900,XPc-760,YE+650,YE+790,0,2700),box(XPc-1000,XPc-660,YE+560,YE+880,0,150),
      box(XPc-760,XPc-560,YE+620,YE+820,1400,1650),cyl_pts(40,(XPc-560,YE+720,1525),(XPc+800,YE+720,1525)))
add('PAL_ENVOLVEDORA',env,'actuador','visual','Envolvedora de film estirable')
add('PAL_PALLET_ENVUELTO',U(pallet(XPc,YE,400),box(XPc-560,XPc+560,YE-470,YE+470,544,1500)),'film','visual','Pallet terminado envuelto en film')
add('PAL_ETIQUETADORA',U(box(XP1+250,XP1+650,YE+800,YE+1100,0,1300),box(XP1+120,XP1+250,YE+900,YE+1000,1000,1080)),'oscuro','visual','Etiquetadora de pallets GS1-128 (SSCC)')
add('PAL_ROT_ENV',U(label('Envolvedora',XPc,YE-950,2000,90),label('Etiqueta GS1-128 (SSCC)',XP1+450,YE+780,1450,55)),'texto','texto','Rótulos de envolvedora y etiquetadora')
Y0C,Y1C,X0C,X1C,HC=6000,9000,-600,4000,3200
cam=U(box(X0C,X1C,Y0C,Y0C+150,0,HC),box(X0C,X1C,Y1C-150,Y1C,0,HC),box(X0C,X0C+150,Y0C,Y1C,0,HC),box(X1C-150,X1C,Y0C,Y1C,0,HC)).cut(box(XP0-80,XP1+80,Y0C-10,Y0C+160,0,2200))
add('PAL_A611_CAMARA',cam,'panel','visual','Cámara A-611 (2-6 °C), sin techo para ver adentro')
add('PAL_A611_CORTINA',U(*[box(XP0-60+k*100,XP0-60+k*100+90,Y0C+60,Y0C+70,200,2200) for k in range(12)]),'film','visual','Cortina de tiras')
add('PAL_A611_EVAPORADOR',U(box(1300,2300,Y1C-750,Y1C-150,2500,3000),*[cyl_pts(380,(x,Y1C-760,2750),(x,Y1C-790,2750)) for x in (1550,2050)]),'frio','visual','Evaporador')
alm=None
for x in (300,3100):
    for y in (7000,8000):
        p=U(pallet(x,y,0),box(x-560,x+560,y-470,y+470,144,1250)); alm=p if alm is None else alm.union(p)
add('PAL_A611_PALLETS',alm,'film','visual','Pallets almacenados')
add('PAL_ROT_A611',U(label('A-611 Cámara 2-6 °C',(X0C+X1C)/2,Y0C-10,2700,140),label('Liberación 24 h (Y1, Y2) · 48 h (Y3)',(X0C+X1C)/2,Y0C-10,2500,70)),'texto','texto','Rótulo A-611')
add('PAL_PISO',box(-700,4100,1100,9200,-20,0),'piso','visual','Piso del paletizado y la cámara')
add('BOT_PISO',box(-200,3600,-2800,-1100,-20,0),'piso','visual','Piso de la línea de botellas')

if __name__=='__main__':
    import os
    grupos={'KUAJO_L1_BOTELLAS_V2':'BOT_','KUAJO_L1_CELDA_V2':'CEL_','KUAJO_L1_PALETIZADO_V2':'PAL_'}
    info=[]
    for an,pre in grupos.items():
        asm=cq.Assembly(name=an)
        for n,w,c,gr,d in P:
            if n.startswith(pre): asm.add(w,name=n,color=cq.Color(*C[c]))
        asm.save(an+'.step'); print(an,os.path.getsize(an+'.step'))
    for n,w,c,gr,d in P:
        b=w.val().BoundingBox(); info.append(dict(nombre=n,grupo=gr,descripcion=d,bbox=[round(v) for v in (b.xmin,b.xmax,b.ymin,b.ymax,b.zmin,b.zmax)]))
    json.dump(dict(piezas=info,G=G),open('fin_linea2.json','w'),ensure_ascii=False,indent=1)
    print(len(P),'piezas')
