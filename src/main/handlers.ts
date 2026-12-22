import { z } from 'zod'
import { CHANNELS, type ApiError, type ApiResult } from '@shared/api'
import { datasetInitSchema, publicCodeSchema } from '@shared/schemas'
import {
  DuplicateAssessmentDateError, PossibleDuplicateError, Store
} from './db/store'
import { getLocalDataset, initLocalDataset } from './repo/dataset'
import {
  createPerson, deletePerson, getPerson, listPersons, updatePerson
} from './repo/persons'
import {
  deleteAssessment, getAssessment, listAssessments, saveAssessment
} from './repo/assessments'
import { listConsents, listDocuments, recordConsent } from './repo/consents'

import { pinSchema, setPinSchema, exportInputSchema, importApplyInputSchema, importPreviewInputSchema } from '@shared/schemas'
import { createHash, randomUUID } from 'node:crypto'
import { createExport, readExport } from './exchange/archive'
import { ImportService, type ImportFile } from './exchange/import'
import type { KdfParams } from './exchange/crypto'
import { LockedError, PinError, type LockService } from './lock'
import { DocumentError, type DocumentService } from './documents/service'

type Handler = (...args: unknown[]) => unknown

/** Operazioni che toccano file e finestre di sistema: le fornisce il processo main (o un finto nei test). */
export interface DocumentDialogs {
  pickPdf(): Promise<{ filename: string; bytes: Buffer } | null>
  pickExport(): Promise<{ filename: string; bytes: Buffer } | null>
  open(absolutePath: string): Promise<void>
  saveAs(defaultName: string, bytes: Buffer): Promise<boolean>
}
export interface DocumentDeps {
  service: DocumentService
  dialogs: DocumentDialogs
  exchange?: { documentsDir: string; appVersion: string; kdf?: KdfParams }
}

function toApiError(err: unknown): ApiError {
  if (err instanceof PossibleDuplicateError) return { name: err.name, message: err.message, details: err.candidates }
  if (err instanceof DuplicateAssessmentDateError) return { name: err.name, message: err.message, details: { existingId: err.existingId } }
  if (err instanceof z.ZodError) {
    return { name: 'ValidationError', message: 'Dati non validi', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) }
  }
  if (err instanceof Error) {
    const known = ['ReadOnlyRecordError', 'NotFoundError', 'DatasetNotInitializedError', 'DocumentError', 'LockedError', 'PinError']
    return known.includes(err.name) ? { name: err.name, message: err.message } : { name: 'Error', message: err.message }
  }
  return { name: 'Error', message: 'Errore sconosciuto' }
}

/**
 * Funzioni esposte alla UI. Ogni argomento arriva da un altro processo e va considerato non attendibile:
 * viene validato qui (e di nuovo nei repository, che sono l'ultima difesa, compresa la sola lettura).
 */
export function createHandlers(store: Store, docs?: DocumentDeps, lock?: LockService): Record<string, Handler> {
  const handlers = buildHandlers(store, docs, lock)
  if (!lock) return handlers
  const open = new Set<string>(Object.values(LOCK_CHANNELS))
  // Con l'app bloccata il processo principale rifiuta ogni operazione sui dati, non solo la UI.
  return Object.fromEntries(Object.entries(handlers).map(([channel, fn]) => [channel, (...args: unknown[]) => {
    if (open.has(channel)) return fn(...args)
    if (lock.isLocked()) throw new LockedError()
    lock.touch()
    return fn(...args)
  }]))
}

const LOCK_CHANNELS = [CHANNELS.getLockState, CHANNELS.touch, CHANNELS.unlock, CHANNELS.lockNow, CHANNELS.setPin, CHANNELS.removePin]

