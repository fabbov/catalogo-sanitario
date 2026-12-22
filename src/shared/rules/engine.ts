import { monthsElapsed, yearsElapsed } from '../dates'
import { ageOn, computeBmi } from '../normalize'
import { TASK_CATEGORIES, type RuleSet, type TaskCategory } from './ruleset'

export interface EngineInput {
  assessmentDate: string
  person: { birthDate: string | null; declaredAge: number | null; sexForPathways: string }
  dysphagiaAnswers: Partial<Record<string, string>>
  measurement: {
    sbp: number | null; dbp: number | null; weightKg: number | null
    heightCm: number | null; waistCm: number | null
  }
  exams: Partial<Record<string, { status: string; date: string | null }>>
  screenings: Partial<Record<string, { status: string; date: string | null }>>
  vaccinations: Partial<Record<string, { status: string; date: string | null }>>
}

export interface ComputedTask {
  taskCode: string
  category: TaskCategory
  title: string
  problemText: string
  recommendationDefault: string
  owner: string
  ruleId: string
}

export type BpLevel = 'high' | 'elevated' | 'normal'
export type WaistLevel = 'very_high' | 'above' | 'normal'

export interface EvaluationResult {
  /** Età alla data della valutazione (calcolata o dichiarata); null se sconosciuta. */
  age: number | null
  ageIsDeclared: boolean
  adult: boolean
  bmi: number | null
  flags: { bp: BpLevel | null; bmiElevated: boolean; bmiInvestigate: boolean; waist: WaistLevel | null }
  /** Screening pertinenti a età e sesso (gli altri non vanno mostrati né generano task). */
  screeningEligibility: Record<'breast' | 'cervix' | 'colorectal', boolean>
  dysphagia: { outcome: 'recommend' | 'incomplete' | 'clear'; label: string }
  tasks: ComputedTask[]
}

const DD_ITEMS = ['dd1', 'dd2', 'dd3', 'dd4', 'dd5', 'dd6', 'dd7']

function isMissingOrUnverified(e: { status: string; date: string | null } | undefined): boolean {
  return !e || e.status === 'not_done' || e.status === 'unknown'
}

/** Ordine di visualizzazione: per categoria (RF-RC-03), poi per ordine di dichiarazione delle regole. */
function sortTasks(tasks: ComputedTask[]): ComputedTask[] {
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => TASK_CATEGORIES.indexOf(a.t.category) - TASK_CATEGORIES.indexOf(b.t.category) || a.i - b.i)
    .map((x) => x.t)
}

