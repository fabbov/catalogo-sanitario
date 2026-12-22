import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { z } from 'zod'
import { RULE_SET_2026_11_19 } from '@shared/rules/ruleset'
import { safeFileName } from '../documents/templates'
import type { Store } from '../db/store'
import { decryptArchive, encryptArchive, ExportFormatError, type KdfParams } from './crypto'

export const EXPORT_VERSION = '1.0'
export const MAX_DATA_JSON_BYTES = 200 * 1024 * 1024
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex')
const ARCHIVE_PATH_RE = /^documents\/[0-9a-f]{64}\.(pdf|eml)$/

const row = z.object({}).passthrough()
const dataSchema = z.object({
  export_version: z.string(),
  app_version: z.string(),
  rule_set_version: z.string(),
  exported_by: z.string(),
  exported_at: z.string(),
  datasets: z.array(z.object({
    dataset_id: z.string(), operator_name: z.string(), zone: z.string(), restore_epoch: z.number().int(), revision: z.number().int()
  })),
  counts: z.object({ persons: z.number(), assessments: z.number(), consents: z.number(), documents: z.number() }),
  persons: z.array(row.extend({ public_code: z.string(), dataset_id: z.string() })),
  assessments: z.array(row.extend({ id: z.string(), person_code: z.string() })),
  assessment_details: z.record(z.string(), z.array(row)),
  consents: z.array(row.extend({ id: z.string(), person_code: z.string() })),
  documents: z.array(row.extend({
    id: z.string(), person_code: z.string(), sha256: z.string(), size_bytes: z.number().int(), archive_path: z.string()
  })),
  audit: z.array(row.extend({ id: z.string(), dataset_id: z.string() }))
})
export type ExportData = z.infer<typeof dataSchema>

const DETAIL_TABLES = ['wg_answer', 'dysphagia_answer', 'dysphagia_history', 'measurement', 'exam', 'screening', 'vaccination', 'task'] as const

export class ExportError extends Error {
  constructor(message: string) { super(message); this.name = 'ExportError' }
}

export interface ExportContext {
  store: Store
  /** Cartella radice dei documenti (quella dei `storage_path`). */
  documentsDir: string
  appVersion: string
  kdf?: KdfParams
}

export interface BuiltExport { filename: string; bytes: Buffer; sha256: string; counts: ExportData['counts'] }

/** Snapshot completo dell'archivio: schede proprie e importate, righe cancellate incluse. */
export function buildSnapshot(ctx: ExportContext): { data: ExportData; files: Record<string, Uint8Array> } {
  const { store } = ctx
  const local = store.requireLocalDataset()
  const files: Record<string, Uint8Array> = {}
  const all = (sql: string) => store.all<Record<string, unknown>>(sql).map((r) => ({ ...r }))

  const documents = store.all<Record<string, unknown> & { id: string; person_code: string; storage_path: string; sha256: string; size_bytes: number; filename: string }>(
    'SELECT * FROM document ORDER BY person_code, generated_at, id'
  ).map(({ storage_path, ...doc }) => {
    let bytes: Buffer
    try { bytes = readFileSync(join(ctx.documentsDir, storage_path)) } catch {
      throw new ExportError(`File del documento "${doc.filename}" non trovato sul disco: export interrotto.`)
    }
    if (bytes.length !== doc.size_bytes || sha256(bytes) !== doc.sha256) {
      throw new ExportError(`Il documento "${doc.filename}" non corrisponde all’impronta registrata: export interrotto.`)
    }
    const archive_path = `documents/${doc.sha256}.${storage_path.endsWith('.eml') ? 'eml' : 'pdf'}`
    files[archive_path] = bytes
    return { ...doc, archive_path }
  })

  const persons = all('SELECT * FROM person ORDER BY public_code') as ExportData['persons']
  const assessments = all('SELECT * FROM assessment ORDER BY person_code, assessment_date, id') as ExportData['assessments']
  const consents = all('SELECT * FROM consent_record ORDER BY person_code, created_at, id') as ExportData['consents']
  const assessment_details: ExportData['assessment_details'] = {}
  for (const t of DETAIL_TABLES) assessment_details[t] = all(`SELECT * FROM ${t} ORDER BY assessment_id, rowid`)

  const data: ExportData = {
    export_version: EXPORT_VERSION,
    app_version: ctx.appVersion,
    rule_set_version: RULE_SET_2026_11_19.version,
    exported_by: local.datasetId,
    exported_at: store.nowIso,
    datasets: store.all<{ dataset_id: string; operator_name: string; zone: string; restore_epoch: number; revision: number }>(
      'SELECT dataset_id, operator_name, zone, restore_epoch, revision FROM dataset ORDER BY dataset_id'
    ),
    counts: { persons: persons.length, assessments: assessments.length, consents: consents.length, documents: documents.length },
    persons, assessments, assessment_details, consents,
    documents: documents as ExportData['documents'],
    audit: all('SELECT * FROM audit_event ORDER BY occurred_at, id') as ExportData['audit']
  }
  return { data, files }
}

