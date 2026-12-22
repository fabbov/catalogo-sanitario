import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { generateDocumentSchema, publicCodeSchema } from '@shared/schemas'
import type { DocumentRecord } from '@shared/types'
import { NotFoundError, Store } from '../db/store'
import { getAssessment } from '../repo/assessments'
import { listConsents, listDocuments, registerDocument } from '../repo/consents'
import { getPerson } from '../repo/persons'
import {
  buildEmailBody, buildEml, buildRecommendationsHtml, groupOpenTasks, safeFileName, EMAIL_RE
} from './templates'

export const MAX_PRIVACY_PDF_BYTES = 20 * 1024 * 1024

export interface DocumentPorts {
  /** Cartella radice dei documenti (sotto la cartella dati dell'utente). */
  dir: string
  /** HTML A4 → PDF (in Electron: stampa di una finestra nascosta). */
  renderPdf(html: string): Promise<Buffer>
  flyerPng: Buffer
  fontCss: string
  now?: () => Date
}

export class DocumentError extends Error {
  constructor(message: string) { super(message); this.name = 'DocumentError' }
}

const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex')

/** Scrive il file per intero (tmp + rename) prima che il DB lo referenzi. */
export function writeFileAtomic(path: string, bytes: Buffer): void {
  mkdirSync(join(path, '..'), { recursive: true, mode: 0o700 })
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  try {
    writeFileSync(tmp, bytes, { mode: 0o600 })
    renameSync(tmp, path)
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp)
  }
}

export class DocumentService {
  constructor(private readonly store: Store, private readonly ports: DocumentPorts) {}

  private now(): Date { return this.ports.now?.() ?? new Date() }

  private loadAssessmentContext(assessmentId: string) {
    const a = getAssessment(this.store, assessmentId)
    if (!a) throw new NotFoundError('Valutazione')
    const person = getPerson(this.store, a.personCode)
    if (!person) throw new NotFoundError('Persona')
    return { a, person }
  }

  private async buildPdf(a: ReturnType<typeof getAssessment> & object, personName: string, personCode: string, operatorName: string) {
    const groups = groupOpenTasks(a.tasks)
    const html = buildRecommendationsHtml({
      personName, personCode, assessmentDate: a.assessmentDate, groups,
      generatedAt: this.now().toISOString(), operatorName, fontCss: this.ports.fontCss
    })
    const bytes = await this.ports.renderPdf(html)
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new DocumentError('Generazione del PDF non riuscita.')
    return { bytes, groups }
  }

  private store_(personCode: string, type: DocumentRecord['type'], filename: string, relPath: string, bytes: Buffer,
    extra: { assessmentId?: string | null; consentRecordId?: string | null; audit?: Record<string, unknown> }): DocumentRecord {
    const operator = this.store.requireLocalDataset().operatorName
    writeFileAtomic(join(this.ports.dir, relPath), bytes)
    return registerDocument(
      this.store,
      {
        personCode, assessmentId: extra.assessmentId ?? null, consentRecordId: extra.consentRecordId ?? null,
        type, filename, storagePath: relPath, sha256: sha256(bytes), sizeBytes: bytes.length, generatedBy: operator
      },
      extra.audit
    )
  }

  /** PDF “Raccomandazioni per la prevenzione” (RF-DOC-01). Registra a chi viene consegnato (RF-DOC-09). */
  async generateRecommendationsPdf(input: unknown): Promise<DocumentRecord> {
    const { assessmentId, recipient } = generateDocumentSchema.parse(input)
    const { a, person } = this.loadAssessmentContext(assessmentId)
    this.store.assertOwnedPerson(person.publicCode, this.store.requireLocalDataset())
    const name = `${person.firstName} ${person.lastName}`
    const { bytes } = await this.buildPdf(a, name, person.publicCode, this.store.requireLocalDataset().operatorName)
    const hash = sha256(bytes)
    return this.store_(person.publicCode, 'recommendations_pdf',
      `Raccomandazioni_${safeFileName(name)}_${a.assessmentDate}.pdf`, `documents/${hash}.pdf`, bytes,
      { assessmentId, audit: { deliveryAuthorization: { recipient, at: this.now().toISOString() } } })
  }

