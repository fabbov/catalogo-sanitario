import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHANNELS } from '@shared/api'
import type { ImportPreview } from '@shared/types'
import { openDatabase } from '../db/connection'
import { ReadOnlyRecordError, Store } from '../db/store'
import { DocumentService } from '../documents/service'
import { createHandlers, invokeAsync } from '../handlers'
import { saveAssessment } from '../repo/assessments'
import { recordConsent } from '../repo/consents'
import { initLocalDataset } from '../repo/dataset'
import { createPerson, deletePerson, listPersons, updatePerson } from '../repo/persons'
import { createExport, readExport } from './archive'
import type { KdfParams } from './crypto'
import { ImportService, type ImportFile } from './import'

const kdf: KdfParams = { log2N: 14, r: 8, p: 1 }
const PW = 'password-molto-lunga'
const PDF = Buffer.from('%PDF-1.4 finto')
const dirs: string[] = []

interface Install { store: Store; dir: string; svc: DocumentService; imp: ImportService; name: string }

function install(name: string): Install {
  const dir = mkdtempSync(join(tmpdir(), 'gp-imp-'))
  dirs.push(dir)
  const store = new Store(openDatabase(':memory:'))
  initLocalDataset(store, { operatorName: name, zone: 'Zona' })
  const svc = new DocumentService(store, { dir, flyerPng: Buffer.from('PNG'), fontCss: '', renderPdf: async () => PDF })
  return { store, dir, svc, imp: new ImportService(store, dir), name }
}

async function seed(i: Install, first: string, last: string, birth = '1950-03-10') {
  const p = createPerson(i.store, { person: { firstName: first, lastName: last, birthDate: birth } })
  const a = saveAssessment(i.store, { personCode: p.publicCode, assessmentDate: '2026-12-10', ruleSetVersion: '2026-11-19' })
  recordConsent(i.store, { personCode: p.publicCode, consentType: 'privacy_informativa', consentVersion: 'informativa-v1', status: 'given', collectedBy: i.name })
  const doc = await i.svc.generateRecommendationsPdf({ assessmentId: a.id, recipient: 'person' })
  return { p, a, doc }
}

async function exportFile(i: Install): Promise<ImportFile> {
  const built = await createExport({ store: i.store, documentsDir: i.dir, appVersion: '0.1.0', kdf }, PW)
  const { data, files } = await readExport(built.bytes, PW)
  return { data, files, fileHash: built.sha256 }
}

const importInto = (i: Install, f: ImportFile, restoreId?: string) => i.imp.apply(f, restoreId)
const previewOf = (i: Install, f: ImportFile): ImportPreview => i.imp.preview(f, 'tok')

afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

let A: Install
let B: Install
beforeEach(() => { A = install('Operatore A'); B = install('Operatore B') })

