/** Limiti di sicurezza del server. */
export const limits = {
  // Collegamenti contemporanei.
  clients: 200,
  // Byte in coda verso chi non legge: oltre, il collegamento si chiude (il gioco si ricollega da solo).
  queue: 8_000_000,
  // Ogni quanto (ms) si controlla che i collegamenti siano vivi.
  heartbeat: 30_000,
}
export type Limits = typeof limits
