import json,sys
import os
D=os.path.dirname(os.path.abspath(__file__))+'/'
S=(5,1,2,3,7,9,42,817)
def rows(n,s):
    try: return [json.loads(l) for l in open(f'{D}{n}_{s}.jsonl')]
    except FileNotFoundError: return []
def m(r,k): return sum(x[k] for x in r)/len(r)
def animal(r):
    a=t=0
    for x in r: c=x['cibo'];a+=c.get('vivi',0)+c.get('carcasse',0);t+=sum(c.values())
    return 100*a/t
def line(n,s,lo,hi):
    R=[x for x in rows(n,s)]
    if any('estinto' in x for x in R): return None
    r=[x for x in R if lo<=x['minuto']<=hi]
    if not r or R[-1]['minuto']<hi: return None
    return [m(r,'effettive'),100*m(r,'sesso'),100*m(r,'carne'),animal(r),m(r,'cellule'),m(r,'creature'),min(x['creature'] for x in R if x['minuto']>=60),100*m(r,'prima')]
for lo,hi in((135,180),(315,360)):
    print('minuti',lo,hi,'spec sesso carne animale cell creature minpop prima')
    for n in('leggi4','leggi5'):
        L=[]
        for s in S:
            l=line(n,s,lo,hi)
            if l: L.append(l);print(n,s,*['%.1f'%v for v in l])
        if L: print(n,'MEDIA',len(L),*['%.1f'%(sum(c)/len(L)) for c in zip(*L)],'min',min(l[6] for l in L))
