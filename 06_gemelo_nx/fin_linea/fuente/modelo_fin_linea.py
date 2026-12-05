# Modelo CAD ilustrativo de la parte que falta del FIN DE LÍNEA (se suma sin tocar lo existente):
#   U-233 llenadora de botellas (llenado, tapado, manga) + U-234 inspección de botellas -> transferencia a U-242
#   U-241 paletizado (robot IRB 460, envolvedora, etiqueta GS1-128) -> A-611 cámara 2-6 °C
# Mismas unidades y origen que modelo.py. Prefijo FL_.
import sys, math, json
sys.argv.append('noexport')
g={}; exec(open('/home/claude/cad/modelo_aguas_arriba.py').read(),g)
cq=g['cq']; box=g['box']; cylz=g['cylz']; cyl_pts=g['cyl_pts']; sph=g['sph']; cone=g['cone']
U=g['U']; pipe=g['pipe']; valve=g['valve']; label=g['label']; V=g['V']
C=dict(g['C']); C.update({'banda':(0.12,0.13,0.14),'botella':(0.96,0.96,0.96),'tapa':(0.15,0.45,0.75),
   'carton':(0.72,0.56,0.36),'madera':(0.68,0.52,0.32),'seguridad':(0.98,0.78,0.05),'robot':(0.95,0.6,0.1),
   'panel':(0.93,0.94,0.95),'film':(0.8,0.88,0.92),'actuador':(0.93,0.55,0.13),'sensor':(0.78,0.85,0.29)})
P=[]
def add(n,w,c,d): P.append(('FL_'+n,w,c,d))

def transportador(x0,x1,y0,y1,ztop,eje='x',paso=800):
    """banda (superficie) + estructura con rieles y patas"""
    sup=box(x0,x1,y0,y1,ztop-20,ztop)
    if eje=='x':
        est=U(box(x0,x1,y1+5,y1+25,ztop-50,ztop+5),box(x0,x1,y0-25,y0-5,ztop-50,ztop+5))
        x=x0+60
        while x<x1:
            for y in (y0-15,y1+15): est=est.union(box(x-20,x+20,y-20,y+20,0,ztop-50))
            x+=paso
    else:
        est=U(box(x1+5,x1+25,y0,y1,ztop-50,ztop+5),box(x0-25,x0-5,y0,y1,ztop-50,ztop+5))
        y=y0+60
        while y<y1:
            for x in (x0-15,x1+15): est=est.union(box(x-20,x+20,y-20,y+20,0,ztop-50))
            y+=paso
    return sup,est
def botella(x,y,z):
    return U(cylz(70,x,y,z,z+150),cone(70,30,x,y,z+150,z+190),cylz(30,x,y,z+190,z+205))
def tapa(x,y,z): return cylz(36,x,y,z+205,z+222)

# =================== LÍNEA DE BOTELLAS (Y3) ===================
YB=-2000; ZB=900                      # eje y altura de la banda de botellas (igual que la de vasos)
sup,est=transportador(-100,2780,YB-75,YB+75,ZB)
add('BANDA_BOTELLAS',sup,'banda','Banda de botellas de U-233 a U-234 (cara superior Z = 900)')
add('BANDA_BOTELLAS_ESTRUCTURA',est,'acero','Rieles y patas de la banda de botellas')
add('MOTOR_BANDA_BOTELLAS',U(box(2700,2800,YB-180,YB-100,820,920),cyl_pts(100,(2750,YB-180,870),(2750,YB-340,870))),'motor','Motorreductor de la banda de botellas')
# alimentación de botellas PEAD vacías
add('DESENREDADOR_BOTELLAS',U(cylz(700,150,YB-600,0,1300).cut(cylz(680,150,YB-600,600,1301)),box(100,200,YB-300,YB-80,900,960)),'acero','Ordenador (desenredador) de botellas PEAD vacías que alimenta la banda')
# U-233 llenadora rotativa
X233=650
llen=U(box(X233-550,X233+550,YB-650,YB+450,0,820).cut(box(X233-560,X233+560,YB-90,YB+90,820-1,821)),cylz(900,X233,YB-380,820,880))
add('U233_BASE',llen,'acero','Bastidor de la llenadora de botellas U-233')
car=cylz(860,X233,YB-380,1150,1220)
for k in range(12):
    a=math.radians(k*30); x=X233+380*math.cos(a); y=YB-380+380*math.sin(a)
    car=car.union(cylz(40,x,y,1060,1150)).union(cylz(70,x,y,1220,1300))
