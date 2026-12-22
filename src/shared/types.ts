// DTO condivisi tra processo principale e UI.

export interface PersonRecord {
  publicCode: string
  datasetId: string
  readOnly: boolean
  firstName: string
  lastName: string
  birthDate: string | null
  declaredAge: number | null
  area: string | null
  sexForPathways: string
  referencePerson: string | null
  relationship: string | null
  referenceEmail: string | null
  mmg: string | null
  legalRepType: string
  legalRepName: string | null
  codiceFiscale: string | null
  createdAt: string
  updatedAt: string
  lastAssessmentDate: string | null
}

export interface AssessmentSummary {
  id: string
  personCode: string
  assessmentDate: string
  ruleSetVersion: string
  notes: string | null
  readOnly: boolean
  updatedAt: string
}

export interface AssessmentDetail extends AssessmentSummary {
  wg: Record<string, string>
  dysphagia: { answers: Record<string, string>; previousAssessmentDone: string; previousAssessmentDate: string | null }
  measurement: {
    sbp: number | null; dbp: number | null; weightKg: number | null
    heightCm: number | null; waistCm: number | null; bmi: number | null
  }
  exams: Record<string, { status: string; date: string | null }>
  screenings: Record<string, { status: string; date: string | null; eligible: boolean | null; eligibilityReason: string | null }>
  vaccinations: Record<string, { status: string; date: string | null }>
  tasks: TaskRecord[]
}

export interface TaskRecord {
  id: string
  taskCode: string
  category: string
  title: string
  problemText: string | null
  recommendationDefault: string | null
  recommendationOverride: string | null
  owner: string | null
  status: string
  completedAt: string | null
  completedBy: string | null
  ruleId: string | null
  ruleVersion: string | null
}

export interface ConsentRecord {
  id: string
  personCode: string
  consentType: string
  consentVersion: string
  status: string
  signedAt: string | null
  collectedBy: string
  notes: string | null
  createdAt: string
}

export interface DocumentRecord {
  id: string
  personCode: string
  assessmentId: string | null
  consentRecordId: string | null
  type: string
  filename: string
  storagePath: string
  sha256: string
  sizeBytes: number
  generatedAt: string
  generatedBy: string
  source: string
}

export interface LocalDataset {
  datasetId: string
  operatorName: string
  zone: string
  restoreEpoch: number
  revision: number
}

export type ImportDatasetAction = 'local' | 'new' | 'newer' | 'same' | 'older' | 'restore'

export interface ImportDatasetPreview {
  datasetId: string
  operatorName: string
  zone: string
  action: ImportDatasetAction
  fileVersion: { restoreEpoch: number; revision: number }
  localVersion: { restoreEpoch: number; revision: number } | null
  persons: { new: number; updated: number; unchanged: number; deleted: number; absentFromFile: number }
}

export interface ImportDuplicateWarning {
  incoming: { publicCode: string; name: string; datasetId: string }
  existing: { publicCode: string; name: string; datasetId: string }
  reason: 'name_and_birth' | 'codice_fiscale'
}

export interface ImportPreview {
  token: string
  fileHash: string
  exportedAt: string
  exportedBy: string
  appVersion: string
  ruleSetVersion: string
  datasets: ImportDatasetPreview[]
  warnings: string[]
  duplicates: ImportDuplicateWarning[]
  hasChanges: boolean
  /** Vero se l'installazione non contiene alcuna persona: il ripristino da backup è consentito. */
  canRestore: boolean
}

export interface ImportBatchSummary {
  id: string
  importedAt: string
  fileHash: string
  outcome: 'applied' | 'no_changes' | 'undone' | 'restored'
  counts: { new: number; updated: number; deleted: number; documents: number }
}
