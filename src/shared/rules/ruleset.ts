// Rule set approvato dal medico referente il 19/11/2026 (REQUISITI §3.13.1 e §4).
// Parametri e testi sono dati versionati: ogni modifica clinica richiede una nuova versione,
// mai una modifica di questa (le valutazioni salvate ne conservano la versione).

export const TASK_CATEGORIES = [
  'Screening oncologici',
  'Vaccinazioni',
  'Visite ed esami',
  'Disfagia',
  'Misure e alimentazione'
] as const
export type TaskCategory = (typeof TASK_CATEGORIES)[number]

export interface ScreeningParams {
  title: string
  minAge: number
  maxAge: number
  /** 'all' = tutti; 'F' = solo donne (Altro / non indicato non genera screening di genere automatici). */
  sex: 'all' | 'F'
  intervalYears: number
  /** Intervallo alternativo sotto una certa età (cervice: 3 anni se <30). */
  youngerThan?: { age: number; intervalYears: number }
}

export interface RuleSet {
  version: string
  approvedAt: string
  adultAge: number
  screenings: Record<'breast' | 'cervix' | 'colorectal', ScreeningParams>
  eyeIntervalYears: number
  dentalIntervalYears: number
  bp: { highSystolic: number; highDiastolic: number; elevatedSystolic: number; elevatedDiastolic: number }
  bmi: { elevated: number; investigate: number }
  waist: { M: { above: number; veryHigh: number }; F: { above: number; veryHigh: number } }
  covidIntervalMonths: number
  /** Mese (1-12) in cui inizia la stagione influenzale; il giorno è sempre il 1. */
  fluSeasonStartMonth: number
  texts: {
    screeningRecommendation: string
    eyes: string
    dental: string
    bp: string
    nutrition: string
    labs: string
    swallow: string
    flu: string
    covid: string
    pneumococcus: string
    dysphagiaOutcome: { recommend: string; incomplete: string; clear: string }
  }
}

export const RULE_SET_2026_11_19: RuleSet = {
  version: '2026-11-19',
  approvedAt: '2026-11-19',
  adultAge: 18,
  screenings: {
    breast: { title: 'Screening mammella', minAge: 50, maxAge: 74, sex: 'F', intervalYears: 2 },
    cervix: {
      title: 'Screening cervice uterina', minAge: 25, maxAge: 64, sex: 'F', intervalYears: 5,
      youngerThan: { age: 30, intervalYears: 3 }
    },
    colorectal: { title: 'Screening colon-retto', minAge: 50, maxAge: 74, sex: 'all', intervalYears: 2 }
  },
  eyeIntervalYears: 5,
  dentalIntervalYears: 1,
  bp: { highSystolic: 140, highDiastolic: 90, elevatedSystolic: 120, elevatedDiastolic: 70 },
  bmi: { elevated: 25, investigate: 30 },
  waist: { M: { above: 94, veryHigh: 102 }, F: { above: 80, veryHigh: 88 } },
  covidIntervalMonths: 12,
  fluSeasonStartMonth: 9,
  texts: {
    screeningRecommendation:
      'Contattare la ASL nei prossimi 12 mesi per verificare modalità e sede e programmare lo screening.',
    eyes: 'Programmare ed effettuare una visita oculistica entro i prossimi 12 mesi. Rispettare eventuali indicazioni individuali più ravvicinate.',
    dental: 'Programmare ed effettuare una visita dentistica nei prossimi 12 mesi. Il dentista può indicare una frequenza diversa in base alle condizioni orali.',
    bp: 'Ripetere la misurazione in condizioni corrette e confrontarsi con il MMG in tempi brevi. Una singola misurazione non formula una diagnosi.',
    nutrition: 'Programmare una valutazione nutrizionale nei prossimi 12 mesi con un dietista o un medico specialista in scienza dell’alimentazione.',
    labs: 'Nei prossimi 12 mesi chiedere al MMG se eseguire glicemia e lipidi, in base a età e rischio. Non registrare i risultati.',
    swallow: 'Contattare il MMG per programmare una valutazione foniatrica o logopedica.',
    flu: 'Effettuare la vaccinazione antinfluenzale nella prossima campagna vaccinale.',
    covid: 'Valutare con il MMG o il servizio vaccinale la dose COVID-19 ed effettuarla nei prossimi 12 mesi secondo le raccomandazioni.',
    pneumococcus: 'Valutare con il MMG o il servizio vaccinale la vaccinazione antipneumococcica e completare la schedula indicata nei prossimi 12 mesi.',
    dysphagiaOutcome: {
      recommend: 'Si raccomanda una valutazione della deglutizione',
      incomplete: 'Informazioni da completare',
      clear: 'Nessun segnale riferito dal questionario'
    }
  }
}

export class UnknownRuleSetError extends Error {
  constructor(version: string) {
    super(`Rule set ${version} non incluso in questa versione dell’app: aggiornare l’app`)
    this.name = 'UnknownRuleSetError'
  }
}

/** Tutti i rule set storici necessari: servono per riprodurre valutazioni più vecchie. */
export const RULE_SETS: Record<string, RuleSet> = {
  [RULE_SET_2026_11_19.version]: RULE_SET_2026_11_19
}

export function getRuleSet(version: string): RuleSet {
  const rs = RULE_SETS[version]
  if (!rs) throw new UnknownRuleSetError(version)
  return rs
}
