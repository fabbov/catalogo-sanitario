// Costanti e tipi di dominio condivisi tra processo principale e UI.
// Riferimento: REQUISITI_FUNZIONALI_E_TECNICI.md §3 e §5.

export const AREAS = [
  'Primavalle', 'Testaccio', 'Garbatella', 'Laurentino', 'Tor Bella Monaca', 'Quarticciolo',
  'Ostia', 'Prima Porta', 'Serpentara', 'Trastevere', 'Trullo', 'Tuscolano', 'Vigne Nuove',
  'Ardeatino', 'Balduina', 'Casal Bertone', 'Casal Bruciato', 'Centro storico', 'Centocelle',
  'Colli Aniene', 'Corviale', 'EUR', 'Giardinetti', 'Magliana', 'Marconi', 'Monte Mario',
  'Monteverde', 'Montesacro', 'Monti Tiburtini', 'Ostiense', 'Pietralata', 'Pigneto',
  'Ponte Mammolo', 'Ponte Milvio', 'Portuense', 'Rebibbia', 'San Basilio', 'San Paolo',
  'Torre Angela', 'Torre Maura', 'Torrevecchia', 'Tor Marancia', 'Trionfale',
  'Altro / non indicato'
] as const

export const SEXES = ['F', 'M', 'OTHER', 'NOT_INDICATED'] as const
export const LEGAL_REP_TYPES = ['NOT_INDICATED', 'ADS', 'TUTORE', 'NO'] as const

export const WG_ITEMS = ['vision', 'hearing', 'mobility', 'cognition', 'selfcare', 'communication'] as const
export const WG_VALUES = ['not_assessed', 'none', 'some', 'lot', 'impossible'] as const

export const DD_ITEMS = ['dd1', 'dd2', 'dd3', 'dd4', 'dd5', 'dd6', 'dd7'] as const
export const DD_VALUES = ['unknown', 'yes', 'no'] as const

export const EXAM_CODES = ['cholesterol', 'glucose', 'cardiology', 'eye', 'dental'] as const
export const EXAM_STATUSES = ['done', 'not_done', 'unknown'] as const

export const SCREENING_CODES = ['breast', 'cervix', 'colorectal'] as const
export const SCREENING_STATUSES = ['done', 'not_done', 'unknown', 'not_applicable'] as const

export const VACCINE_CODES = ['flu', 'covid', 'pneumococcus'] as const
export const VACCINE_STATUSES = ['done', 'not_done', 'unknown', 'not_applicable'] as const

export const TASK_STATUSES = ['open', 'completed'] as const

export const CONSENT_TYPES = ['privacy_informativa'] as const
export const CONSENT_STATUSES = ['given', 'revoked', 'missing'] as const

export const DOCUMENT_TYPES = ['privacy_signed_pdf', 'recommendations_pdf', 'eml'] as const

/** Destinatario a cui si consegna il documento (RF-DOC-09). */
export const DELIVERY_RECIPIENTS = ['person', 'caregiver', 'legal_rep'] as const

export const CURRENT_RULE_SET_VERSION = '2026-11-19'

export type Sex = (typeof SEXES)[number]
export type WgItem = (typeof WG_ITEMS)[number]
export type DdItem = (typeof DD_ITEMS)[number]
export type ExamCode = (typeof EXAM_CODES)[number]
export type ScreeningCode = (typeof SCREENING_CODES)[number]
export type VaccineCode = (typeof VACCINE_CODES)[number]
