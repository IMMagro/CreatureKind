import { mkdir, rename } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** Mette da parte un mondo spento: sposta il file del mondo e il suo database in una cartella
 * con la data, senza cancellare nulla. O tutti i file o nessuno: se uno non si sposta, gli altri tornano
 * al loro posto. Restituisce la cartella. */
export async function shelve(file: string, database: string, now = new Date()) {
  const folder = join(dirname(file), 'archivio', now.toISOString().replace(/[:.]/g, '-'))
  await mkdir(folder, { recursive: true })
  // I file -wal e -shm esistono solo se il database è stato chiuso male.
  const moved: [string, string][] = []
  for (const path of [file, database, database + '-wal', database + '-shm'])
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
