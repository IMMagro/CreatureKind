import json,os,sys
S=(5,1,2,3,7,9,42,817);N=sys.argv[1:] or['nuovoctl','nuovouso']
def L(n,s):
    p=os.path.dirname(os.path.abspath(__file__))+f'/dati/{n}_{s}'
    for e in('.jsonl','.part'):
        if os.path.exists(p+e): return [json.loads(x) for x in open(p+e) if x.endswith('\n')]
    return []
def m(R,f): return sum(map(f,R))/max(1,len(R))
print('media dell’ultima ora (minuti 135-180)')
for s in S:
    for n in N:
        A=L(n,s); R=[r for r in A if r.get('minuto',0)>=135]
        if not A: continue
        if 'estinto' in A[-1]: print(s,n,'ESTINTO',A[-1]);
        r=R or A[-1:]
        c={}
        for x in r:
            for k,v in x['cibo'].items(): c[k]=c.get(k,0)+v
        t=sum(c.values()) or 1
        print(str(s).rjust(4),n.ljust(9),'min',A[-1].get('minuto'),'N %d sesso %.0f carne %.0f animale %.1f eff %.1f prima %.0f corpi %.1f cellule %.1f'%(m(r,lambda x:x['creature']),100*m(r,lambda x:x['sesso']),100*m(r,lambda x:x['carne']),100*(t-c.get('piante',0))/t,m(r,lambda x:x['effettive']),100*m(r,lambda x:x['prima']),m(r,lambda x:x['corpi']),m(r,lambda x:x['cellule'])))
