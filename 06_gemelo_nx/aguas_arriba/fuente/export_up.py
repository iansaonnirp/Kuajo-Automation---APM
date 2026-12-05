exec(open('agrupar.py').read())
import json
asm=cq.Assembly(name='KUAJO_L1_AGUAS_ARRIBA')
info=[]
for n,w,c,gr,d in out:
    if n.startswith('UP_XV') or n.startswith('UP_FDV'): gr='visual'; d+='. Solo visual (puede cambiar de color con Display Changer)'
    asm.add(w,name=n,color=cq.Color(*C[c]))
    b=w.val().BoundingBox()
    info.append(dict(nombre=n,grupo=gr,descripcion=d,bbox=[round(v) for v in (b.xmin,b.xmax,b.ymin,b.ymax,b.zmin,b.zmax)]))
asm.save('KUAJO_L1_AGUAS_ARRIBA.step')
json.dump(info,open('piezas_up.json','w'),ensure_ascii=False,indent=1)
import csv
with open('piezas_aguas_arriba.csv','w',newline='',encoding='utf-8-sig') as f:
    wr=csv.writer(f,delimiter=';'); wr.writerow(['Pieza','Uso en MCD','Descripción','X min','X max','Y min','Y max','Z min','Z max'])
    for i in info: wr.writerow([i['nombre'],i['grupo'],i['descripcion']]+i['bbox'])
print(len(info))