car=U(car,cylz(80,X233,YB-380,880,1150),cylz(500,X233,YB-380,1300,1550))
add('U233_CARRUSEL',car,'acero','Carrusel de 12 válvulas de llenado (Hinge Joint en Z para animarlo) con tanque pulmón superior')
add('U233_CAPSULADORA',U(cylz(420,X233+430,YB+0,1100,1180),cylz(60,X233+430,YB,1180,1500),box(X233+330,X233+530,YB-100,YB+100,1500,1650),cone(300,120,X233+430,YB+250,1200,1500)),'tapa','Cabezal tapador (capsuladora) con tolva de tapas')
add('U233_MANGA',U(box(1450,1850,YB-250,YB+250,820,1350).cut(box(1440,1860,YB-110,YB+110,880,1250)),cylz(400,1650,YB+500,1000,1100),box(1600,1700,YB+250,YB+500,1000,1100)),'actuador','Túnel de manga termoencogible (etiqueta sleeve) con bobina')
add('ROT_U233',U(label('U-233 Llenadora de botellas',X233+300,YB-1080,1600,90),label('Llenado - tapado - manga · 6.000 bot/h',X233+300,YB-1080,1460,55)),'texto','Rótulo U-233')
# producto desde U-227: continúa la tubería existente que termina en (-200, -2000, 400)
add('TUB_U227_U233',pipe(50,[(-200,YB,400),(-200,YB,1700),(-200,YB-380,1700),(X233,YB-380,1700),(X233,YB-380,1550)]),'acero','Producto madurado de U-227 al tanque de la llenadora. Empalma con la tubería existente en (−200, −2000, 400)')
# U-234 inspección de botellas
X234=2150
ins=U(box(X234-200,X234+200,YB-260,YB+260,880,1500).cut(box(X234-210,X234+210,YB-110,YB+110,890,1250)),box(X234-60,X234+60,YB-330,YB-260,1150,1250),box(X234-60,X234+60,YB+260,YB+330,1150,1250))
add('U234B_INSPECCION',ins,'oscuro','Túnel de inspección de botellas U-234 (volumen, metales y visión de tapa y etiqueta)')
add('U234B_EXPULSOR',U(box(2450,2490,YB-160,YB-120,905,960),cyl_pts(50,(2470,YB-160,930),(2470,YB-420,930))),'actuador','Expulsor de botellas rechazadas')
rb=box(2350,2600,YB+150,YB+450,500,880).cut(box(2355,2595,YB+155,YB+445,505,881))
for x in (2355,2570):
    for y in (YB+155,YB+420): rb=rb.union(box(x,x+25,y,y+25,0,500))
add('CAJA_RECHAZO_BOTELLAS',rb,'rojo','Caja de rechazo de botellas')
add('ROT_U234B',label('U-234 Inspección botellas',X234,YB-340,1650,70),'texto','Rótulo U-234 botellas')
bot=None
for x in (60,260,1100,1300,1550,1750,2000,2300,2600):
    b=U(botella(x,YB,ZB),tapa(x,YB,ZB)) if x>1000 else botella(x,YB,ZB)
    bot=b if bot is None else bot.union(b)
add('BOTELLAS_MUESTRA',bot,'botella','Botellas de muestra sobre la banda (visual; la plantilla para un Object Source es FL_BOTELLA)')
add('BOTELLA',botella(-20,YB,ZB),'botella','Plantilla de botella (Ø70 × 205). Para Rigid Body + Object Source si se anima la línea')
# transferencia a U-242 (sin abrir el cerco existente: termina fuera de él)
sup2,est2=transportador(2780,2940,YB-75,-1150,ZB,eje='y',paso=400)
add('BANDA_TRANSFERENCIA_U242',sup2,'banda','Transferencia de botellas inspeccionadas hacia el encajonado U-242')
add('BANDA_TRANSFERENCIA_ESTRUCTURA',est2,'acero','Estructura de la transferencia')
add('ROT_TRANSF',label('a encajonado U-242',2860,-1300,1150,55,'YZ'),'texto','Rótulo de la transferencia')

# =================== U-241 PALETIZADO ===================
# salida de cajas: continúa la banda de cajas existente (termina en Y = 750; rodillo hasta 780)
sup3,est3=transportador(2650,2950,790,2500,800,eje='y')
add('BANDA_SALIDA_CAJAS',sup3,'banda','Banda de salida de cajas de U-242 al paletizador (continúa la banda M-242, cara superior Z = 800)')
add('BANDA_SALIDA_ESTRUCTURA',est3,'acero','Estructura de la banda de salida de cajas')
cj=None
for y in (1200,1700,2250):
    b=box(2672,2928,y-87,y+87,802,882); cj=b if cj is None else cj.union(b)
