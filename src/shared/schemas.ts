import { z } from 'zod'
import {
  AREAS, CONSENT_STATUSES, CONSENT_TYPES, DELIVERY_RECIPIENTS, DD_ITEMS, DD_VALUES, DOCUMENT_TYPES, EXAM_CODES,
  EXAM_STATUSES, LEGAL_REP_TYPES, SCREENING_CODES, SCREENING_STATUSES, SEXES, TASK_STATUSES,
  VACCINE_CODES, VACCINE_STATUSES, WG_ITEMS, WG_VALUES
} from './domain'

export const isRealIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

export const isoDate = z.string().refine(isRealIsoDate, 'Data non valida (AAAA-MM-GG)')
const optionalText = (max = 500) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null))
const optionalDate = isoDate.nullish().transform((v) => v ?? null)

export const datasetInitSchema = z.object({
  operatorName: z.string().trim().min(1).max(120),
  zone: z.string().trim().min(1).max(120)
})

export const personInputSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Nome obbligatorio').max(120),
    lastName: z.string().trim().min(1, 'Cognome obbligatorio').max(120),
    birthDate: optionalDate,
    declaredAge: z.number().int('Età non valida').min(0).max(120).nullish().transform((v) => v ?? null),
    area: z.enum(AREAS).nullish().transform((v) => v ?? null),
    sexForPathways: z.enum(SEXES).default('NOT_INDICATED'),
    referencePerson: optionalText(200),
    relationship: optionalText(120),
    referenceEmail: z
      .string()
      .trim()
      .max(254)
      .nullish()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'E-mail non valida'),
    mmg: optionalText(200),
    legalRepType: z.enum(LEGAL_REP_TYPES).default('NOT_INDICATED'),
    legalRepName: optionalText(200),
    codiceFiscale: z
      .string()
      .trim()
      .toUpperCase()
      .nullish()
      .transform((v) => (v ? v : null))
  })
  .refine((p) => (p.birthDate === null) !== (p.declaredAge === null), {
    message: 'Indicare la data di nascita oppure l’età dichiarata, non entrambe',
    path: ['birthDate']
  })

export const personCreateSchema = z.object({
  person: personInputSchema,
  confirmDuplicate: z.boolean().default(false)
})

export const personUpdateSchema = z.object({
  publicCode: z.uuid(),
  person: personInputSchema,
  confirmDuplicate: z.boolean().default(false)
})

const intInRange = (min: number, max: number) =>
  z.number().int().min(min).max(max).nullish().transform((v) => v ?? null)
const numInRange = (min: number, max: number) =>
  z.number().min(min).max(max).nullish().transform((v) => v ?? null)

const dated = <S extends z.ZodTypeAny>(status: S) =>
  z.object({ status, date: optionalDate })

export const taskInputSchema = z.object({
  id: z.uuid().optional(),
  taskCode: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(300),
  problemText: optionalText(1000),
  recommendationDefault: optionalText(2000),
  recommendationOverride: optionalText(2000),
  owner: optionalText(120),
  status: z.enum(TASK_STATUSES).default('open'),
  completedAt: z.iso.datetime().nullish().transform((v) => v ?? null),
  completedBy: optionalText(120),
  ruleId: optionalText(80)
})

export const assessmentInputSchema = z.object({
  id: z.uuid().optional(),
  personCode: z.uuid(),
  assessmentDate: isoDate,
  ruleSetVersion: z.string().trim().min(1).max(40),
  notes: optionalText(10000),
  wg: z.partialRecord(z.enum(WG_ITEMS), z.enum(WG_VALUES)).default({}),
  dysphagia: z
    .object({
      answers: z.partialRecord(z.enum(DD_ITEMS), z.enum(DD_VALUES)).default({}),
      previousAssessmentDone: z.enum(DD_VALUES).default('unknown'),
      previousAssessmentDate: optionalDate
    })
    .default({ answers: {}, previousAssessmentDone: 'unknown', previousAssessmentDate: null }),
  measurement: z
    .object({
      // Intervalli plausibili (RF-MI-07) sono un avviso in UI, non un rifiuto: qui solo valori positivi.
      sbp: intInRange(1, 1000),
      dbp: intInRange(1, 1000),
      weightKg: numInRange(0.1, 1000),
      heightCm: numInRange(1, 400),
      waistCm: numInRange(1, 500)
    })
    .default({ sbp: null, dbp: null, weightKg: null, heightCm: null, waistCm: null }),
  exams: z.partialRecord(z.enum(EXAM_CODES), dated(z.enum(EXAM_STATUSES))).default({}),
  screenings: z
    .partialRecord(
      z.enum(SCREENING_CODES),
      z.object({
        status: z.enum(SCREENING_STATUSES),
        date: optionalDate,
        eligible: z.boolean().nullish().transform((v) => v ?? null),
        eligibilityReason: optionalText(300)
      })
    )
    .default({}),
  vaccinations: z.partialRecord(z.enum(VACCINE_CODES), dated(z.enum(VACCINE_STATUSES))).default({}),
  // Se omesso, i task sono calcolati dal motore di regole e riconciliati con quelli esistenti (RF-RC-11).
  tasks: z.array(taskInputSchema).max(100).optional()
})

export const consentInputSchema = z.object({
  personCode: z.uuid(),
  consentType: z.enum(CONSENT_TYPES).default('privacy_informativa'),
  consentVersion: z.string().trim().min(1).max(40),
  status: z.enum(CONSENT_STATUSES),
  signedAt: z.iso.datetime().nullish().transform((v) => v ?? null),
  collectedBy: z.string().trim().min(1).max(120),
  notes: optionalText(1000)
})

export const documentInputSchema = z.object({
  personCode: z.uuid(),
  assessmentId: z.uuid().nullish().transform((v) => v ?? null),
  consentRecordId: z.uuid().nullish().transform((v) => v ?? null),
  type: z.enum(DOCUMENT_TYPES),
  filename: z.string().trim().min(1).max(255),
  storagePath: z
    .string()
    .min(1)
    .max(500)
    .refine((p) => !p.startsWith('/') && !/^[a-zA-Z]:/.test(p) && !p.split(/[\\/]/).includes('..'), 'Percorso non relativo'),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  sizeBytes: z.number().int().nonnegative(),
  generatedBy: z.string().trim().min(1).max(120)
})

export const publicCodeSchema = z.uuid()

export const generateDocumentSchema = z.object({
  assessmentId: z.uuid(),
  recipient: z.enum(DELIVERY_RECIPIENTS)
})

export const exportInputSchema = z.object({
  password: z.string().min(12, 'La password deve avere almeno 12 caratteri').max(256),
  passwordConfirm: z.string()
}).refine((v) => v.password === v.passwordConfirm, { path: ['passwordConfirm'], message: 'Le due password non coincidono' })

export const importPreviewInputSchema = z.object({ password: z.string().min(1, 'Inserisci la password').max(256) })
export const importApplyInputSchema = z.object({ token: z.uuid(), restoreDatasetId: z.uuid().optional() })

export const pinSchema = z.string().max(64)
export const setPinSchema = z.object({ pin: z.string().max(64), currentPin: z.string().max(64).optional() })

export type ExportInput = z.input<typeof exportInputSchema>
export type GenerateDocumentInput = z.input<typeof generateDocumentSchema>
export type DatasetInit = z.input<typeof datasetInitSchema>
export type PersonInput = z.input<typeof personInputSchema>
export type AssessmentInput = z.input<typeof assessmentInputSchema>
export type ConsentInput = z.input<typeof consentInputSchema>
export type DocumentInput = z.input<typeof documentInputSchema>
