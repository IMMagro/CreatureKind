import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
const sim:any=new Simulation(new Terrain(42),(process.argv[2]??'primordial') as any)
const b=()=>sim.storedEnergy()+sim.food.length*E.algaeEnergy-sim.sources()+sim.sinks()
const s=b();let w=0
for(let t=1;t<=20*60*HZ;t++){sim.step();if(t%HZ==0)w=Math.max(w,Math.abs(b()-s)/sim.totalEnergy())}
console.log('scarto',w,'N',sim.creatures.length,'over',sim.creatures.filter((c:any)=>c.energy<0||!isFinite(c.energy)).length)
