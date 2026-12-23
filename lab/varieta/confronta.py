import json,glob,sys,collections
DIR=__file__.rsplit('/',1)[0]+'/dati'
names=sys.argv[1:]
def L(n,s):
    try: return [json.loads(l) for l in open(f'{DIR}/{n}_{s}.jsonl')]
    except: return None
S=(5,1,2,3,7,9)
for n in names:
    D=collections.defaultdict(collections.Counter);F=collections.Counter()
    print('==',n)
    for s in S:
        R=L(n,s)
        if not R: continue
        r=R[-1]
        f=collections.Counter()
        for x in R:
            f.update(x['cibo'])
            for t in x['demo']:
                for k in x['demo'][t]: D[t,k].update(x['demo'][t][k])
        F.update(f);T=sum(f.values())
        print(s,'N',r['creature'],'sesso',[round(100*x['sesso']) for x in R],'carne',[round(100*x['carne']) for x in R],'specie',[x['specie'] for x in R],'eff',[round(x['effettive'],1) for x in R],'corpi',[x.get('corpi') for x in R][-1],'vivi%% %.1f carc%% %.1f'%(100*f['vivi']/T,100*f['carcasse']/T),*( [r['malati'],r['serrature']] if 'malati' in r else []))
    for k in sorted(D):
        d=D[k];v=d['vissuto']/60
        print('  ',*k,'ore %d div %.2f uova %.2f morti %.2f netto %+.2f fame %.2f ferite %.2f'%(v,d['divisioni']/v,d['uova']/v,d['morti']/v,(d['divisioni']+d['uova']-d['morti'])/v,d['fame']/v,d['ferite']/v))
print('--- per taglia')
for n in names:
    D=collections.defaultdict(collections.Counter)
    for s in S:
        for x in L(n,s) or []:
            for k,d in x['demo']['sesso'].items():
                if ' ' in k: D[k.split()[1]].update(d)
    for k in('piccoli','medi','grandi'):
        d=D[k];v=(d['vissuto'] or 1)/60
        print(n,k,'ore %d nascite %.2f morti %.2f netto %+.2f fame %.2f'%(v,(d['divisioni']+d['uova'])/v,d['morti']/v,(d['divisioni']+d['uova']-d['morti'])/v,d['fame']/v))
