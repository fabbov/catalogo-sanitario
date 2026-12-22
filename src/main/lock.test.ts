import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHANNELS } from '@shared/api'
import { openDatabase } from './db/connection'
import { Store } from './db/store'
import { cleanupOrphanFiles } from './documents/cleanup'
import { createHandlers, invokeAsync } from './handlers'
import { LockService } from './lock'
import { initLocalDataset } from './repo/dataset'

let dir: string
let clock = 1_000_000
const now = () => clock
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'gp-lock-')); clock = 1_000_000 })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('blocco con PIN', () => {
  it('salva solo hash e salt, blocca per inattività e riparte bloccato dopo il riavvio', () => {
    const file = join(dir, 'lock.json')
    const l = new LockService(file, now, 60_000)
    expect(l.state().locked).toBe(false)
    l.setPin('123456')
    expect(readFileSync(file, 'utf8')).not.toContain('123456')
    expect(l.isLocked()).toBe(false)
    clock += 30_000; l.touch(); clock += 59_000
    expect(l.isLocked()).toBe(false)
    clock += 2_000
    expect(l.isLocked()).toBe(true)
    expect(() => l.unlock('000000')).toThrow(/non corretto/)
    l.unlock('123456')
    expect(l.isLocked()).toBe(false)
    expect(new LockService(file, now, 60_000).isLocked()).toBe(true)
  })

  it('rallenta i tentativi dopo 5 errori e valida formato e PIN attuale', () => {
    const l = new LockService(join(dir, 'lock.json'), now)
    expect(() => l.setPin('12ab')).toThrow(/6 a 12 cifre/)
    l.setPin('123456')
    expect(() => l.setPin('654321', 'sbagliato')).toThrow()
    l.lockNow()
    for (let i = 0; i < 4; i++) expect(() => l.unlock('111111')).toThrow(/non corretto/)
    expect(() => l.unlock('123456')).toThrow(/Troppi tentativi/)
    clock += 6_000
    l.unlock('123456')
    l.removePin('123456')
    expect(l.state().pinSet).toBe(false)
  })

  it('con l’app bloccata il processo principale rifiuta le operazioni sui dati', async () => {
    const store = new Store(openDatabase(':memory:'))
    initLocalDataset(store, { operatorName: 'A', zone: 'Z' })
    const lock = new LockService(join(dir, 'lock.json'), now)
    lock.setPin('123456')
    const h = createHandlers(store, undefined, lock)
    expect((await invokeAsync(h, CHANNELS.listPersons, [])).ok).toBe(true)
    lock.lockNow()
    const r = await invokeAsync(h, CHANNELS.listPersons, [])
    expect(r.ok).toBe(false)
    expect((await invokeAsync(h, CHANNELS.getLockState, [])).ok).toBe(true)
    expect((await invokeAsync(h, CHANNELS.unlock, ['123456'])).ok).toBe(true)
    expect((await invokeAsync(h, CHANNELS.listPersons, [])).ok).toBe(true)
  })
})

describe('pulizia file orfani', () => {
  it('rimuove .tmp e file senza riga nel DB, conserva quelli referenziati', () => {
    const store = new Store(openDatabase(':memory:'))
    initLocalDataset(store, { operatorName: 'A', zone: 'Z' })
    const local = store.requireLocalDataset()
    store.run("INSERT INTO person (public_code, dataset_id, first_name, last_name, name_key, birth_date, created_at, updated_at) VALUES ('p', ?, 'a', 'b', 'B|A', '1950-01-01', 'x', 'x')", local.datasetId)
    store.run("INSERT INTO document (id, person_code, type, filename, storage_path, sha256, size_bytes, generated_at, generated_by) VALUES ('d', 'p', 'eml', 'f', 'documents/keep.eml', 'h', 1, 'x', 'A')")
    mkdirSync(join(dir, 'documents', 'imported'), { recursive: true })
    for (const f of ['keep.eml', 'orfano.pdf', 'x.pdf.ab12.tmp', 'imported/vecchio.pdf']) writeFileSync(join(dir, 'documents', f), 'x')
    expect(cleanupOrphanFiles(store, dir).sort()).toEqual(['documents/imported/vecchio.pdf', 'documents/orfano.pdf', 'documents/x.pdf.ab12.tmp'])
    expect(cleanupOrphanFiles(store, dir)).toEqual([])
  })
})