export function exportFileName(operatorName: string, now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`
  return `giornate-${safeFileName(operatorName) || 'operatore'}-${stamp}.gpexport`
}

export async function createExport(ctx: ExportContext, password: string): Promise<BuiltExport> {
  const { data, files } = buildSnapshot(ctx)
  const zip = zipSync({ 'data.json': strToU8(JSON.stringify(data)), ...files }, { level: 6 })
  const bytes = await encryptArchive(Buffer.from(zip), password, ctx.kdf)
  const operator = ctx.store.requireLocalDataset().operatorName
  return { filename: exportFileName(operator, ctx.store.now()), bytes, sha256: sha256(bytes), counts: data.counts }
}

/** Lettura e verifica (§11 passo 1): password, versione, schema, percorsi, hash e presenza dei documenti. Non scrive nulla. */
export async function readExport(file: Buffer, password: string): Promise<{ data: ExportData; files: Record<string, Uint8Array> }> {
  const zip = await decryptArchive(file, password)
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(zip, {
      filter: (e) => {
        const limit = e.name === 'data.json' ? MAX_DATA_JSON_BYTES : MAX_DOCUMENT_BYTES
        if (e.name !== 'data.json' && !ARCHIVE_PATH_RE.test(e.name)) throw new ExportFormatError('L’archivio contiene percorsi non ammessi.')
        if (e.originalSize > limit) throw new ExportFormatError('L’archivio contiene file troppo grandi.')
        return true
      }
    })
  } catch (err) {
    if (err instanceof ExportFormatError) throw err
    throw new ExportFormatError('Archivio non leggibile.')
  }
  const json = entries['data.json']
  if (!json) throw new ExportFormatError('Archivio privo di data.json.')
  let raw: unknown
  try { raw = JSON.parse(strFromU8(json)) } catch { throw new ExportFormatError('data.json non è un JSON valido.') }
  const version = (raw as { export_version?: unknown } | null)?.export_version
  if (version !== EXPORT_VERSION) {
    throw new ExportFormatError(`Versione di export "${String(version)}" non riconosciuta: aggiorna l’applicazione.`)
  }
  const parsed = dataSchema.safeParse(raw)
  if (!parsed.success) throw new ExportFormatError('Struttura dei dati non valida.')
  const data = parsed.data
  const c = data.counts
  if (c.persons !== data.persons.length || c.assessments !== data.assessments.length ||
      c.consents !== data.consents.length || c.documents !== data.documents.length) {
    throw new ExportFormatError('I conteggi dichiarati non corrispondono al contenuto.')
  }
  const referenced = new Set<string>()
  for (const d of data.documents) {
    if (!ARCHIVE_PATH_RE.test(d.archive_path) || !d.archive_path.includes(d.sha256)) throw new ExportFormatError('Percorso documento non valido.')
    const bytes = entries[d.archive_path]
    if (!bytes) throw new ExportFormatError('Documento mancante nell’archivio.')
    if (bytes.length !== d.size_bytes || sha256(bytes) !== d.sha256) throw new ExportFormatError('Un documento non corrisponde alla sua impronta (hash).')
    referenced.add(d.archive_path)
  }
  for (const name of Object.keys(entries)) {
    if (name !== 'data.json' && !referenced.has(name)) throw new ExportFormatError('L’archivio contiene file non dichiarati.')
  }
  const { 'data.json': _omit, ...files } = entries
  return { data, files }
}
