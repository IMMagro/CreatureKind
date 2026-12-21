// Trasmissione a differenze: di ogni elemento si inviano solo i campi cambiati
// dall'ultimo invio. Genoma, colore e specie viaggiano una volta sola.
type Item = object
type Fields = Record<string, unknown>
export type Lists = Record<string, readonly Item[]>
export type Changes = Record<string, { set: [string, Fields][]; del: string[] }>

const keyOf = (item: Item) => {
  const { id, name, x, y } = item as { id?: number; name?: string; x?: number; y?: number }
  return String(id ?? name ?? x + ',' + y)
}
function compact(field: string, value: unknown) {
  if (typeof value !== 'number' || Number.isInteger(value)) return value
  if (field === 'age') return Math.floor(value)
  return Math.abs(value) >= 10 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100
}

// Un oggetto congelato non può cambiare: la sua impronta si calcola una volta sola (è il caso dei corpi
// a riposo di `src/wire.ts`, uguali per tutta la vita della creatura).
const marks = new WeakMap<object, string>()
function mark(value: unknown) {
  if (!value || typeof value !== 'object') return value
  if (!Object.isFrozen(value)) return JSON.stringify(value)
  let known = marks.get(value)
  if (known === undefined) marks.set(value, (known = JSON.stringify(value)))
  return known
}

export class Encoder {
  private sent = new Map<string, Map<string, Map<string, unknown>>>()

  encode(lists: Lists): Changes {
    const out: Changes = {}
    for (const [name, items] of Object.entries(lists)) {
      const before = this.sent.get(name) ?? new Map<string, Map<string, unknown>>()
      const now: typeof before = new Map()
      const set: [string, Fields][] = []
      for (const item of items) {
        const key = keyOf(item)
        const known = before.get(key) ?? new Map<string, unknown>()
        const changed: Fields = {}
        let any = !before.has(key)
        const fields = item as Fields
        const see = (field: string) => {
          const value = compact(field, fields[field]) ?? null
          const print = mark(value)
          if ((known.get(field) ?? null) === print) return
          known.set(field, print)
          changed[field] = value
          any = true
        }
        let matched = 0
        for (const field in fields) {
          if (known.has(field)) matched++
          see(field)
        }
        // Un campo che non c'è più si annuncia con null: il ricevente lo toglie. Si cerca solo se
        // l'elemento ha meno campi di quelli già inviati.
        if (matched < known.size) for (const field of [...known.keys()]) if (!(field in fields)) see(field)
        now.set(key, known)
        if (any) set.push([key, changed])
      }
      const del = [...before.keys()].filter((key) => !now.has(key))
      this.sent.set(name, now)
      if (set.length || del.length) out[name] = { set, del }
    }
    return out
  }
}

export class Decoder {
  private lists = new Map<string, Map<string, Fields>>()

  apply(changes: Changes) {
    for (const [name, { set, del }] of Object.entries(changes)) {
      const list = this.lists.get(name) ?? new Map<string, Fields>()
      this.lists.set(name, list)
      for (const key of del) list.delete(key)
      for (const [key, fields] of set) {
        // Oggetto nuovo a ogni modifica: la scena confronta la posizione con quella precedente.
        const item = { ...list.get(key), ...fields }
        for (const field in fields) if (fields[field] === null) delete item[field]
        list.set(key, item)
      }
    }
  }
  list<T>(name: string) {
    return [...(this.lists.get(name)?.values() ?? [])] as T[]
  }
}
