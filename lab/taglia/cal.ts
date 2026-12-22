import { rng } from '../src/engine/terrain.ts'
import { founder, mutate, exposure, mechanics, primordial } from '../src/engine/body.ts'
import { ecology as E } from '../src/engine/config.ts'
const R=rng(3); let S:any={}
for(let i=0;i<3000;i++){let g:any[]=primordial(i,1,true); while(g.length<20){const n=g.length;const m=mechanics(g).mass/6;(S[n]??=[]).push(exposure(g)/m);mutate(g,R,0)}}
for(const n in S)console.log(n,(S[n].reduce((a:number,b:number)=>a+b,0)/S[n].length).toFixed(2))
// operatore: saldo per taglia
for(const [lo,a,r] of [[3,E.simpleAddUntil,E.simpleRemoveUntil],[7,E.addUntil,E.removeUntil]] as const) for(const N of lo==3?[3,4,5,6]:[7,9,12,15]){let up=0,dn=0;for(let i=0;i<4000;i++){let g:any[]=primordial(i,1,true).slice(0,3);while(g.length<N)mutate(g,R,0);const n=g.length;mutate(g,R,R(),a,r,.9);if(g.length>n)up++;if(g.length<n)dn++}console.log(N,'+',up/4000,'-',dn/4000)}
