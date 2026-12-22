import { rules, type Captive } from './player.ts'

/** Regole del mercato. Si paga solo in crediti del gioco; a decidere è sempre il server. */
export const trade = {
  // Parte del prezzo che si perde a ogni vendita, a carico di chi vende.
  commission: 0.1,
  min: 5,
  max: 9999,
  // Durata di un annuncio, in ore reali.
  hours: { fixed: 72, offers: 24 },
  // Movimenti conservati per ogni giocatore.
  news: 20,
}
/** `fixed`: il primo che accetta compra. `offers`: chi vende sceglie tra le offerte ricevute. */
export type Mode = keyof typeof trade.hours

/** L'ospite come lo vede chi compra: niente cervello, solo i dati della scheda. */
export type Ware = Omit<Captive, 'source'> & {
  vitals?: { health: number; energy: number; hydration: number }
}
export type Bid = { buyer: number; name: string; amount: number; at: number; room: boolean }
export type Listing = {
  id: number
  seller: string
  mine: boolean
  mode: Mode
  // Prezzo fisso, oppure offerta minima.
  price: number
  created: number
  expires: number
  ware: Ware
  // Quante offerte ci sono e la più alta; `offer` è quella di chi guarda.
  offers: number
  best: number
  offer: number
  // Solo per chi vende: le offerte una per una.
  bids?: Bid[]
  // Ultima vendita della stessa specie, nella stessa forma (creatura o uovo).
  last?: { price: number; at: number }
}
export type News = { id: number; text: string; at: number; seen: boolean }
export type Board = { listings: Listing[]; news: News[] }
/** Che cosa può chiedere un giocatore al mercato. */
export type Deal =
  | { do: 'open' }
  | { do: 'close' }
  | { do: 'sell'; guest: number; mode: Mode; price: number }
  | { do: 'withdraw'; id: number }
  | { do: 'buy'; id: number }
  | { do: 'offer'; id: number; amount: number }
  | { do: 'retract'; id: number }
  // L'importo accettato è quello che si legge: se nel frattempo è cambiato, il server rifiuta.
  | { do: 'accept'; id: number; buyer: number; amount: number }
  | { do: 'reject'; id: number; buyer: number }

export const fee = (price: number) => Math.ceil(price * trade.commission)
export const priced = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= trade.min && (n as number) <= trade.max
export const room = (guests: number) => guests < rules.capacity
