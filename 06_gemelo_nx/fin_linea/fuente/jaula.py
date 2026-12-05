# CEL_JAULA: cerco nuevo de la celda U-242 (reemplaza a CEL_CERCO)
#  - sin poste en el paso de los vasos (el poste (2150,0) atravesaba la banda M-232)
#  - muro sur en Y = -880: encierra el magazín de cajas, el motor M-242 y la banda de cajas
#  - aberturas enmarcadas (dintel + jambas) para vasos (oeste), botellas y cajas (sur/norte), motor M-242 (este)
import cadquery as cq
def box(x0,x1,y0,y1,z0,z1): return cq.Workplane().box(x1-x0,y1-y0,z1-z0,centered=False).translate((x0,y0,z0))
def U(*ws):
    r=ws[0]
    for w in ws[1:]: r=r.union(w)
    return r
X0,X1,YS,YN=2150,3150,-880,700
Z0,Z1=200,2000
def malla(axis,c,a0,a1,huecos=()):
    def B(r0,r1,zz0,zz1): return box(c-3,c+3,r0,r1,zz0,zz1) if axis=='x' else box(r0,r1,c-3,c+3,zz0,zz1)
    parts=[B(a0,a1,Z0,Z0+20),B(a0,a1,Z1-20,Z1)]
    a=a0+75
    while a<a1-40: parts.append(B(a-3,a+3,Z0,Z1)); a+=150
    z=Z0+150
    while z<Z1-40: parts.append(B(a0,a1,z-3,z+3)); z+=150
    w=U(*parts)
    for h in huecos: w=w.cut(h)
    return w
def post(x,y): return box(x-20,x+20,y-20,y+20,0,Z1)
def marco(axis,c,a0,a1,z0,z1):
    # jambas y dintel de 40 mm alrededor de una abertura
    if axis=='x':
        return U(box(c-20,c+20,a0-40,a0,0,z1+40),box(c-20,c+20,a1,a1+40,0,z1+40),box(c-20,c+20,a0-40,a1+40,z1,z1+40))
    return U(box(a0-40,a0,c-20,c+20,0,z1+40),box(a1,a1+40,c-20,c+20,0,z1+40),box(a0-40,a1+40,c-20,c+20,z1,z1+40))
def hueco(axis,c,a0,a1,z0,z1):
    return box(c-30,c+30,a0,a1,z0,z1) if axis=='x' else box(a0,a1,c-30,c+30,z0,z1)
A=[]  # aberturas: (eje, plano, a0, a1, z0, z1)
A.append(('x',X0,-260,260,0,1100))       # vasos (banda M-232 y su estructura llegan a Y ±185, Z 905)
A.append(('y',YS,2300,2570,0,1250))      # botellas (banda de subida + guías X 2335..2525, botella hasta Z 1110)
A.append(('y',YN,2580,3020,0,1660))      # cajas hacia el paletizador; la cortina de luz existente (Z 740..1640) guarda la abertura
A.append(('x',X1,-830,-660,690,850))     # eje del motor M-242
huecos=[hueco(*a) for a in A]
paneles=[malla('x',X0,YS,YN,huecos),malla("x",X1,YS,-400,huecos),malla("x",X1,400,YN,huecos),
         malla('y',YS,X0,X1,huecos),malla('y',YN,X0,X1,huecos)]
postes=[post(x,y) for x,y in [(X0,YS),(X0,YN),(X1,YS),(X1,YN),(X1,-420),(X1,420),(X0,-570),(X0,450),
                               (2900,YS),(2580-60,YN)]]
marcos=[marco(*a) for a in A[:3]]
jaula=U(*paneles,*postes,*marcos)
for a in A: jaula=jaula.cut(hueco(*a))

if __name__=='__main__':
    import sys
    d=cq.importers.importStep('piezas/PUERTA_CELDA.step').val()
    print('choque puerta',jaula.val().intersect(d).Volume())
    asm=cq.Assembly(name='KUAJO_L1_JAULA_V3')
    asm.add(jaula,name='CEL_JAULA',color=cq.Color(0.98,0.78,0.05))
    asm.save('KUAJO_L1_JAULA_V3.step')
    cq.exporters.export(jaula,'jaula.stl',tolerance=2)
