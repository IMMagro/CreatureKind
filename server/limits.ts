/** Limiti di sicurezza del server. */
export const limits = {
  // Collegamenti contemporanei.
  clients: 200,
  // Byte in coda verso chi non legge: oltre, il collegamento si chiude (il gioco si ricollega da solo).
  queue: 8_000_000,
  // Ogni quanto (ms) si controlla che i collegamenti siano vivi.
  heartbeat: 30_000,
  // Naturalisti nuovi all'ora dallo stesso indirizzo: basta per una famiglia o qualche amico.
  // Dietro un proxy tutti hanno lo stesso indirizzo: lì si alza con CK_ACCOUNT_ORA.
  accounts: 10,
}
export type Limits = typeof limits

/** L'indirizzo a cui si contano i naturalisti nuovi. Una casa con IPv6 ha un'intera rete /64. */
export function household(address = '') {
  const plain = address.replace(/^::ffff:(?=\d+\.)/, '')
  if (!plain.includes(':')) return plain
  const [head, tail] = plain.split('%')[0].split('::')
  const start = head ? head.split(':') : [],
    end = tail ? tail.split(':') : []
  const middle = tail === undefined ? [] : Array(Math.max(0, 8 - start.length - end.length)).fill('0')
  return [...start, ...middle, ...end].slice(0, 4).join(':')
}

const HOUR = 3_600_000
/** Conta i naturalisti nati nell'ultima ora da ogni indirizzo. */
export class Births {
  private max: number
  private seen = new Map<string, number[]>()

  constructor(max: number) {
    this.max = max
  }
  // Il tempo non è quello dell'orologio, che può tornare indietro.
  full(address: string, now = performance.now()) {
    for (const [key, times] of this.seen) {
      const recent = times.filter((t) => now - t < HOUR)
      if (recent.length) this.seen.set(key, recent)
      else this.seen.delete(key)
    }
    return (this.seen.get(address)?.length ?? 0) >= this.max
  }
  add(address: string, now = performance.now()) {
    this.seen.set(address, [...(this.seen.get(address) ?? []), now])
  }
}

/** I limiti cambiati dall'ambiente. */
export function limitsFrom(env: NodeJS.ProcessEnv): Partial<Limits> {
  const accounts = Number(env.CK_ACCOUNT_ORA)
  return Number.isInteger(accounts) && accounts > 0 ? { accounts } : {}
}
