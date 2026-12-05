import sys; sys.argv.append('noexport')
g={}; exec(open('modelo_aguas_arriba.py').read(),g)
cq=g['cq']; P=g['P']; C=g['C']
grupos={'UP_TUBERIAS':[],'UP_ROTULOS':[],'UP_INSTRUMENTOS':[]}
out=[]
for n,w,c,gr,d in P:
    k=n[3:]
    if k.startswith('TUB_') and k!='TUB_DESVIO_U211' and k!='TUB_SUERO': grupos['UP_TUBERIAS'].append(w)
    elif k.startswith('ROT_'): grupos['UP_ROTULOS'].append(w)
    elif k.startswith('TT22') or k in('TT225','TT212_TRANSMISOR','WT212_CELDAS','FT211_XV211'): grupos['UP_INSTRUMENTOS'].append(w)
    else: out.append((n,w,c,gr,d))
def U(ws):
    r=ws[0]
    for x in ws[1:]: r=r.union(x)
    return r
out.append(('UP_TUBERIAS',U(grupos['UP_TUBERIAS']),'acero','visual','Todas las tuberías de proceso aguas arriba. Empalma con la tubería existente en (−1500, −600, 1700)'))
out.append(('UP_ROTULOS',U(grupos['UP_ROTULOS']),'texto','visual','Rótulos de los equipos'))
out.append(('UP_INSTRUMENTOS',U(grupos['UP_INSTRUMENTOS']),'oscuro','visual','Transmisores TT/AT, celdas WT-212, FT-211 y XV-211'))