export function evaluate(input: EngineInput, rs: RuleSet): EvaluationResult {
  const { assessmentDate: today, person, measurement: m } = input

  const age = person.birthDate ? ageOn(person.birthDate, today) : person.declaredAge
  const adult = age !== null && age >= rs.adultAge
  const sex = person.sexForPathways

  const bmi = computeBmi(m.weightKg, m.heightCm)
  const highBp = (m.sbp !== null && m.sbp >= rs.bp.highSystolic) || (m.dbp !== null && m.dbp >= rs.bp.highDiastolic)
  const elevatedBp =
    (m.sbp !== null && m.sbp >= rs.bp.elevatedSystolic) || (m.dbp !== null && m.dbp >= rs.bp.elevatedDiastolic)
  const hasBp = m.sbp !== null || m.dbp !== null
  const bmiElevated = adult && bmi !== null && bmi >= rs.bmi.elevated
  const bmiInvestigate = adult && bmi !== null && bmi >= rs.bmi.investigate

  const waistLimits = sex === 'M' ? rs.waist.M : sex === 'F' ? rs.waist.F : null
  const waistAbove = adult && waistLimits !== null && m.waistCm !== null && m.waistCm >= waistLimits.above
  const waistVeryHigh = adult && waistLimits !== null && m.waistCm !== null && m.waistCm >= waistLimits.veryHigh

  const tasks: ComputedTask[] = []
  const add = (t: Omit<ComputedTask, 'owner'> & { owner?: string }) =>
    tasks.push({ owner: 'Caregiver', ...t })

  // Screening oncologici (RC-01…03)
  const eligibility = { breast: false, cervix: false, colorectal: false }
  for (const code of ['breast', 'cervix', 'colorectal'] as const) {
    const p = rs.screenings[code]
    const eligible =
      age !== null && age >= p.minAge && age <= p.maxAge && (p.sex === 'all' || sex === 'F')
    eligibility[code] = eligible
    const s = input.screenings[code]
    if (!eligible || s?.status === 'not_applicable') continue

    const years = p.youngerThan && age !== null && age < p.youngerThan.age ? p.youngerThan.intervalYears : p.intervalYears
    let problem: string | null = null
    if (!s || s.status === 'unknown') problem = 'Non risulta documentato se o quando lo screening è stato effettuato.'
    else if (s.status === 'not_done') problem = 'Lo screening non risulta effettuato.'
    else if (!s.date) problem = 'Non risulta documentato se o quando lo screening è stato effettuato.'
    else if (yearsElapsed(s.date, today, years)) problem = 'È necessario verificare se è il momento di ripetere lo screening.'
    if (problem) {
      add({
        taskCode: `screen-${code}`, category: 'Screening oncologici', title: p.title, problemText: problem,
        recommendationDefault: rs.texts.screeningRecommendation, ruleId: { breast: 'RC-01', cervix: 'RC-02', colorectal: 'RC-03' }[code]
      })
    }
  }

  // Vaccinazioni (RC-10…12)
  const seasonYear = Number(today.slice(5, 7)) >= rs.fluSeasonStartMonth ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1
  const seasonStart = `${seasonYear}-${String(rs.fluSeasonStartMonth).padStart(2, '0')}-01`
  const vax = (code: string) => input.vaccinations[code]
  const vaxProblem = (label: string) => `Vaccinazione non effettuata, non documentata o da verificare: ${label}.`

  const flu = vax('flu')
  if (flu?.status !== 'not_applicable' && (flu?.status !== 'done' || !flu.date || flu.date < seasonStart)) {
    add({
      taskCode: 'vax-flu', category: 'Vaccinazioni', title: 'Vaccinazione antinfluenzale', owner: 'Caregiver + MMG',
      problemText: vaxProblem('antinfluenzale'), recommendationDefault: rs.texts.flu, ruleId: 'RC-10'
    })
  }
  const covid = vax('covid')
  if (covid?.status !== 'not_applicable' && (covid?.status !== 'done' || !covid.date || monthsElapsed(covid.date, today, rs.covidIntervalMonths))) {
    add({
      taskCode: 'vax-covid', category: 'Vaccinazioni', title: 'Vaccinazione COVID-19', owner: 'Caregiver + MMG',
      problemText: vaxProblem('COVID-19'), recommendationDefault: rs.texts.covid, ruleId: 'RC-11'
    })
  }
  const pneumo = vax('pneumococcus')
  if (pneumo?.status !== 'not_applicable' && pneumo?.status !== 'done') {
    add({
      taskCode: 'vax-pneumococcus', category: 'Vaccinazioni', title: 'Vaccinazione Pneumococco', owner: 'Caregiver + MMG',
      problemText: vaxProblem('Pneumococco'), recommendationDefault: rs.texts.pneumococcus, ruleId: 'RC-12'
    })
  }

  // Visite ed esami (RC-04, RC-05, RC-06, RC-08)
  const eye = input.exams.eye
  if (isMissingOrUnverified(eye) || !eye?.date || yearsElapsed(eye.date, today, rs.eyeIntervalYears)) {
    add({
      taskCode: 'eyes', category: 'Visite ed esami', title: 'Visita oculistica',
      problemText: 'Non risulta una visita oculistica documentata negli ultimi 5 anni.',
      recommendationDefault: rs.texts.eyes, ruleId: 'RC-04'
    })
  }
  const dental = input.exams.dental
  if (isMissingOrUnverified(dental) || !dental?.date || yearsElapsed(dental.date, today, rs.dentalIntervalYears)) {
    add({
      taskCode: 'dentist', category: 'Visite ed esami', title: 'Visita dentistica',
      problemText: 'Non risulta una visita dentistica documentata nell’ultimo anno.',
      recommendationDefault: rs.texts.dental, ruleId: 'RC-05'
    })
  }
  if (highBp) {
    add({
      taskCode: 'bp', category: 'Visite ed esami', title: 'Controllo della pressione', owner: 'Caregiver + MMG',
      problemText: `Pressione registrata elevata (${m.sbp ?? '—'}/${m.dbp ?? '—'} mmHg).`,
      recommendationDefault: rs.texts.bp, ruleId: 'RC-06'
    })
  }
  const labDue = (e: { status: string; date: string | null } | undefined) => e?.status !== 'done' || !e.date
  if (labDue(input.exams.cholesterol) || labDue(input.exams.glucose)) {
    add({
      taskCode: 'labs', category: 'Visite ed esami', title: 'Controlli di glicemia e lipidi', owner: 'Caregiver + MMG',
      problemText: 'Non risulta documentato se e quando sono stati eseguiti i controlli di glicemia e lipidi.',
      recommendationDefault: rs.texts.labs, ruleId: 'RC-08'
    })
  }

  // Disfagia (RC-09): qualunque "Sì" genera il task; senza Sì ma con risposte mancanti l'esito è "da completare"
  const answers = DD_ITEMS.map((k) => input.dysphagiaAnswers[k] ?? 'unknown')
  const dysOutcome = answers.includes('yes') ? 'recommend' : answers.includes('unknown') ? 'incomplete' : 'clear'
  if (dysOutcome === 'recommend') {
    add({
      taskCode: 'swallow', category: 'Disfagia', title: 'Valutazione della deglutizione', owner: 'Caregiver + MMG',
      problemText: 'Una o più risposte positive al Dysphagia Diamond.',
      recommendationDefault: rs.texts.swallow, ruleId: 'RC-09'
    })
  }

  // Misure e alimentazione (RC-07)
  if (highBp || bmiElevated || waistAbove) {
    const parts: string[] = []
    if (bmiElevated && bmi !== null) parts.push(`BMI ${bmi.toFixed(1).replace('.', ',')} sopra la soglia di riferimento`)
    if (waistAbove) parts.push('circonferenza addominale sopra la soglia di riferimento')
    if (highBp) parts.push('pressione elevata nella misurazione registrata')
    add({
      taskCode: 'nutrition', category: 'Misure e alimentazione', title: 'Valutazione nutrizionale',
      problemText: `${parts.join('; ')}.`, recommendationDefault: rs.texts.nutrition, ruleId: 'RC-07'
    })
  }

  return {
    age,
    ageIsDeclared: !person.birthDate && person.declaredAge !== null,
    adult,
    bmi,
    flags: {
      bp: hasBp ? (highBp ? 'high' : elevatedBp ? 'elevated' : 'normal') : null,
      bmiElevated,
      bmiInvestigate,
      waist: waistLimits === null || m.waistCm === null || !adult ? null : waistVeryHigh ? 'very_high' : waistAbove ? 'above' : 'normal'
    },
    screeningEligibility: eligibility,
    dysphagia: { outcome: dysOutcome, label: rs.texts.dysphagiaOutcome[dysOutcome] },
    tasks: sortTasks(tasks)
  }
}
