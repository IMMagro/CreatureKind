import type { SavedWorld } from './engine/simulation.ts'
import type { Catalog } from './catalog.ts'
import type { View, Speed, Entry } from './protocol.ts'
import type { Player } from './player.ts'
import type { Ancestor } from './lineage.ts'

export type Save = {
  version: 1
  seed: number
  time: number
  speed: Speed
  view?: View
  journal: Entry[]
  catalog: Catalog
  world: SavedWorld
  // Assenti nei salvataggi precedenti al retino e all'albero genealogico.
  player?: Player
  lineage?: Ancestor[]
}
let connection: Promise<IDBDatabase> | undefined
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('creaturekind', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('worlds')
      req.result.createObjectStore('dates')
    }
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('Archivio in uso'))
    req.onsuccess = () => resolve(req.result)
  }))
}

export async function readWorld(seed: number) {
  const db = await database()
  return new Promise<Save | undefined>((resolve, reject) => {
    const req = db.transaction('worlds').objectStore('worlds').get(seed)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// I dati e l'indice dei mondi vengono sostituiti nella stessa transazione.
// Una vecchia scheda non deve sovrascrivere una partita riaperta altrove.
export async function writeWorld(save: Save, expected?: number) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(['dates', 'worlds'], 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error('Il mondo è cambiato in un’altra scheda.'))
    const dates = tx.objectStore('dates')
    const req = dates.get(save.seed)
    req.onsuccess = () => {
      if (req.result !== expected) {
        tx.abort()
        return
      }
      dates.put(save.time, save.seed)
      tx.objectStore('worlds').put(save, save.seed)
    }
  })
}

export async function recentSeeds() {
  const db = await database()
  return new Promise<number[]>((resolve, reject) => {
    const rows: { seed: number; time: number }[] = []
    const req = db.transaction('dates').objectStore('dates').openCursor()
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const cursor = req.result
      if (!cursor) return resolve(rows.sort((a, b) => b.time - a.time).map((r) => r.seed))
      rows.push({ seed: Number(cursor.key), time: cursor.value })
      cursor.continue()
    }
  })
}
