// Contratto tra UI e processo principale. La UI vede solo queste funzioni (via preload).
import type {
  AssessmentDetail, AssessmentSummary, ConsentRecord, DocumentRecord, ImportBatchSummary, ImportPreview, LocalDataset, PersonRecord
} from './types'
import type { AssessmentInput, ConsentInput, DatasetInit, ExportInput, GenerateDocumentInput, PersonInput } from './schemas'

export type ApiError = {
  name: string
  message: string
  /** Presente per PossibleDuplicateError e DuplicateAssessmentDateError. */
  details?: unknown
}
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError }

export interface Api {
  getDataset(): Promise<ApiResult<LocalDataset | null>>
  initDataset(input: DatasetInit): Promise<ApiResult<LocalDataset>>
  listPersons(search?: string): Promise<ApiResult<PersonRecord[]>>
  getPerson(publicCode: string): Promise<ApiResult<PersonRecord | null>>
  createPerson(person: PersonInput, confirmDuplicate?: boolean): Promise<ApiResult<PersonRecord>>
  updatePerson(publicCode: string, person: PersonInput, confirmDuplicate?: boolean): Promise<ApiResult<PersonRecord>>
  deletePerson(publicCode: string): Promise<ApiResult<null>>
  listAssessments(personCode: string): Promise<ApiResult<AssessmentSummary[]>>
  getAssessment(id: string): Promise<ApiResult<AssessmentDetail | null>>
  saveAssessment(input: AssessmentInput): Promise<ApiResult<AssessmentDetail>>
  deleteAssessment(id: string): Promise<ApiResult<null>>
  listConsents(personCode: string): Promise<ApiResult<ConsentRecord[]>>
  recordConsent(input: ConsentInput): Promise<ApiResult<ConsentRecord>>
  listPersonDocuments(personCode: string): Promise<ApiResult<DocumentRecord[]>>
  generateRecommendationsPdf(input: GenerateDocumentInput): Promise<ApiResult<DocumentRecord>>
  generateEmailDraft(input: GenerateDocumentInput): Promise<ApiResult<DocumentRecord>>
  /** Apre la finestra di scelta file nel processo principale; `null` se l'operatore annulla. */
  storePrivacyPdf(personCode: string): Promise<ApiResult<DocumentRecord | null>>
  openDocument(id: string): Promise<ApiResult<null>>
  /** `false` se l'operatore annulla la finestra di salvataggio. */
  saveDocumentAs(id: string): Promise<ApiResult<boolean>>
  /** Esporta lo snapshot cifrato; `saved: false` se l'operatore annulla la finestra di salvataggio. */
  exportArchive(input: ExportInput): Promise<ApiResult<{ saved: boolean; filename: string; counts: ExportCounts }>>
  previewImport(input: { password: string }): Promise<ApiResult<ImportPreview | null>>
  applyImport(input: { token: string; restoreDatasetId?: string }): Promise<ApiResult<ImportBatchSummary>>
  discardImport(token: string): Promise<ApiResult<null>>
  listImports(): Promise<ApiResult<ImportBatchSummary[]>>
  undoLastImport(): Promise<ApiResult<ImportBatchSummary>>
  getLockState(): Promise<ApiResult<LockState>>
  /** Segnala attività dell'operatore (azzera il timer di inattività). */
  touch(): Promise<ApiResult<null>>
  unlock(pin: string): Promise<ApiResult<null>>
  lockNow(): Promise<ApiResult<null>>
  setPin(input: { pin: string; currentPin?: string }): Promise<ApiResult<null>>
  removePin(currentPin: string): Promise<ApiResult<null>>
}

export interface LockState { pinSet: boolean; locked: boolean; idleMinutes: number }

export interface ExportCounts { persons: number; assessments: number; consents: number; documents: number }

export const CHANNELS = {
  getDataset: 'dataset:get',
  initDataset: 'dataset:init',
  listPersons: 'person:list',
  getPerson: 'person:get',
  createPerson: 'person:create',
  updatePerson: 'person:update',
  deletePerson: 'person:delete',
  listAssessments: 'assessment:list',
  getAssessment: 'assessment:get',
  saveAssessment: 'assessment:save',
  deleteAssessment: 'assessment:delete',
  listConsents: 'consent:list',
  recordConsent: 'consent:record',
  listPersonDocuments: 'document:list',
  generateRecommendationsPdf: 'document:generate-pdf',
  generateEmailDraft: 'document:generate-eml',
  storePrivacyPdf: 'document:store-privacy',
  openDocument: 'document:open',
  saveDocumentAs: 'document:save-as',
  exportArchive: 'exchange:export',
  previewImport: 'exchange:import-preview',
  applyImport: 'exchange:import-apply',
  discardImport: 'exchange:import-discard',
  listImports: 'exchange:import-list',
  undoLastImport: 'exchange:import-undo',
  getLockState: 'lock:state',
  touch: 'lock:touch',
  unlock: 'lock:unlock',
  lockNow: 'lock:now',
  setPin: 'lock:set-pin',
  removePin: 'lock:remove-pin'
} as const satisfies Record<keyof Api, string>

