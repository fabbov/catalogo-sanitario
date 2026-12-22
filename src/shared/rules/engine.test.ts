import { describe, expect, it } from 'vitest'
import { evaluate, type EngineInput } from './engine'
import { reconcileTasks } from './reconcile'
import { RULE_SET_2026_11_19, UnknownRuleSetError, getRuleSet } from './ruleset'

const rs = RULE_SET_2026_11_19
const done = (date: string | null) => ({ status: 'done', date })

function input(over: Partial<EngineInput> = {}): EngineInput {
  return {
    assessmentDate: '2026-11-20',
    person: { birthDate: null, declaredAge: 40, sexForPathways: 'M' },
    dysphagiaAnswers: {},
    measurement: { sbp: null, dbp: null, weightKg: null, heightCm: null, waistCm: null },
    exams: { eye: done('2026-01-01'), dental: done('2026-06-01'), cholesterol: done('2026-01-01'), glucose: done('2026-01-01') },
    screenings: {},
    vaccinations: {
      flu: done('2026-10-15'), covid: done('2026-05-01'), pneumococcus: { status: 'done', date: null }
    },
    ...over
  }
}
const codes = (i: EngineInput) => evaluate(i, rs).tasks.map((t) => t.taskCode)

describe('engine', () => {
  it('nessun task quando tutto è in regola', () => {
    expect(codes(input())).toEqual([])
  })

  it('screening biennale: confine sul giorno esatto (calendario, non 365,25)', () => {
    const base = { person: { birthDate: null, declaredAge: 60, sexForPathways: 'F' } }
    const s = { colorectal: done('2024-11-20'), breast: { status: 'not_applicable', date: null }, cervix: { status: 'not_applicable', date: null } }
    expect(codes(input({ ...base, assessmentDate: '2026-11-19', screenings: s }))).toEqual([])
    expect(codes(input({ ...base, assessmentDate: '2026-11-20', screenings: s }))).toEqual(['screen-colorectal'])
  })

  it('screening non pertinente per età/sesso non genera task', () => {
    const i = input({ person: { birthDate: null, declaredAge: 40, sexForPathways: 'M' }, screenings: {} })
    expect(codes(i)).toEqual([])
    const other = input({ person: { birthDate: null, declaredAge: 60, sexForPathways: 'OTHER' } })
    expect(codes(other)).toEqual(['screen-colorectal'])
  })

  it('cervice: 3 anni sotto i 30, 5 sopra', () => {
    const s = { cervix: done('2023-11-20') }
    expect(codes(input({ person: { birthDate: null, declaredAge: 28, sexForPathways: 'F' }, screenings: s }))).toContain('screen-cervix')
    expect(codes(input({ person: { birthDate: null, declaredAge: 35, sexForPathways: 'F' }, screenings: s }))).not.toContain('screen-cervix')
  })

  it('vaccino antinfluenzale: stagione dal 1 settembre', () => {
    const v = (d: string) => ({ ...input().vaccinations, flu: done(d) })
    expect(codes(input({ vaccinations: v('2026-08-31') }))).toContain('vax-flu')
    expect(codes(input({ vaccinations: v('2026-09-01') }))).not.toContain('vax-flu')
    expect(codes(input({ assessmentDate: '2026-03-01', vaccinations: v('2025-09-01') }))).not.toContain('vax-flu')
  })

  it('covid: 12 mesi', () => {
    const v = (d: string) => ({ ...input().vaccinations, covid: done(d) })
    expect(codes(input({ vaccinations: v('2025-11-21') }))).not.toContain('vax-covid')
    expect(codes(input({ vaccinations: v('2025-11-20') }))).toContain('vax-covid')
  })

  it('29 febbraio: +1 anno = 28 febbraio', () => {
    const i = input({ assessmentDate: '2026-02-28', exams: { ...input().exams, dental: done('2025-02-28') } })
    expect(codes(i)).toContain('dentist')
  })

  it('disfagia: sì → task; mancanti → da completare; tutti no → nessuna', () => {
    const all = (v: string) => Object.fromEntries(['dd1', 'dd2', 'dd3', 'dd4', 'dd5', 'dd6', 'dd7'].map((k) => [k, v]))
    expect(codes(input({ dysphagiaAnswers: { ...all('no'), dd3: 'yes' } }))).toContain('swallow')
    expect(evaluate(input({ dysphagiaAnswers: { dd1: 'no' } }), rs).dysphagia.outcome).toBe('incomplete')
    expect(evaluate(input({ dysphagiaAnswers: all('no') }), rs).dysphagia.outcome).toBe('clear')
  })

  it('pressione alta → task bp e nutrition; minorenni senza BMI/vita', () => {
    const m = { sbp: 150, dbp: 80, weightKg: 90, heightCm: 160, waistCm: 100 }
    const adult = evaluate(input({ person: { birthDate: null, declaredAge: 80, sexForPathways: 'F' }, measurement: m }), rs)
    expect(adult.tasks.map((t) => t.taskCode)).toEqual(['bp', 'nutrition'])
    expect(adult.tasks[1]!.problemText).toContain('BMI 35,2')
    const kid = evaluate(input({ person: { birthDate: null, declaredAge: 12, sexForPathways: 'F' }, measurement: { ...m, sbp: 110 } }), rs)
    expect(kid.flags.bmiElevated).toBe(false)
    expect(kid.flags.waist).toBeNull()
    expect(kid.tasks.map((t) => t.taskCode)).toEqual([])
  })

  it('dati mancanti = sconosciuto e ordine per categoria', () => {
    const r = evaluate(input({ person: { birthDate: null, declaredAge: 60, sexForPathways: 'F' }, exams: {}, vaccinations: {}, screenings: {} }), rs)
    const cats = r.tasks.map((t) => t.category)
    expect(cats[0]).toBe('Screening oncologici')
    expect(r.tasks.map((t) => t.taskCode)).toEqual(expect.arrayContaining(['eyes', 'dentist', 'labs', 'vax-flu', 'vax-covid', 'vax-pneumococcus']))
  })

  it('rule set sconosciuto', () => {
    expect(() => getRuleSet('0000')).toThrow(UnknownRuleSetError)
  })
})

describe('reconcileTasks', () => {
  const c = (taskCode: string) => ({ taskCode, category: 'Vaccinazioni', title: taskCode, problemText: '', recommendationDefault: '', owner: 'Caregiver', ruleId: 'X' }) as never
  it('conserva override e completamento, segnala nuovi e non più dovuti', () => {
    const r = reconcileTasks(
      [
        { id: 'a', taskCode: 'x', status: 'completed', completedAt: 't', completedBy: 'op', recommendationOverride: null },
        { id: 'b', taskCode: 'y', status: 'open', completedAt: null, completedBy: null, recommendationOverride: 'mio' },
        { id: 'c', taskCode: 'z', status: 'open', completedAt: null, completedBy: null, recommendationOverride: null },
        { id: 'd', taskCode: 'w', status: 'completed', completedAt: 't', completedBy: 'op', recommendationOverride: null }
      ],
      [c('x'), c('y'), c('n')]
    )
    expect(r.tasks.find((t) => t.taskCode === 'x')).toMatchObject({ id: 'a', status: 'completed' })
    expect(r.tasks.find((t) => t.taskCode === 'y')?.recommendationOverride).toBe('mio')
    expect(r.tasks.find((t) => t.taskCode === 'n')?.isNew).toBe(true)
    expect(r.noLongerDue).toEqual(['z'])
    expect(r.retainedCompletedIds).toEqual(['d'])
  })
})
