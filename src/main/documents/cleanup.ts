import { existsSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { Store } from '../db/store'

/**
 * All'avvio (nessuna scrittura in corso) elimina i `.tmp` e i file in `documents/` senza riga nel DB:
 * residui di una scrittura o di un import interrotti. Ritorna i percorsi relativi rimossi.
 */
export function cleanupOrphanFiles(store: Store, root: string): string[] {
  const base = join(root, 'documents')
  if (!existsSync(base)) return []
  const referenced = new Set(store.all<{ storage_path: string }>('SELECT storage_path FROM document').map((r) => r.storage_path))
  const removed: string[] = []
  const walk = (rel: string): void => {
    for (const name of readdirSync(join(root, rel))) {
      const relPath = `${rel}/${name}`
      if (statSync(join(root, relPath)).isDirectory()) walk(relPath)
      else if (name.endsWith('.tmp') || !referenced.has(relPath)) {
        unlinkSync(join(root, relPath))
        removed.push(relPath)
      }
    }
  }
  walk('documents')
  return removed
}
