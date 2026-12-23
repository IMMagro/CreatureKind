# Tabella finale: media dell'ultimo quarto d'ora su tutti i semi, e in quanti semi il valore supera il controllo.
import json,sys,os
D=os.path.dirname(os.path.abspath(__file__))+'/dati'
D=os.environ.get('DATI',D)
S=(5,1,2,3,7,9)
def last(n,s): return json.loads(open(f'{D}/{n}_{s}.jsonl').read().splitlines()[-1])
def cibo(n,s):
    a=t=0
    for l in open(f'{D}/{n}_{s}.jsonl'):
        c=json.loads(l)['cibo']; a+=c.get('vivi',0)+c.get('carcasse',0); t+=sum(c.values())
    return 100*a/t
ref=sys.argv[1]
M={'sesso%':lambda n,s:100*last(n,s)['sesso'],'carne%':lambda n,s:100*last(n,s)['carne'],'cibo animale%':cibo,'specie eff.':lambda n,s:last(n,s)['effettive'],'corpi':lambda n,s:last(n,s).get('corpi',0),'cellule':lambda n,s:last(n,s)['cellule'],'creature':lambda n,s:last(n,s)['creature']}
print('prova'.ljust(11),*[k.rjust(15) for k in M])
for n in sys.argv[1:]:
    print(n.ljust(11),*[('%.1f (%d/6)'%(sum(f(n,s) for s in S)/6,sum(f(n,s)>f(ref,s) for s in S))).rjust(15) for f in M.values()])