add('CAJAS_MUESTRA',cj,'carton','Cajas llenas de muestra en la banda de salida')
# transportador de rodillos de pallets (de magazín vacío -> paletizado -> envolvedora -> etiqueta -> cámara)
XP0,XP1=1200,2200
rod=box(XP0-40,XP0,1400,6300,300,400).union(box(XP1,XP1+40,1400,6300,300,400))
y=1450
while y<6300:
    rod=rod.union(cyl_pts(60,(XP0,y,370),(XP1,y,370))); y+=150
for y in range(1500,6300,800):
    for x in (XP0-30,XP1+10): rod=rod.union(box(x,x+20,y-20,y+20,0,300))
add('TRANSPORTADOR_PALLETS',rod,'acero','Transportador de rodillos de pallets: magazín → paletizado → envolvedora → etiquetado → cámara A-611')
def pallet(xc,yc,z):
    p=U(*[box(xc-600,xc+600,yc-500+k*450,yc-500+k*450+100,z,z+22) for k in range(3)])
    p=U(p,*[box(xc-600+k*540,xc-600+k*540+120,yc-500,yc+500,z+22,z+122) for k in range(3)])
    p=U(p,*[box(xc-600,xc+600,yc-500+k*170,yc-500+k*170+100,z+122,z+144) for k in range(6)])
    return p
XPc=(XP0+XP1)/2
add('PALLETS_VACIOS',U(*[pallet(XPc,1900,400+k*144) for k in range(5)]),'madera','Magazín de pallets vacíos')
add('PALLET_PALETIZANDO',pallet(XPc,2950,400),'madera','Pallet en la estación de paletizado')
capas=None
for k in range(3):
    for i in range(4):
        for j in range(5):
            b=box(XPc-520+i*260,XPc-520+i*260+255,2950-450+j*180,2950-450+j*180+175,544+k*82,544+k*82+80)
            capas=b if capas is None else capas.union(b)
add('CAJAS_PALLET',capas,'carton','Tres capas de cajas ya paletizadas (patrón 4 × 5)')
# robot paletizador IRB 460 (4 ejes) entre la banda de cajas y el pallet
XR,YR=2800,3150
rob=U(cylz(700,XR,YR,0,250),cylz(560,XR,YR,250,650),box(XR-250,XR+250,YR-250,YR+250,650,1000))
sh=(XR,YR,950); el=(XR-150,YR+80,1950); wr=(XR-1050,YR-120,1850)
rob=U(rob,cyl_pts(200,sh,el),cyl_pts(140,(XR+120,YR,900),(XR-30,YR+80,1990)),cyl_pts(160,el,wr),cyl_pts(80,(XR,YR,1000),(XR-150,YR+80,1800)),
      sph(260,el),cylz(140,wr[0],wr[1],1500,wr[2]+60),box(wr[0]-200,wr[0]+200,wr[1]-150,wr[1]+150,1420,1500))
