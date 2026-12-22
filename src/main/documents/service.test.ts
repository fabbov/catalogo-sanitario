import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../db/connection'
import { Store } from '../db/store'
import { initLocalDataset } from '../repo/dataset'
import { createPerson } from '../repo/persons'
import { saveAssessment } from '../repo/assessments'
import { listDocuments, recordConsent } from '../repo/consents'
import { DocumentError, DocumentService } from './service'

let dir: string
let store: Store
let html: string[]
let svc: DocumentService

const PDF = Buffer.from('%PDF-1.4 finto')

function seed(email?: string) {
  const p = createPerson(store, { person: { firstName: 'José', lastName: 'Perché', birthDate: '1950-03-10', referenceEmail: email } })
  const a = saveAssessment(store, { personCode: p.publicCode, assessmentDate: '2026-12-10', ruleSetVersion: '2026-11-19' })
  return { p, a }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gp-doc-'))
  store = new Store(openDatabase(':memory:'))
  initLocalDataset(store, { operatorName: 'Operatore A', zone: 'Zona 1' })
  html = []
  svc = new DocumentService(store, {
    dir, flyerPng: Buffer.from('PNGDATA'), fontCss: '',
    renderPdf: async (h) => { html.push(h); return PDF }
  })
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('documenti', () => {
  it('genera il PDF raccomandazioni con hash corretto, accenti e autorizzazione registrata', async () => {
    const { p, a } = seed()
    const doc = await svc.generateRecommendationsPdf({ assessmentId: a.id, recipient: 'caregiver' })
    expect(doc.type).toBe('recommendations_pdf')
    expect(doc.filename).toMatch(/^[\x20-\x7e]+$/)
    expect(html[0]).toContain('Perché')
    expect(svc.readDocument(doc.id).bytes.equals(PDF)).toBe(true)
    const audit = store.all<{ payload: string }>("SELECT * FROM audit_event WHERE entity_type = 'document'")
    expect(JSON.stringify(audit)).toContain('caregiver')
    expect(listDocuments(store, p.publicCode)).toHaveLength(1)
  })

  it('crea la bozza .eml con PDF e volantino allegati', async () => {
    const { a } = seed('famiglia@example.it')
    const doc = await svc.generateEmailDraft({ assessmentId: a.id, recipient: 'person' })
    const eml = readFileSync(svc.readDocument(doc.id).absolutePath, 'utf8')
    expect(doc.type).toBe('eml')
    expect(eml).toContain('To: famiglia@example.it')
    expect(eml).toContain('X-Unsent: 1')
    expect(eml).toContain('application/pdf')
    expect(eml).toContain('image/png')
  })

  it('rifiuta e-mail mancante senza creare file', async () => {
    const { p, a } = seed()
    await expect(svc.generateEmailDraft({ assessmentId: a.id, recipient: 'person' })).rejects.toThrow()
    expect(listDocuments(store, p.publicCode)).toHaveLength(0)
  })

  it('archivia il PDF firmato solo con consenso given e valida il file', () => {
    const { p } = seed()
    expect(() => svc.storePrivacyPdf(p.publicCode, 'f.pdf', PDF)).toThrow(DocumentError)
    const c = recordConsent(store, { personCode: p.publicCode, consentType: 'privacy_informativa', consentVersion: 'informativa-v1', status: 'given', collectedBy: 'A' })
    expect(() => svc.storePrivacyPdf(p.publicCode, 'f.pdf', Buffer.from('non pdf'))).toThrow(DocumentError)
    const doc = svc.storePrivacyPdf(p.publicCode, 'Informativa firmata.pdf', PDF)
    expect(doc.consentRecordId).toBe(c.id)
    expect(doc.type).toBe('privacy_signed_pdf')
  })

  it('rileva un file alterato', async () => {
    const { a } = seed()
    const doc = await svc.generateRecommendationsPdf({ assessmentId: a.id, recipient: 'person' })
    writeFileSync(join(dir, doc.storagePath), Buffer.from('%PDF-manomesso'))
    expect(() => svc.readDocument(doc.id)).toThrow(/alterato/)
  })
})