describe('import e unione', () => {
  it('A → B: schede in sola lettura, documenti con hash coincidente, nessuna scrittura sulla revision locale', async () => {
    const { p, doc } = await seed(A, 'Anna', 'Verdi')
    const f = await exportFile(A)
    const pv = previewOf(B, f)
    expect(pv.datasets.find((d) => d.action === 'new')?.persons.new).toBe(1)
    const rev = B.store.requireLocalDataset().revision
    const batch = await importInto(B, f)
    expect(batch.outcome).toBe('applied')
    const got = listPersons(B.store).find((x) => x.publicCode === p.publicCode)!
    expect(got.readOnly).toBe(true)
    expect(() => updatePerson(B.store, { publicCode: p.publicCode, person: { firstName: 'X', lastName: 'Y', birthDate: '1950-03-10' } })).toThrow(ReadOnlyRecordError)
    const read = B.svc.readDocument(doc.id)
    expect(createHash('sha256').update(read.bytes).digest('hex')).toBe(doc.sha256)
    expect(B.store.requireLocalDataset().revision).toBe(rev)
  })

  it('reimport dello stesso file: nessuna modifica; file più vecchio: ignorato con avviso', async () => {
    const { p } = await seed(A, 'Anna', 'Verdi')
    const old = await exportFile(A)
    await importInto(B, old)
    expect((await importInto(B, old)).outcome).toBe('no_changes')

    updatePerson(A.store, { publicCode: p.publicCode, person: { firstName: 'Anna', lastName: 'Bianchi', birthDate: '1950-03-10' } })
    const fresh = await exportFile(A)
    const pv = previewOf(B, fresh)
    expect(pv.datasets.find((d) => d.action === 'newer')?.persons.updated).toBe(1)
    await importInto(B, fresh)
    expect(listPersons(B.store).find((x) => x.publicCode === p.publicCode)!.lastName).toBe('Bianchi')

    const pvOld = previewOf(B, old)
    expect(pvOld.datasets.some((d) => d.action === 'older')).toBe(true)
    expect(pvOld.warnings.length).toBeGreaterThan(0)
    expect((await importInto(B, old)).outcome).toBe('no_changes')
    expect(listPersons(B.store).find((x) => x.publicCode === p.publicCode)!.lastName).toBe('Bianchi')
  })

  it('applica le cancellazioni del proprietario, non cancella le schede assenti dal file', async () => {
    const one = await seed(A, 'Anna', 'Verdi')
    await seed(A, 'Luca', 'Neri', '1948-01-01')
    await importInto(B, await exportFile(A))
    deletePerson(A.store, one.p.publicCode)
    const f = await exportFile(A)
    expect(previewOf(B, f).datasets.find((d) => d.action === 'newer')?.persons.deleted).toBe(1)
    await importInto(B, f)
    expect(listPersons(B.store).some((x) => x.publicCode === one.p.publicCode)).toBe(false)

    const partial: ImportFile = { ...f, data: { ...f.data, persons: [], assessments: [], assessment_details: {}, consents: [], documents: [], counts: { persons: 0, assessments: 0, consents: 0, documents: 0 }, datasets: f.data.datasets.map((d) => ({ ...d, revision: d.revision + 1 })) } }
    const pv = previewOf(B, partial)
    expect(pv.datasets.find((d) => d.action === 'newer')?.persons.absentFromFile).toBe(2)
    await importInto(B, partial)
    expect(listPersons(B.store).length).toBe(1)
  })

  it('le proprie schede non cambiano mai con un import (archivio consolidato)', async () => {
    const mine = await seed(A, 'Anna', 'Verdi')
    await seed(B, 'Luca', 'Neri', '1948-01-01')
    await importInto(B, await exportFile(A))
    const consolidated = await exportFile(B)
    updatePerson(A.store, { publicCode: mine.p.publicCode, person: { firstName: 'Anna', lastName: 'Modificata', birthDate: '1950-03-10' } })
    const pv = previewOf(A, consolidated)
    expect(pv.datasets.find((d) => d.datasetId === A.store.requireLocalDataset().datasetId)?.action).toBe('local')
    expect(pv.warnings.some((w) => w.includes('TUE'))).toBe(false)
    await importInto(A, consolidated)
    expect(listPersons(A.store).find((x) => x.publicCode === mine.p.publicCode)!.lastName).toBe('Modificata')
    expect(listPersons(A.store).some((x) => x.lastName === 'Neri' && x.readOnly)).toBe(true)
  })

  it('stesso codice persona su due installazioni: file rifiutato senza scritture', async () => {
    const { p } = await seed(A, 'Anna', 'Verdi')
    const f = await exportFile(A)
    B.store.run("INSERT INTO dataset (dataset_id, operator_name, zone, is_local) VALUES ('altro', 'C', 'Z', 0)")
    B.store.run("INSERT INTO person (public_code, dataset_id, first_name, last_name, name_key, birth_date, created_at, updated_at) VALUES (?, 'altro', 'a', 'b', 'B|A', '1950-01-01', 'x', 'x')", p.publicCode)
    await expect(Promise.resolve().then(() => importInto(B, f))).rejects.toThrow(/due installazioni/)
    expect(B.store.all('SELECT 1 FROM import_batch')).toHaveLength(0)
  })

  it('avvisa su possibili duplicati tra installazioni ma non blocca', async () => {
    await seed(A, 'Anna', 'Verdi')
    await seed(B, 'Anna', 'Verdi')
    const f = await exportFile(A)
    const pv = previewOf(B, f)
    expect(pv.duplicates).toHaveLength(1)
    expect((await importInto(B, f)).outcome).toBe('applied')
    expect(listPersons(B.store)).toHaveLength(2)
  })

  it('annulla l’ultimo import: aggiunte rimosse, versioni precedenti ripristinate, schede proprie intatte', async () => {
    const a1 = await seed(A, 'Anna', 'Verdi')
    const own = await seed(B, 'Luca', 'Neri', '1948-01-01')
    await importInto(B, await exportFile(A))
    updatePerson(A.store, { publicCode: a1.p.publicCode, person: { firstName: 'Anna', lastName: 'Nuova', birthDate: '1950-03-10' } })
    await importInto(B, await exportFile(A))
    await B.imp.undoLast()
    expect(listPersons(B.store).find((x) => x.publicCode === a1.p.publicCode)!.lastName).toBe('Verdi')
    await B.imp.undoLast()
    expect(listPersons(B.store).map((x) => x.publicCode)).toEqual([own.p.publicCode])
    expect(B.store.all('SELECT 1 FROM dataset')).toHaveLength(1)
    expect(() => B.imp.undoLast()).toThrow()
  })

  it('ripristino in installazione vuota: schede proprie modificabili, epoch aumentata, export accettato dagli altri', async () => {
    const mine = await seed(A, 'Anna', 'Verdi')
    await seed(B, 'Luca', 'Neri', '1948-01-01')
    await importInto(B, await exportFile(A))
    const backup = await exportFile(B)
    const aId = A.store.requireLocalDataset().datasetId

    const C = install('Nuovo PC')
    await seed(install('x'), 'Z', 'Z') // irrilevante: C resta vuota
    const pv = previewOf(C, backup)
    expect(pv.canRestore).toBe(true)
    await importInto(C, backup, aId)
    const d = C.store.requireLocalDataset()
    expect(d.datasetId).toBe(aId)
    expect(d.restoreEpoch).toBe(1)
    expect(listPersons(C.store).find((x) => x.publicCode === mine.p.publicCode)!.readOnly).toBe(false)
    expect(listPersons(C.store).find((x) => x.lastName === 'Neri')!.readOnly).toBe(true)
    expect(C.svc.readDocument(mine.doc.id).bytes.equals(PDF)).toBe(true)

    updatePerson(C.store, { publicCode: mine.p.publicCode, person: { firstName: 'Anna', lastName: 'Dopo', birthDate: '1950-03-10' } })
    const next = await exportFile(C)
    expect(previewOf(B, next).datasets.find((x) => x.datasetId === aId)?.action).toBe('newer')
    await importInto(B, next)
    expect(listPersons(B.store).find((x) => x.publicCode === mine.p.publicCode)!.lastName).toBe('Dopo')

    await expect(Promise.resolve().then(() => importInto(C, backup, aId))).rejects.toThrow(/vuota/)
  })

  it('handler: anteprima + applicazione con token; token errato rifiutato; password errata senza scritture', async () => {
    await seed(A, 'Anna', 'Verdi')
    const built = await createExport({ store: A.store, documentsDir: A.dir, appVersion: '0.1.0', kdf }, PW)
    const h = createHandlers(B.store, {
      service: B.svc,
      dialogs: { pickPdf: async () => null, pickExport: async () => ({ filename: 'x.gpexport', bytes: built.bytes }), open: async () => {}, saveAs: async () => true },
      exchange: { documentsDir: B.dir, appVersion: '0.1.0', kdf }
    })
    const bad = await invokeAsync(h, CHANNELS.previewImport, [{ password: 'sbagliata' }])
    expect(bad.ok).toBe(false)
    const ok = await invokeAsync(h, CHANNELS.previewImport, [{ password: PW }])
    expect(ok.ok).toBe(true)
    const token = (ok as { data: ImportPreview }).data.token
    expect((await invokeAsync(h, CHANNELS.applyImport, [{ token: crypto.randomUUID() }])).ok).toBe(false)
    expect(listPersons(B.store)).toHaveLength(0)
    await invokeAsync(h, CHANNELS.previewImport, [{ password: PW }])
    expect((await invokeAsync(h, CHANNELS.applyImport, [{ token }])).ok).toBe(false)
    const again = await invokeAsync(h, CHANNELS.previewImport, [{ password: PW }])
    const applied = await invokeAsync(h, CHANNELS.applyImport, [{ token: (again as { data: ImportPreview }).data.token }])
    expect(applied.ok).toBe(true)
    expect(listPersons(B.store)).toHaveLength(1)
  })
})