  /** Bozza `.eml` con PDF e volantino allegati (RF-DOC-02/03); salva anche il PDF allegato. */
  async generateEmailDraft(input: unknown): Promise<DocumentRecord> {
    const { assessmentId, recipient } = generateDocumentSchema.parse(input)
    const { a, person } = this.loadAssessmentContext(assessmentId)
    const dataset = this.store.requireLocalDataset()
    this.store.assertOwnedPerson(person.publicCode, dataset)
    const to = (person.referenceEmail ?? '').trim()
    if (!to) throw new DocumentError('Manca l’e-mail della persona di riferimento: aggiungila nell’anagrafica.')
    if (!EMAIL_RE.test(to)) throw new DocumentError('L’indirizzo e-mail della persona di riferimento non è valido.')

    const name = `${person.firstName} ${person.lastName}`
    const { bytes: pdf, groups } = await this.buildPdf(a, name, person.publicCode, dataset.operatorName)
    const pdfHash = sha256(pdf)
    const base = safeFileName(name)
    const authorization = { deliveryAuthorization: { recipient, at: this.now().toISOString() } }
    this.store_(person.publicCode, 'recommendations_pdf', `Raccomandazioni_${base}_${a.assessmentDate}.pdf`,
      `documents/${pdfHash}.pdf`, pdf, { assessmentId, audit: authorization })

    const eml = Buffer.from(buildEml({
      to,
      subject: `Raccomandazioni della valutazione - ${name}`,
      body: buildEmailBody(a.assessmentDate, groups),
      attachments: [
        { filename: `Raccomandazioni_${base}.pdf`, contentType: 'application/pdf', bytes: pdf },
        { filename: 'Denti_e_bocca_puliti.png', contentType: 'image/png', bytes: this.ports.flyerPng }
      ],
      boundary: `=_Prevenzione_${randomBytes(8).toString('hex')}`
    }))
    return this.store_(person.publicCode, 'eml', `Email_${base}_${a.assessmentDate}.eml`,
      `documents/${sha256(eml)}.eml`, eml, { assessmentId, audit: authorization })
  }

  /** Archivia il PDF firmato della privacy e lo collega al consenso `given` più recente. */
  storePrivacyPdf(personCodeInput: string, filename: string, bytes: Buffer): DocumentRecord {
    const personCode = publicCodeSchema.parse(personCodeInput)
    if (bytes.length === 0 || bytes.length > MAX_PRIVACY_PDF_BYTES) throw new DocumentError('Il PDF è vuoto o supera i 20 MB.')
    if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new DocumentError('Il file selezionato non è un PDF.')
    const consent = listConsents(this.store, personCode).find((c) => c.consentType === 'privacy_informativa')
    if (consent?.status !== 'given') {
      throw new DocumentError('Registra prima la presa visione dell’informativa, poi archivia il PDF firmato.')
    }
    const hash = sha256(bytes)
    return this.store_(personCode, 'privacy_signed_pdf', safeFileName(filename.replace(/\.pdf$/i, '')) + '.pdf',
      `documents/privacy/${personCode}-${hash}.pdf`, bytes, { consentRecordId: consent.id })
  }

  /** Legge un documento verificandone l'integrità (hash e dimensione) rispetto ai metadati. */
  readDocument(idInput: string): { record: DocumentRecord; bytes: Buffer; absolutePath: string } {
    const id = publicCodeSchema.parse(idInput)
    const row = this.store.get<{ person_code: string }>('SELECT person_code FROM document WHERE id = ?', id)
    if (!row) throw new NotFoundError('Documento')
    const record = listDocuments(this.store, row.person_code).find((d) => d.id === id) as DocumentRecord
    const absolutePath = join(this.ports.dir, record.storagePath)
    if (!existsSync(absolutePath)) throw new DocumentError('File del documento non trovato sul disco.')
    const bytes = readFileSync(absolutePath)
    if (bytes.length !== record.sizeBytes || sha256(bytes) !== record.sha256) {
      throw new DocumentError('Il file non corrisponde all’impronta registrata (hash): documento alterato o danneggiato.')
    }
    return { record, bytes, absolutePath }
  }
}
