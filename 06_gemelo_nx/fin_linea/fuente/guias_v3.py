# Guías de la subida de botellas separadas en 3 piezas (reemplazan a BOT_GUIAS):
#  la colisión automática (Box/Mesh) de BOT_GUIAS envolvía las tres guías como un bloque macizo en la esquina
#  y la botella se trababa; ahora solo BOT_GUIA_EXT y BOT_TOPE_FIN tienen Collision Body.
import cadquery as cq
def box(x0,x1,y0,y1,z0,z1): return cq.Workplane().box(x1-x0,y1-y0,z1-z0,centered=False).translate((x0,y0,z0))
YB,ZB,XB1,YT1=-2000,900,2360,-300
P=[('BOT_GUIA_EXT',box(2505,2520,YB-90,YT1,ZB,ZB+100),'Guía exterior de la subida (Collision Body Box). La botella que llega por X choca aquí y sube'),
   ('BOT_GUIA_INT',box(2345,2360,YB+90,YT1,ZB,ZB+100),'Guía interior (solo visual, sin colisión)'),
   ('BOT_TOPE_FIN',box(XB1,2520,YT1,YT1+15,ZB,ZB+100),'Tope final de la subida en la zona de pick del delta 2 (Collision Body Box)')]
asm=cq.Assembly(name='KUAJO_L1_GUIAS_V3')
for n,w,d in P: asm.add(w,name=n,color=cq.Color(0.62,0.64,0.66))
asm.save('KUAJO_L1_GUIAS_V3.step')
