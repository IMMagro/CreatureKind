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
        // Un campo che non c'è più si annuncia con null: il ricevente lo toglie.
        for (const field of new Set([...Object.keys(fields), ...known.keys()])) {
          const value = compact(field, fields[field]) ?? null
          const mark = value && typeof value === 'object' ? JSON.stringify(value) : value
          if ((known.get(field) ?? null) === mark) continue
          known.set(field, mark)
          changed[field] = value
          any = true
        }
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
