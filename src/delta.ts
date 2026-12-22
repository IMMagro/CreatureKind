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

// Un elemento pronto da mandare: la chiave e, in fila per ogni campo, nome, valore arrotondato e impronta.
// Un campo vuoto vale come assente.
type Row = { key: string; data: unknown[] }
function read(item: Item): Row {
  const data: unknown[] = []
  for (const field in item) {
    const value = compact(field, (item as Fields)[field]) ?? null
    if (value !== null) data.push(field, value, mark(value))
  }
  return { key: keyOf(item), data }
}
// Quando più giocatori vedono la stessa cosa, o la stessa cosa resta ferma, la lettura si fa una volta sola.
const rows = new WeakMap<Item, Row>()
/** Prepara un elemento da mandare più volte: chi lo chiama garantisce che non cambierà più. */
export function settle<T extends Item>(item: T) {
  rows.set(item, read(item))
  return item
}

/** I campi di `next` diversi da quelli già inviati; un campo che non c'è più si annuncia con null. */
function changes(next: unknown[], before: unknown[]) {
  let out: Fields | undefined,
    matched = 0
  for (let i = 0; i < next.length; i += 3) {
    const field = next[i] as string
    // Di solito i campi sono gli stessi e nello stesso ordine: si cerca solo se la posizione non torna.
    const at = before[i] === field ? i : place(before, field)
    if (at >= 0) matched += 3
    if (at < 0 || before[at + 2] !== next[i + 2]) (out ??= {})[field] = next[i + 1]
  }
  if (matched < before.length)
    for (let i = 0; i < before.length; i += 3)
      if (place(next, before[i] as string) < 0) (out ??= {})[before[i] as string] = null
  return out
}
function place(data: unknown[], field: string) {
  for (let i = 0; i < data.length; i += 3) if (data[i] === field) return i
  return -1
}

export class Encoder {
  // Di ogni elenco, l'ultima versione inviata di ciascun elemento.
  private sent = new Map<string, Map<string, unknown[]>>()

  /** Con `partial` gli elenchi portano solo gli elementi forse cambiati: quelli assenti restano com'erano. */
  encode(lists: Lists, partial = false): Changes {
    const out: Changes = {}
    for (const [name, items] of Object.entries(lists)) {
      const before = this.sent.get(name) ?? new Map<string, unknown[]>()
      const now = partial ? before : new Map<string, unknown[]>()
      const set: [string, Fields][] = []
      for (const item of items) {
        const { key, data } = rows.get(item) ?? read(item)
        const known = before.get(key)
        now.set(key, data)
        if (known === data) continue
        const changed = changes(data, known ?? [])
        if (changed || !known) set.push([key, changed ?? {}])
      }
      const del: string[] = []
      if (!partial) for (const key of before.keys()) if (!now.has(key)) del.push(key)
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
