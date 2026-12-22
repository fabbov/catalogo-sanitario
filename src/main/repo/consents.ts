import { consentInputSchema, documentInputSchema, publicCodeSchema } from '@shared/schemas'
import type { ConsentRecord, DocumentRecord } from '@shared/types'
import { Store } from '../db/store'

export type { ConsentRecord, DocumentRecord }

export function recordConsent(store: Store, input: unknown): ConsentRecord {
  const c = consentInputSchema.parse(input)
  return store.write((dataset) => {
    store.assertOwnedPerson(c.personCode, dataset)
    const id = store.newId()
    store.run(
      `INSERT INTO consent_record (id, person_code, consent_type, consent_version, status, signed_at, collected_by, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, c.personCode, c.consentType, c.consentVersion, c.status, c.signedAt, c.collectedBy, c.notes, store.nowIso
    )
    const created = listConsents(store, c.personCode).find((x) => x.id === id) as ConsentRecord
    store.audit(dataset, 'consent.record', 'consent_record', id, null, created)
    return created
  })
}

/** Dal più recente: lo storico dei consensi non si sovrascrive, ogni registrazione è una nuova riga. */
export function listConsents(store: Store, personCode: string): ConsentRecord[] {
  return store
    .all<{
      id: string; person_code: string; consent_type: string; consent_version: string; status: string
      signed_at: string | null; collected_by: string; notes: string | null; created_at: string
    }>('SELECT * FROM consent_record WHERE person_code = ? ORDER BY created_at DESC, rowid DESC', personCode)
    .map((r) => ({
      id: r.id, personCode: r.person_code, consentType: r.consent_type, consentVersion: r.consent_version,
      status: r.status, signedAt: r.signed_at, collectedBy: r.collected_by, notes: r.notes, createdAt: r.created_at
    }))
}

/** Vero se esiste un consenso `given` più recente di ogni eventuale revoca; serve solo a segnalare, non a bloccare. */
export function hasValidConsent(store: Store, personCode: string, consentType = 'privacy_informativa'): boolean {
  const latest = listConsents(store, personCode).find((c) => c.consentType === consentType)
  return latest?.status === 'given'
}

/** Registra i metadati di un documento già scritto su disco (il file va scritto per intero prima). */
export function registerDocument(store: Store, input: unknown, auditExtra: Record<string, unknown> = {}): DocumentRecord {
  const d = documentInputSchema.parse(input)
  return store.write((dataset) => {
    store.assertOwnedPerson(d.personCode, dataset)
    const id = store.newId()
    store.run(
      `INSERT INTO document (id, person_code, assessment_id, consent_record_id, type, filename, storage_path,
         sha256, size_bytes, generated_at, generated_by, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'local')`,
      id, d.personCode, d.assessmentId, d.consentRecordId, d.type, d.filename, d.storagePath,
      d.sha256, d.sizeBytes, store.nowIso, d.generatedBy
    )
    const created = listDocuments(store, d.personCode).find((x) => x.id === id) as DocumentRecord
    store.audit(dataset, 'document.register', 'document', id, null, { ...created, ...auditExtra })
    return created
  })
}

export function listDocuments(store: Store, personCodeInput: string): DocumentRecord[] {
  const personCode = publicCodeSchema.parse(personCodeInput)
  return store
    .all<{
      id: string; person_code: string; assessment_id: string | null; consent_record_id: string | null
      type: string; filename: string; storage_path: string; sha256: string; size_bytes: number
      generated_at: string; generated_by: string; source: string
    }>('SELECT * FROM document WHERE person_code = ? ORDER BY generated_at DESC, rowid DESC', personCode)
    .map((r) => ({
      id: r.id, personCode: r.person_code, assessmentId: r.assessment_id, consentRecordId: r.consent_record_id,
      type: r.type, filename: r.filename, storagePath: r.storage_path, sha256: r.sha256,
      sizeBytes: r.size_bytes, generatedAt: r.generated_at, generatedBy: r.generated_by, source: r.source
    }))
}
