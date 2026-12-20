import {test} from 'node:test'
import assert from 'node:assert/strict'
import {founder,mutate,connected} from '../src/engine/body.ts'
import {rng} from '../src/engine/terrain.ts'
test('Mutazioni ripetute mantengono nucleo, celle distinte e corpo connesso',()=>{
 const r=rng(5), body=founder(r)
 for(let i=0;i<5000;i++){
 mutate(body,r)
 assert.deepEqual(body.filter(c=>c.type==='core'),[{type:'core',x:0,y:0}])
 assert.equal(new Set(body.map(c=>[c.x,c.y].join())).size,body.length)
 assert.ok(connected(body))
 }
})
