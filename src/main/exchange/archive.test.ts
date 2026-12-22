import { mkdtempSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CHANNELS } from '@shared/api'
import { openDatabase } from '../db/connection'
import { Store } from '../db/store'
import { DocumentService } from '../documents/service'
import { createHandlers, invokeAsync } from '../handlers'
import { saveAssessment } from '../repo/assessments'
import { recordConsent } from '../repo/consents'
import { initLocalDataset } from '../repo/dataset'
import { createPerson, deletePerson } from '../repo/persons'
import { createExport, readExport } from './archive'
import { encryptArchive, type KdfParams } from './crypto'

const kdf: KdfParams = { log2N: 14, r: 8, p: 1 }
const PASSWORD = 'password-molto-lunga'
const PDF = Buffer.from('%PDF-1.4 finto')

let dir: string
let store: Store
let svc: DocumentService
let personCode: string

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'gp-exp-'))
  store = new Store(openDatabase(':memory:'))
  initLocalDataset(store, { operatorName: 'Operatore È', zone: 'Zona 1' })
  svc = new DocumentService(store, { dir, flyerPng: Buffer.from('PNG'), fontCss: '', renderPdf: async () => PDF })
  const p = createPerson(store, { person: { firstName: 'Niccolò', lastName: 'Perché', birthDate: '1950-03-10' } })
  const gone = createPerson(store, { person: { firstName: 'Mario', lastName: 'Cancellato', birthDate: '1949-01-01' } })
  deletePerson(store, gone.publicCode)
  personCode = p.publicCode
  const a = saveAssessment(store, { personCode, assessmentDate: '2026-12-10', ruleSetVersion: '2026-11-19' })
  recordConsent(store, { personCode, consentType: 'privacy_informativa', consentVersion: 'informativa-v1', status: 'given', collectedBy: 'A' })
  await svc.generateRecommendationsPdf({ assessmentId: a.id, recipient: 'person' })
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const ctx = () => ({ store, documentsDir: dir, appVersion: '0.1.0', kdf })

describe('export cifrato', () => {
  it('fa il giro completo: contenuto, soft-delete e documenti con hash verificato', async () => {
    const built = await createExport(ctx(), PASSWORD)
    expect(built.filename).toMatch(/^giornate-[\x20-\x7e]+-\d{8}-\d{4}\.gpexport$/)
    const { data, files } = await readExport(built.bytes, PASSWORD)
    expect(data.counts).toEqual({ persons: 2, assessments: 1, consents: 1, documents: 1 })
    expect(data.persons.some((p) => p.deleted_at)).toBe(true)
    expect(Object.keys(files)).toHaveLength(1)
    expect(data.assessment_details.task).toBeDefined()
    expect(data.audit.length).toBeGreaterThan(0)
  })

  it('non contiene in chiaro nomi, dati o nomi dei documenti', async () => {
    const { bytes } = await createExport(ctx(), PASSWORD)
    const text = bytes.toString('latin1') + bytes.toString('utf8')
    for (const s of ['Niccol', 'Perch', 'Raccomandazioni', 'data.json', 'documents/', '%PDF', 'Operatore']) expect(text).not.toContain(s)
  })

  it('rifiuta password errata, file alterato o troncato con lo stesso messaggio', async () => {
    const { bytes } = await createExport(ctx(), PASSWORD)
    const tampered = Buffer.from(bytes)
    tampered[tampered.length - 20] = (tampered[tampered.length - 20] as number) ^ 1
    const msgs: string[] = []
    for (const [file, pw] of [[bytes, 'password-sbagliata'], [tampered, PASSWORD], [bytes.subarray(0, bytes.length - 5), PASSWORD]] as const) {
      await readExport(Buffer.from(file), pw).catch((e: Error) => msgs.push(e.message))
    }
    expect(msgs).toHaveLength(3)
    expect(new Set(msgs).size).toBe(1)
  })

  it('rifiuta una export_version sconosciuta e un documento con hash non coerente', async () => {
    const mk = async (entries: Record<string, Uint8Array>) => encryptArchive(Buffer.from(zipSync(entries)), PASSWORD, kdf)
    const base = await createExport(ctx(), PASSWORD)
    const { data } = await readExport(base.bytes, PASSWORD)
    await expect(readExport(await mk({ 'data.json': strToU8(JSON.stringify({ ...data, export_version: '9.9' })) }), PASSWORD)).rejects.toThrow(/non riconosciuta/)
    await expect(readExport(await mk({ 'data.json': strToU8(JSON.stringify(data)), [data.documents[0]!.archive_path]: strToU8('%PDF-diverso') }), PASSWORD)).rejects.toThrow(/impronta/)
    await expect(readExport(await mk({ 'data.json': strToU8(JSON.stringify(data)), '../evil.txt': strToU8('x') }), PASSWORD)).rejects.toThrow(/percorsi/)
  })

  it('interrompe l’export se il file di un documento manca', async () => {
    unlinkSync(join(dir, store.get<{ storage_path: string }>('SELECT storage_path FROM document')!.storage_path))
    await expect(createExport(ctx(), PASSWORD)).rejects.toThrow(/non trovato/)
  })

  it('handler: valida la password, salva e registra l’audit solo a salvataggio avvenuto', async () => {
    let saved: Buffer | null = null
    const handlers = createHandlers(store, {
      service: svc,
      dialogs: { pickPdf: async () => null, pickExport: async () => null, open: async () => {}, saveAs: async (_n, b) => { saved = b; return true } },
      exchange: { documentsDir: dir, appVersion: '0.1.0', kdf }
    })
    const bad = await invokeAsync(handlers, CHANNELS.exportArchive, [{ password: 'corta', passwordConfirm: 'corta' }])
    expect(bad.ok).toBe(false)
    const mismatch = await invokeAsync(handlers, CHANNELS.exportArchive, [{ password: PASSWORD, passwordConfirm: 'diversa-diversa' }])
    expect(mismatch.ok).toBe(false)
    expect(saved).toBeNull()
    const rev = store.requireLocalDataset().revision
    const ok = await invokeAsync(handlers, CHANNELS.exportArchive, [{ password: PASSWORD, passwordConfirm: PASSWORD }])
    expect(ok.ok).toBe(true)
    await readExport(saved!, PASSWORD)
    expect(store.requireLocalDataset().revision).toBe(rev)
    const audit = store.get<{ after_json: string }>("SELECT after_json FROM audit_event WHERE action = 'export.create'")!
    expect(audit.after_json).not.toContain(PASSWORD)
  })
})
