import { createHash, timingSafeEqual } from 'node:crypto'
import { mkdir, rename } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** Mette da parte un mondo spento: sposta il file del mondo, la sua copia e il database in una cartella
 * con la data, senza cancellare nulla. O tutti i file o nessuno: se uno non si sposta, gli altri tornano
 * al loro posto. Restituisce la cartella. */
export async function shelve(file: string, database: string, now = new Date()) {
  const folder = join(dirname(file), 'archivio', now.toISOString().replace(/[:.]/g, '-'))
  await mkdir(folder, { recursive: true })
  // I file -wal e -shm restano se il database è stato chiuso male o se un altro programma lo sta leggendo.
  // La copia di riserva parte per prima: da sola farebbe rinascere il mondo vecchio.
  const moved: [string, string][] = []
  for (const path of [file + '.bak', file, database, database + '-wal', database + '-shm'])
    try {
      const kept = join(folder, basename(path))
      await rename(path, kept)
      moved.push([path, kept])
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      for (const [from, to] of moved) await rename(to, from)
      throw error
    }
  return folder
}

/** Solo chi gioca sul computer del server può far ripartire il mondo: né altri giocatori,
 * né una pagina qualsiasi aperta nello stesso browser. */
export function local(address: string | undefined, origin: string | undefined) {
  if (!address || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)) return false
  if (!origin) return true
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)
  } catch {
    return false
  }
}

/** Chi può far nascere un mondo nuovo. Il comando archivia il mondo di tutti, quindi di base è spento.
 *
 * - `token`: chiave di amministrazione, dalla variabile d'ambiente CK_ADMIN_TOKEN. Chi la conosce può
 *   ricominciare il mondo da qualsiasi computer: il gioco la chiede la prima volta e la ricorda.
 *   Esempio: `CK_ADMIN_TOKEN=una-chiave-lunga npm run server` (PowerShell: `$env:CK_ADMIN_TOKEN="…"`).
 * - `locale`: modalità di sviluppo esplicita (`npm run server:locale`, cioè `server/main.ts --locale`,
 *   oppure CK_LOCALE=1). Senza chiave basta giocare dal computer del server, come prima. Da non usare
 *   dietro un proxy: lì ogni collegamento può sembrare locale.
 *
 * Senza nessuna delle due il pulsante «Nuovo mondo» risponde che il server non lo consente. */
export type Admin = { token?: string; locale?: boolean }
export type Verdict = 'ok' | 'token' | 'local' | 'disabled'

const digest = (s: string) => createHash('sha256').update(s).digest()
export function allowed(admin: Admin, given: unknown, fromHere: boolean): Verdict {
  // Confronto a tempo costante su impronte di lunghezza fissa.
  if (admin.token && typeof given === 'string' && timingSafeEqual(digest(given), digest(admin.token)))
    return 'ok'
  if (admin.locale && fromHere) return 'ok'
  if (admin.token) return 'token'
  return admin.locale ? 'local' : 'disabled'
}

/** La configurazione letta dall'ambiente e dagli argomenti del server. */
export function adminFrom(env: NodeJS.ProcessEnv, args: readonly string[]): Admin {
  const token = env.CK_ADMIN_TOKEN?.trim()
  return { token: token || undefined, locale: args.includes('--locale') || env.CK_LOCALE === '1' }
}
