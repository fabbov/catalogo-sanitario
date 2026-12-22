export const WG_LABELS: Record<string, { label: string; hint?: string }> = {
  vision: { label: 'Vista', hint: 'Anche con occhiali' },
  hearing: { label: 'Udito', hint: 'Anche con apparecchio' },
  mobility: { label: 'Cammino o scale' },
  cognition: { label: 'Ricordare o concentrarsi' },
  selfcare: { label: 'Cura di sé', hint: 'Lavarsi o vestirsi' },
  communication: { label: 'Comunicare o essere compresi' }
}
export const WG_VALUE_LABELS: Record<string, string> = {
  not_assessed: 'Non rilevato', none: 'Nessuna difficoltà', some: 'Qualche difficoltà',
  lot: 'Molta difficoltà', impossible: 'Impossibile'
}

export const DD_QUESTIONS: Record<string, string> = {
  dd1: '1. Ha difficoltà a deglutire cibi o bevande?',
  dd2: '2. Ha avuto episodi di soffocamento negli ultimi 12 mesi?',
  dd3: '3. Tossisce regolarmente durante o dopo aver mangiato o bevuto?',
  dd4: '4. Ha infezioni respiratorie ricorrenti (più di 2 negli ultimi 6 mesi)?',
  dd5: '5. Le difficoltà nel mangiare o bere compromettono la sua qualità di vita?',
  dd6: '6. Ha perso peso involontariamente oppure è sottopeso?',
  dd7: '7. Ha difficoltà ad assumere una quantità sufficiente di liquidi?'
}
export const DD_VALUE_LABELS: Record<string, string> = { unknown: 'Non noto', yes: 'Sì', no: 'No' }

export const EXAM_LABELS: Record<string, string> = {
  cholesterol: 'Colesterolo', glucose: 'Glicemia', cardiology: 'Visita cardiologica',
  eye: 'Visita oculistica', dental: 'Visita dentistica'
}
export const STATUS_LABELS: Record<string, string> = {
  done: 'Eseguito', not_done: 'Non eseguito', unknown: 'Non noto', not_applicable: 'Non applicabile'
}
export const SCREENING_LABELS: Record<string, string> = {
  breast: 'Mammografia', cervix: 'Cervice uterina', colorectal: 'Colon-retto'
}
export const VACCINE_LABELS: Record<string, string> = {
  flu: 'Antinfluenzale', covid: 'COVID-19', pneumococcus: 'Pneumococco'
}
export const SEX_LABELS: Record<string, string> = {
  F: 'Femminile', M: 'Maschile', OTHER: 'Altro / non specificato', NOT_INDICATED: 'Non indicato'
}

export const BP_LABELS = { high: 'Elevata', elevated: 'Da monitorare', normal: 'Nella norma' } as const
export const WAIST_LABELS = { very_high: 'Molto sopra la soglia', above: 'Sopra la soglia', normal: 'Nella norma' } as const

/** Intervalli plausibili (RF-MI-07): fuori range = avviso, non blocco. */
export const PLAUSIBLE = {
  sbp: [60, 260], dbp: [30, 160], weightKg: [20, 300], heightCm: [80, 230], waistCm: [30, 200]
} as const