for dx in (-180,-60,60,180): rob=rob.union(box(wr[0]+dx-15,wr[0]+dx+15,wr[1]-140,wr[1]+140,1300,1420))
add('U241_ROBOT_IRB460',rob,'robot','Robot paletizador de 4 ejes (forma de referencia del ABB IRB 460) con pinza de horquilla. Solo visual')
# cerco del paletizador con aberturas para pallets y la banda de cajas
def cerca(x0,y0,x1,y1,huecos=()):
    L=math.hypot(x1-x0,y1-y0); n=max(1,int(L//1000)); w=None
    for k in range(n+1):
        x=x0+(x1-x0)*k/n; y=y0+(y1-y0)*k/n
        p=box(x-25,x+25,y-25,y+25,0,2000); w=p if w is None else w.union(p)
    for z in (300,1000,1700,1980):
        if x0==x1: r=box(x0-10,x0+10,min(y0,y1),max(y0,y1),z,z+20)
        else: r=box(min(x0,x1),max(x0,x1),y0-10,y0+10,z,z+20)
        w=w.union(r)
    for h in huecos: w=w.cut(h)
    return w
cer=U(cerca(1000,2300,3600,2300,[box(XP0-60,XP1+60,2280,2320,0,1700),box(2620,2980,2280,2320,0,1700)]),
      cerca(3600,2300,3600,3900),cerca(3600,3900,1000,3900,[box(XP0-60,XP1+60,3880,3920,0,1700)]),cerca(1000,3900,1000,2300))
add('U241_CERCO',cer,'seguridad','Cerco perimetral del paletizador con aberturas para pallets y cajas')
add('ROT_U241',U(label('U-241 Paletizado',3610,3100,2300,110,'YZ'),label('Robot IRB 460 · 1.200 cajas/h',3610,3100,2150,60,'YZ')),'texto','Rótulo U-241')
# envolvedora de film y etiquetadora GS1-128
YE=4500
env=U(cylz(1700,XPc,YE,0,120).cut(box(XP0-40,XP1+40,YE-900,YE+900,0,121)),box(XPc-900,XPc-760,YE+650,YE+790,0,2700),box(XPc-1000,XPc-660,YE+560,YE+880,0,150),
      box(XPc-760,XPc-560,YE+620,YE+820,1400,1650),cyl_pts(40,(XPc-560,YE+720,1525),(XPc+800,YE+720,1525)))
add('U241_ENVOLVEDORA',env,'actuador','Envolvedora de film estirable (mástil con carro y brazo)')
add('PALLET_ENVUELTO',U(pallet(XPc,YE,400),box(XPc-560,XPc+560,YE-470,YE+470,544,1500)),'film','Pallet terminado envuelto en film')
add('U241_ETIQUETADORA',U(box(XP1+250,XP1+650,YE+800,YE+1100,0,1300),box(XP1+120,XP1+250,YE+900,YE+1000,1000,1080)),'oscuro','Etiquetadora de pallets GS1-128 (SSCC) con su aplicador')
add('ROT_ENV',U(label('Envolvedora',XPc,YE-950,2000,90),label('Etiqueta GS1-128 (SSCC)',XP1+450,YE+780,1450,55)),'texto','Rótulos de envolvedora y etiquetadora')

# =================== A-611 CÁMARA 2-6 °C ===================
Y0C,Y1C,X0C,X1C,HC=5800,8800,200,3400,3200
cam=U(box(X0C,X1C,Y0C,Y0C+150,0,HC),box(X0C,X1C,Y1C-150,Y1C,0,HC),box(X0C,X0C+150,Y0C,Y1C,0,HC),box(X1C-150,X1C,Y0C,Y1C,0,HC))
cam=cam.cut(box(XP0-80,XP1+80,Y0C-10,Y0C+160,0,2200))
add('A611_CAMARA',cam,'panel','Cámara de producto terminado A-611 (2-6 °C): paneles aislados, sin techo para poder ver adentro')
add('A611_CORTINA',U(*[box(XP0-60+k*110,XP0-60+k*110+100,Y0C+60,Y0C+70,200,2200) for k in range(11)]),'film','Cortina de tiras en la puerta de la cámara')
add('A611_EVAPORADOR',U(box(1300,2300,Y1C-750,Y1C-150,2500,3000),*[cyl_pts(380,(x,Y1C-760,2750),(x,Y1C-790,2750)) for x in (1550,2050)]),'frio','Evaporador del sistema de frío')
alm=None
for x in (700,2900):
    for y in (6700,7700):
        p=U(pallet(x,y,0),box(x-560,x+560,y-470,y+470,144,1250)); alm=p if alm is None else alm.union(p)
add('A611_PALLETS',alm,'film','Pallets almacenados (liberación 24 h Y1/Y2, 48 h Y3)')
add('ROT_A611',U(label('A-611 Cámara 2-6 °C',(X0C+X1C)/2,Y0C-10,2700,140),label('Liberación 24 h (Y1, Y2) · 48 h (Y3)',(X0C+X1C)/2,Y0C-10,2500,70)),'texto','Rótulo A-611')

# =================== Pisos ===================
add('PISO',U(box(-200,3600,-2800,-1100,-20,0),box(-100,3900,1100,9000,-20,0)),'piso','Piso de la línea de botellas, del paletizador y de la cámara (junto al existente, sin traslape)')

if __name__=='__main__':
    asm=cq.Assembly(name='KUAJO_L1_FIN_LINEA'); info=[]
    for n,w,c,d in P:
        asm.add(w,name=n,color=cq.Color(*C[c])); b=w.val().BoundingBox()
        info.append(dict(nombre=n,descripcion=d,bbox=[round(v) for v in (b.xmin,b.xmax,b.ymin,b.ymax,b.zmin,b.zmax)]))
    asm.save('KUAJO_L1_FIN_LINEA.step'); json.dump(info,open('piezas_fl.json','w'),ensure_ascii=False,indent=1)
    import csv
    with open('piezas_fin_linea.csv','w',newline='',encoding='utf-8-sig') as f:
        wr=csv.writer(f,delimiter=';'); wr.writerow(['Pieza','Descripción','X min','X max','Y min','Y max','Z min','Z max'])
        for i in info: wr.writerow([i['nombre'],i['descripcion']]+i['bbox'])
    print(len(P),'piezas')
