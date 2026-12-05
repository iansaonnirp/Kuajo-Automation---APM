f={'__name__':'x'}; exec(open('modelo_fin_linea.py').read(),f)
cq=f['cq']; C=f['C']
bot={'BANDA_BOTELLAS','BANDA_BOTELLAS_ESTRUCTURA','MOTOR_BANDA_BOTELLAS','DESENREDADOR_BOTELLAS','U233_BASE','U233_CARRUSEL','U233_CAPSULADORA','U233_MANGA','ROT_U233','TUB_U227_U233','U234B_INSPECCION','U234B_EXPULSOR','CAJA_RECHAZO_BOTELLAS','ROT_U234B','BOTELLAS_MUESTRA','BOTELLA','BANDA_TRANSFERENCIA_U242','BANDA_TRANSFERENCIA_ESTRUCTURA','ROT_TRANSF'}
pisos=f['P'][-1][1]
A={'KUAJO_L1_BOTELLAS':[],'KUAJO_L1_PALETIZADO':[]}
for n,w,c,d in f['P']:
    k=n[3:]
    if k=='PISO': continue
    A['KUAJO_L1_BOTELLAS' if k in bot else 'KUAJO_L1_PALETIZADO'].append((n,w,c))
box=f['box']
A['KUAJO_L1_BOTELLAS'].append(('FL_PISO_BOTELLAS',box(-200,3600,-2800,-1100,-20,0),'piso'))
A['KUAJO_L1_PALETIZADO'].append(('FL_PISO_PALETIZADO',box(-100,3900,1100,9000,-20,0),'piso'))
import os
for an,items in A.items():
    asm=cq.Assembly(name=an)
    for n,w,c in items: asm.add(w,name=n,color=cq.Color(*C[c]))
    asm.save(an+'.step'); print(an,len(items),os.path.getsize(an+'.step'))
