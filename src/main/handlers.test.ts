import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CHANNELS } from '@shared/api'
import { openDatabase } from './db/connection'
import { Store } from './db/store'
import { createHandlers, invoke } from './handlers'

const dirs: string[] = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop() as string, { recursive: true, force: true }) })

function fileStore() {
  const dir = mkdtempSync(join(tmpdir(), 'gp-'))
  dirs.push(dir)
  const path = join(dir, 'giornate.sqlite')
  return { path, store: new Store(openDatabase(path)) }
}

describe('handlers IPC', () => {
  it('flusso completo e persistenza su file dopo riapertura', () => {
    const { path, store } = fileStore()
    const h = createHandlers(store)
    expect(invoke(h, CHANNELS.getDataset, [])).toEqual({ ok: true, data: null })
    expect(invoke(h, CHANNELS.initDataset, [{ operatorName: 'A', zone: 'Z1' }]).ok).toBe(true)

    const created = invoke(h, CHANNELS.createPerson, [{ firstName: 'Mario', lastName: 'Rossi', declaredAge: 70 }, false])
    expect(created.ok).toBe(true)
    store.db.close()

    const reopened = new Store(openDatabase(path))
    const listed = invoke(createHandlers(reopened), CHANNELS.listPersons, [])
    expect(listed.ok && (listed.data as unknown[]).length).toBe(1)
  })

  it('riporta gli errori con nome e dettagli, senza propagare eccezioni', () => {
    const { store } = fileStore()
    const h = createHandlers(store)
    const noDataset = invoke(h, CHANNELS.createPerson, [{ firstName: 'A', lastName: 'B', declaredAge: 5 }])
    expect(noDataset).toMatchObject({ ok: false, error: { name: 'DatasetNotInitializedError' } })

    invoke(h, CHANNELS.initDataset, [{ operatorName: 'A', zone: 'Z1' }])
    const person = { firstName: 'Mario', lastName: 'Rossi', declaredAge: 70 }
    invoke(h, CHANNELS.createPerson, [person, false])
    expect(invoke(h, CHANNELS.createPerson, [person, false])).toMatchObject({
      ok: false, error: { name: 'PossibleDuplicateError' }
    })
    expect(invoke(h, CHANNELS.createPerson, [{ firstName: '', lastName: 'x' }])).toMatchObject({
      ok: false, error: { name: 'ValidationError' }
    })
    expect(invoke(h, CHANNELS.getPerson, ['non-un-uuid'])).toMatchObject({ ok: false, error: { name: 'ValidationError' } })
  })

  it('rifiuta canali sconosciuti e un secondo initDataset', () => {
    const { store } = fileStore()
    const h = createHandlers(store)
    expect(invoke(h, 'fs:read', ['/etc/passwd']).ok).toBe(false)
    invoke(h, CHANNELS.initDataset, [{ operatorName: 'A', zone: 'Z1' }])
    expect(invoke(h, CHANNELS.initDataset, [{ operatorName: 'B', zone: 'Z2' }]).ok).toBe(false)
  })
})
