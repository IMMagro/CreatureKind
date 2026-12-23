import {readFileSync,existsSync} from 'fs'
const av=a=>a.reduce((s,x)=>s+x,0)/(a.length||1), med=a=>[...a].sort((x,y)=>x-y)[a.length>>1]
const arms=process.argv.slice(2), seeds=[42,817,20261220,7,5]
for(const a of arms){const pool={};let ranks=[]
 for(const s of seeds){const f=`res/${a}/${process.env.START??"primordial"}-${s}.json`;if(!existsSync(f))continue
  const d=JSON.parse(readFileSync(f)),e=d.snaps.at(-1),late=d.snaps.filter(x=>x.min>=120)
  const sh=e.sh.map(x=>x[0]),rk=sh.filter(x=>x<e.n[0]).length;ranks.push(rk/20)
  const L=d.lives.filter(l=>l.born>60*1200&&l.born<150*1200)
  for(const l of L){const k=l.n<6?'3-5':l.n<9?'6-8':l.n<12?'9-11':l.n<15?'12-14':'15+';(pool[k]??=[]).push(l)}
  const B=d.bites.filter(b=>b[0]>60*1200)
  console.log(a,s,'min',e.min,'N',e.N,'medN',Math.round(av(late.map(x=>x.N))),'minN',Math.min(...d.snaps.filter(x=>x.min>=30).map(x=>x.N)),'n',e.n.map(x=>+x.toFixed(1)).join('/'),'ombra',av(sh).toFixed(1),'rango',rk+'/20','late n-ombra',av(late.map(x=>x.n[0]-av(x.sh.map(y=>y[0])))).toFixed(2),'gen',e.gen.toFixed(0),'specie',e.sg??'-','morsi',d.sig[3],'/',d.bites.length,'rapp',B.length?med(B.map(b=>b[3]/b[4])).toFixed(2):'-','%piu grande',B.length?Math.round(100*B.filter(b=>b[4]>=b[3]).length/B.length):'-','org g/m/b',e.org?e.org.slice(0,4).map(x=>Math.round(100*x)).join('/'):'')}
 console.log(a,'rango medio',av(ranks).toFixed(2))
 for(const k of ['3-5','6-8','9-11','12-14','15+'])if(pool[k]){const l=pool[k],c={};for(const x of l)c[x.cause]=(c[x.cause]??0)+1
  console.log('  ',k,'N',l.length,'eta',Math.round(av(l.map(x=>x.age))),'/',Math.round(med(l.map(x=>x.age))),'figli',av(l.map(x=>x.kids)).toFixed(2),'burn/s',av(l.map(x=>x.burn/(x.t/20))).toFixed(3),Object.entries(c).sort((p,q)=>q[1]-p[1]).map(([x,y])=>x+' '+Math.round(100*y/l.length)).join(' '))}
}