function buildHandlers(store: Store, docs?: DocumentDeps, lock?: LockService): Record<string, Handler> {
  const code = (v: unknown) => publicCodeSchema.parse(v)
  const needDocs = (): DocumentDeps => {
    if (!docs) throw new DocumentError('Funzione documenti non disponibile.')
    return docs
  }
  const needLock = (): LockService => {
    if (!lock) throw new PinError('Blocco con PIN non disponibile.')
    return lock
  }
  let pending: { token: string; file: ImportFile; at: number } | null = null
  const importer = (): ImportService => {
    const d = needDocs()
    if (!d.exchange) throw new DocumentError('Funzione import non disponibile.')
    return new ImportService(store, d.exchange.documentsDir)
  }
  const PENDING_TTL_MS = 15 * 60 * 1000
  return {
    [CHANNELS.getDataset]: () => getLocalDataset(store),
    [CHANNELS.initDataset]: (input) => initLocalDataset(store, datasetInitSchema.parse(input)),
    [CHANNELS.listPersons]: (search) => listPersons(store, z.string().max(200).optional().parse(search)),
    [CHANNELS.getPerson]: (id) => getPerson(store, code(id)),
    [CHANNELS.createPerson]: (person, confirmDuplicate) =>
      createPerson(store, { person, confirmDuplicate: confirmDuplicate ?? false }),
    [CHANNELS.updatePerson]: (publicCode, person, confirmDuplicate) =>
      updatePerson(store, { publicCode, person, confirmDuplicate: confirmDuplicate ?? false }),
    [CHANNELS.deletePerson]: (id) => (deletePerson(store, id), null),
    [CHANNELS.listAssessments]: (id) => listAssessments(store, code(id)),
    [CHANNELS.getAssessment]: (id) => getAssessment(store, code(id)),
    [CHANNELS.saveAssessment]: (input) => saveAssessment(store, input),
    [CHANNELS.deleteAssessment]: (id) => (deleteAssessment(store, id), null),
    [CHANNELS.listConsents]: (id) => listConsents(store, code(id)),
    [CHANNELS.recordConsent]: (input) => recordConsent(store, input),
    [CHANNELS.listPersonDocuments]: (id) => listDocuments(store, code(id)),
    [CHANNELS.generateRecommendationsPdf]: (input) => needDocs().service.generateRecommendationsPdf(input),
    [CHANNELS.generateEmailDraft]: (input) => needDocs().service.generateEmailDraft(input),
    [CHANNELS.storePrivacyPdf]: async (personCode) => {
      const d = needDocs()
      const personCodeOk = code(personCode)
      const picked = await d.dialogs.pickPdf()
      return picked ? d.service.storePrivacyPdf(personCodeOk, picked.filename, picked.bytes) : null
    },
    [CHANNELS.openDocument]: async (id) => {
      const d = needDocs()
      await d.dialogs.open(d.service.readDocument(code(id)).absolutePath)
      return null
    },
    [CHANNELS.saveDocumentAs]: async (id) => {
      const d = needDocs()
      const { record, bytes } = d.service.readDocument(code(id))
      return d.dialogs.saveAs(record.filename, bytes)
    },
    [CHANNELS.exportArchive]: async (input) => {
      const d = needDocs()
      if (!d.exchange) throw new DocumentError('Funzione export non disponibile.')
      const { password } = exportInputSchema.parse(input)
      const built = await createExport({ store, ...d.exchange }, password)
      const saved = await d.dialogs.saveAs(built.filename, built.bytes)
      if (saved) {
        store.transaction(() => {
          store.audit(store.requireLocalDataset(), 'export.create', 'export', null, null,
            { filename: built.filename, fileHash: built.sha256, counts: built.counts })
        })
      }
      return { saved, filename: built.filename, counts: built.counts }
    },
    [CHANNELS.previewImport]: async (input) => {
      const { password } = importPreviewInputSchema.parse(input)
      const imp = importer()
      const picked = await needDocs().dialogs.pickExport()
      pending = null
      if (!picked) return null
      const { data, files } = await readExport(picked.bytes, password)
      const file: ImportFile = { data, files, fileHash: createHash('sha256').update(picked.bytes).digest('hex') }
      const token = randomUUID()
      const preview = imp.preview(file, token)
      pending = { token, file, at: Date.now() }
      return preview
    },
    [CHANNELS.applyImport]: (input) => {
      const { token, restoreDatasetId } = importApplyInputSchema.parse(input)
      if (!pending || pending.token !== token || Date.now() - pending.at > PENDING_TTL_MS) {
        pending = null
        throw new DocumentError('Anteprima scaduta: seleziona di nuovo il file.')
      }
      const file = pending.file
      pending = null
      return importer().apply(file, restoreDatasetId)
    },
    [CHANNELS.discardImport]: () => { pending = null; return null },
    [CHANNELS.listImports]: () => importer().list(),
    [CHANNELS.undoLastImport]: () => importer().undoLast(),
    [CHANNELS.getLockState]: () => lock?.state() ?? { pinSet: false, locked: false, idleMinutes: 0 },
    [CHANNELS.touch]: () => { lock?.touch(); return null },
    [CHANNELS.unlock]: (pin) => { needLock().unlock(pinSchema.parse(pin)); return null },
    [CHANNELS.lockNow]: () => { lock?.lockNow(); return null },
    [CHANNELS.setPin]: (input) => { const v = setPinSchema.parse(input); needLock().setPin(v.pin, v.currentPin); return null },
    [CHANNELS.removePin]: (pin) => { needLock().removePin(pinSchema.parse(pin)); return null }
  }
}

export function invoke(handlers: Record<string, Handler>, channel: string, args: unknown[]): ApiResult<unknown> {
  const handler = handlers[channel]
  if (!handler) return { ok: false, error: { name: 'Error', message: 'Operazione non consentita' } }
  try {
    return { ok: true, data: handler(...args) }
  } catch (err) {
    return { ok: false, error: toApiError(err) }
  }
}

/** Come `invoke`, ma attende anche i handler asincroni (documenti). */
export async function invokeAsync(handlers: Record<string, Handler>, channel: string, args: unknown[]): Promise<ApiResult<unknown>> {
  const handler = handlers[channel]
  if (!handler) return { ok: false, error: { name: 'Error', message: 'Operazione non consentita' } }
  try {
    return { ok: true, data: await handler(...args) }
  } catch (err) {
    return { ok: false, error: toApiError(err) }
  }
}
