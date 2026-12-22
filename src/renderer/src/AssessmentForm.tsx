import { useEffect, useMemo, useState } from 'react'
import {
  DD_ITEMS, EXAM_CODES, SCREENING_CODES, VACCINE_CODES, WG_ITEMS, CURRENT_RULE_SET_VERSION
} from '@shared/domain'
import type { AssessmentInput } from '@shared/schemas'
import { evaluate, type EngineInput } from '@shared/rules/engine'
import { reconcileTasks } from '@shared/rules/reconcile'
import { getRuleSet } from '@shared/rules/ruleset'
import type { AssessmentDetail, PersonRecord } from '@shared/types'
import { describeError, todayIso } from './common'
import {
  BP_LABELS, DD_QUESTIONS, DD_VALUE_LABELS, EXAM_LABELS, PLAUSIBLE, SCREENING_LABELS, STATUS_LABELS,
  VACCINE_LABELS, WAIST_LABELS, WG_LABELS, WG_VALUE_LABELS
} from './labels'

type Dated = { status: string; date: string }
type Measure = keyof typeof PLAUSIBLE

interface FormState {
  assessmentDate: string
  notes: string
  wg: Record<string, string>
  dd: Record<string, string>
  ddPrevDone: string
  ddPrevDate: string
  m: Record<Measure, string>
  exams: Record<string, Dated>
  screenings: Record<string, Dated>
  vaccinations: Record<string, Dated>
}

const dated = (codes: readonly string[], src?: Record<string, { status: string; date: string | null }>) =>
  Object.fromEntries(codes.map((c) => [c, { status: src?.[c]?.status ?? 'unknown', date: src?.[c]?.date ?? '' }]))

function initialState(d: AssessmentDetail | null): FormState {
  const num = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
  return {
    assessmentDate: d?.assessmentDate ?? todayIso(),
    notes: d?.notes ?? '',
    wg: Object.fromEntries(WG_ITEMS.map((k) => [k, d?.wg[k] ?? 'not_assessed'])),
    dd: Object.fromEntries(DD_ITEMS.map((k) => [k, d?.dysphagia.answers[k] ?? 'unknown'])),
    ddPrevDone: d?.dysphagia.previousAssessmentDone ?? 'unknown',
    ddPrevDate: d?.dysphagia.previousAssessmentDate ?? '',
    m: {
      sbp: num(d?.measurement.sbp), dbp: num(d?.measurement.dbp), weightKg: num(d?.measurement.weightKg),
      heightCm: num(d?.measurement.heightCm), waistCm: num(d?.measurement.waistCm)
    },
    exams: dated(EXAM_CODES, d?.exams),
    screenings: dated(SCREENING_CODES, d?.screenings),
    vaccinations: dated(VACCINE_CODES, d?.vaccinations)
  }
}

const toNum = (s: string): number | null => (s.trim() === '' ? null : Number(s.replace(',', '.')))
const withDate = (x: Dated) => ({ status: x.status, date: x.status === 'done' && x.date ? x.date : null })
const mapDated = (r: Record<string, Dated>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, withDate(v)]))

interface TaskEdit { override?: string; completed?: boolean }

export function AssessmentForm({ person, assessmentId, operatorName, onClose }: {
  person: PersonRecord
  assessmentId: string | null
  operatorName: string
  onClose: (saved: boolean) => void
}) {
  const [detail, setDetail] = useState<AssessmentDetail | null | undefined>(assessmentId ? undefined : null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!assessmentId) return
    void window.api.getAssessment(assessmentId).then((r) => {
      if (r.ok) setDetail(r.data)
      else setLoadError(describeError(r.error))
    })
  }, [assessmentId])

  if (loadError) return <div className="alert alert-error">{loadError}</div>
  if (detail === undefined) return null
  return <Editor person={person} detail={detail} operatorName={operatorName} onClose={onClose} />
}

function Editor({ person, detail, operatorName, onClose }: {
  person: PersonRecord
  detail: AssessmentDetail | null
  operatorName: string
  onClose: (saved: boolean) => void
}) {
  const [s, setS] = useState<FormState>(() => initialState(detail))
  const [edits, setEdits] = useState<Record<string, TaskEdit>>({})
  const [error, setError] = useState<string | null>(null)
  const [existingId, setExistingId] = useState<string | null>(null)
  const readOnly = person.readOnly || (detail?.readOnly ?? false)
  const ruleSetVersion = detail?.ruleSetVersion ?? CURRENT_RULE_SET_VERSION

  const patch = <K extends keyof FormState>(k: K, v: FormState[K]) => setS((p) => ({ ...p, [k]: v }))
  const patchIn = (k: 'wg' | 'dd', code: string, v: string) => patch(k, { ...s[k], [code]: v })
  const patchDated = (k: 'exams' | 'screenings' | 'vaccinations', code: string, v: Partial<Dated>) =>
    patch(k, { ...s[k], [code]: { ...s[k][code]!, ...v } })

  const measurement = {
    sbp: toNum(s.m.sbp), dbp: toNum(s.m.dbp), weightKg: toNum(s.m.weightKg),
    heightCm: toNum(s.m.heightCm), waistCm: toNum(s.m.waistCm)
  }

  const ruleSetResult = useMemo(() => {
    try { return { rs: getRuleSet(ruleSetVersion), error: null } } catch (e) {
      return { rs: null, error: (e as Error).message }
    }
  }, [ruleSetVersion])

  const evaluation = useMemo(() => {
    if (!ruleSetResult.rs) return null
    const input: EngineInput = {
      assessmentDate: s.assessmentDate || todayIso(),
      person: { birthDate: person.birthDate, declaredAge: person.declaredAge, sexForPathways: person.sexForPathways },
      dysphagiaAnswers: s.dd,
      measurement,
      exams: mapDated(s.exams),
      screenings: mapDated(s.screenings),
      vaccinations: mapDated(s.vaccinations)
    }
    return evaluate(input, ruleSetResult.rs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, person, ruleSetResult])

  const existingTasks = detail?.tasks ?? []
  const reconciled = useMemo(
    () => (evaluation ? reconcileTasks(existingTasks, evaluation.tasks) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evaluation]
  )

  const tasks = (reconciled?.tasks ?? []).map((t) => {
    const e = edits[t.taskCode]
    return {
      ...t,
      recommendationOverride: e?.override !== undefined ? e.override : t.recommendationOverride,
      status: (e?.completed !== undefined ? (e.completed ? 'completed' : 'open') : t.status) as 'open' | 'completed'
    }
  })

  const warnings = (Object.keys(PLAUSIBLE) as Measure[]).filter((k) => {
    const v = measurement[k]
    return v !== null && (v < PLAUSIBLE[k][0] || v > PLAUSIBLE[k][1])
  })

  const save = async () => {
    if (!evaluation || !reconciled) return
    setError(null)
    setExistingId(null)
    const eligible = evaluation.screeningEligibility
    const screenings = Object.fromEntries(
      SCREENING_CODES.filter((c) => eligible[c]).map((c) => [c, { ...withDate(s.screenings[c]!), eligible: true }])
    )
    const retained = existingTasks.filter((t) => reconciled.retainedCompletedIds.includes(t.id))
    const nowIso = new Date().toISOString()
    const input: AssessmentInput = {
      id: detail?.id,
      personCode: person.publicCode,
      assessmentDate: s.assessmentDate,
      ruleSetVersion,
      notes: s.notes,
      wg: s.wg as AssessmentInput['wg'],
      dysphagia: {
        answers: s.dd as NonNullable<AssessmentInput['dysphagia']>['answers'],
        previousAssessmentDone: s.ddPrevDone as 'unknown' | 'yes' | 'no',
        previousAssessmentDate: s.ddPrevDone === 'yes' && s.ddPrevDate ? s.ddPrevDate : null
      },
      measurement,
      exams: mapDated(s.exams) as AssessmentInput['exams'],
      screenings: screenings as AssessmentInput['screenings'],
      vaccinations: mapDated(s.vaccinations) as AssessmentInput['vaccinations'],
      tasks: [
        ...tasks.map((t) => {
          const prev = existingTasks.find((x) => x.id === t.id)
          const completed = t.status === 'completed'
          return {
            id: t.id ?? undefined, taskCode: t.taskCode, category: t.category, title: t.title,
            problemText: t.problemText, recommendationDefault: t.recommendationDefault,
            recommendationOverride: t.recommendationOverride, owner: t.owner, status: t.status,
            completedAt: completed ? prev?.completedAt ?? nowIso : null,
            completedBy: completed ? prev?.completedBy ?? operatorName : null,
            ruleId: t.ruleId
          }
        }),
        ...retained.map((t) => ({
          id: t.id, taskCode: t.taskCode, category: t.category, title: t.title, problemText: t.problemText,
          recommendationDefault: t.recommendationDefault, recommendationOverride: t.recommendationOverride,
          owner: t.owner, status: t.status as 'open' | 'completed', completedAt: t.completedAt,
          completedBy: t.completedBy, ruleId: t.ruleId
        }))
      ]
    }
    const r = await window.api.saveAssessment(input)
    if (r.ok) return onClose(true)
    if (r.error.name === 'DuplicateAssessmentDateError') {
      setExistingId((r.error.details as { existingId: string }).existingId)
    }
    setError(describeError(r.error))
  }

  const f = evaluation?.flags
  const age = evaluation?.age
  const groups = tasksByCategory(tasks)

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">{detail ? 'Valutazione' : 'Nuova valutazione'}</div>
          <h1>{person.lastName} {person.firstName}</h1>
          <p>
            {age === null || age === undefined ? 'Età non nota' : `${age} anni${evaluation?.ageIsDeclared ? ' (dichiarata)' : ''}`}
            {' · '}regole {ruleSetVersion}
          </p>
        </div>
        <div className="row-actions">
          <button className="button button-quiet" onClick={() => onClose(false)}>{readOnly ? 'Chiudi' : 'Annulla'}</button>
          {!readOnly && <button className="button button-primary" onClick={() => void save()}>Salva valutazione</button>}
        </div>
      </div>

      {readOnly && <div className="alert alert-warn">Valutazione in sola lettura: proviene da un’altra installazione.</div>}
      {ruleSetResult.error && <div className="alert alert-error">{ruleSetResult.error}</div>}
      {error && (
        <div className="alert alert-error">
          {error}
          {existingId && (
            <div style={{ marginTop: 8 }}>
              <button className="button button-quiet button-small" onClick={() => onClose(false)}>
                Chiudi e apri la valutazione esistente dall’elenco
              </button>
            </div>
          )}
        </div>
      )}

      <div className="assess-grid">
        <fieldset disabled={readOnly} className="assess-main">
          <section className="card block">
            <h2>Dati generali</h2>
            <div className="fields">
              <div className="field">
                <label htmlFor="ad">Data valutazione</label>
                <input id="ad" type="date" value={s.assessmentDate} onChange={(e) => patch('assessmentDate', e.target.value)} required />
              </div>
            </div>
          </section>

          <section className="card block">
            <h2>Washington Group Short Set</h2>
            <p className="hint">Usare la formulazione e le categorie originali dello strumento.</p>
            <div className="fields">
              {WG_ITEMS.map((k) => (
                <div className="field" key={k}>
                  <label htmlFor={`wg-${k}`}>{WG_LABELS[k]!.label}{WG_LABELS[k]!.hint ? ` · ${WG_LABELS[k]!.hint}` : ''}</label>
                  <select id={`wg-${k}`} value={s.wg[k]} onChange={(e) => patchIn('wg', k, e.target.value)}>
                    {Object.entries(WG_VALUE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </section>

          <section className="card block">
            <h2>Screening della disfagia · Dysphagia Diamond</h2>
            {DD_ITEMS.map((k) => (
              <div className="dd-row" key={k}>
                <label htmlFor={`dd-${k}`}>{DD_QUESTIONS[k]}</label>
                <select id={`dd-${k}`} value={s.dd[k]} onChange={(e) => patchIn('dd', k, e.target.value)}>
                  {Object.entries(DD_VALUE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            ))}
            <div className="fields" style={{ marginTop: 12 }}>
              <div className="field">
                <label htmlFor="dpd">Valutazione precedente eseguita?</label>
                <select id="dpd" value={s.ddPrevDone} onChange={(e) => patch('ddPrevDone', e.target.value)}>
                  {Object.entries(DD_VALUE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              {s.ddPrevDone === 'yes' && (
                <div className="field">
                  <label htmlFor="dpdd">Data</label>
                  <input id="dpdd" type="date" value={s.ddPrevDate} onChange={(e) => patch('ddPrevDate', e.target.value)} />
                </div>
              )}
            </div>
            {evaluation && (
              <div className={`outcome o-${evaluation.dysphagia.outcome}`}>{evaluation.dysphagia.label}</div>
            )}
          </section>

          <section className="card block">
            <h2>Misure</h2>
            <div className="fields">
              {(
                [['sbp', 'Pressione sistolica (mmHg)'], ['dbp', 'Pressione diastolica (mmHg)'], ['weightKg', 'Peso (kg)'],
                 ['heightCm', 'Altezza (cm)'], ['waistCm', 'Circonferenza addominale (cm)']] as [Measure, string][]
              ).map(([k, label]) => (
                <div className="field" key={k}>
                  <label htmlFor={`m-${k}`}>{label}</label>
                  <input id={`m-${k}`} inputMode="decimal" value={s.m[k]} onChange={(e) => patch('m', { ...s.m, [k]: e.target.value })} />
                </div>
              ))}
            </div>
            {warnings.length > 0 && (
              <div className="alert alert-warn" style={{ marginTop: 12 }}>
                Valori fuori dall’intervallo atteso, verificare: {warnings.map((k) => `${k} (${PLAUSIBLE[k][0]}–${PLAUSIBLE[k][1]})`).join(', ')}.
                Si può comunque salvare.
              </div>
            )}
            {evaluation && (
              <div className="chips">
                {f?.bp && <span className={`chip c-${f.bp}`}>Pressione: {BP_LABELS[f.bp]}</span>}
                {evaluation.bmi !== null && (
                  <span className={`chip ${f?.bmiInvestigate ? 'c-high' : f?.bmiElevated ? 'c-elevated' : 'c-normal'}`}>
                    BMI {evaluation.bmi.toFixed(1).replace('.', ',')}
                    {!evaluation.adult ? ' (non valutato: minore)' : f?.bmiInvestigate ? ' · da approfondire' : f?.bmiElevated ? ' · sopra la soglia' : ''}
                  </span>
                )}
                {f?.waist && <span className={`chip ${f.waist === 'normal' ? 'c-normal' : f.waist === 'above' ? 'c-elevated' : 'c-high'}`}>Vita: {WAIST_LABELS[f.waist]}</span>}
              </div>
            )}
          </section>

          <section className="card block">
            <h2>Visite ed esami</h2>
            <DatedRows codes={EXAM_CODES} labels={EXAM_LABELS} values={s.exams} statuses={['done', 'not_done', 'unknown']}
              onChange={(c, v) => patchDated('exams', c, v)} />
          </section>

          <section className="card block">
            <h2>Screening oncologici</h2>
            {evaluation && SCREENING_CODES.every((c) => !evaluation.screeningEligibility[c]) ? (
              <p className="hint">Nessuno screening pertinente per età e sesso indicati.</p>
            ) : (
              <DatedRows codes={SCREENING_CODES.filter((c) => evaluation?.screeningEligibility[c])} labels={SCREENING_LABELS}
                values={s.screenings} statuses={['done', 'not_done', 'unknown', 'not_applicable']}
                onChange={(c, v) => patchDated('screenings', c, v)} />
            )}
          </section>

          <section className="card block">
            <h2>Vaccinazioni</h2>
            <DatedRows codes={VACCINE_CODES} labels={VACCINE_LABELS} values={s.vaccinations}
              statuses={['done', 'not_done', 'unknown', 'not_applicable']}
              onChange={(c, v) => patchDated('vaccinations', c, v)} />
          </section>

          <section className="card block">
            <h2>Note</h2>
            <textarea rows={4} value={s.notes} onChange={(e) => patch('notes', e.target.value)} />
          </section>
        </fieldset>

        <aside className="assess-side">
          <section className="card block sticky">
            <h2>Raccomandazioni</h2>
            <p className="hint">Si aggiornano mentre compili la scheda.</p>
            {reconciled && reconciled.noLongerDue.length > 0 && (
              <div className="alert alert-warn">
                Non più dovute dopo la modifica: {reconciled.noLongerDue.join(', ')}.
              </div>
            )}
            {tasks.length === 0 && <div className="empty">Nessuna raccomandazione.</div>}
            {groups.map(([cat, list]) => (
              <div key={cat} className="task-group">
                <div className="eyebrow">{cat}</div>
                {list.map((t) => (
                  <div key={t.taskCode} className={`task ${t.status === 'completed' ? 't-done' : ''}`}>
                    <div className="task-title">
                      <label>
                        <input type="checkbox" disabled={readOnly} checked={t.status === 'completed'}
                          onChange={(e) => setEdits({ ...edits, [t.taskCode]: { ...edits[t.taskCode], completed: e.target.checked } })} />
                        {t.title}
                      </label>
                      {t.isNew && detail && <span className="status s-own">Nuova</span>}
                    </div>
                    {t.problemText && <p className="task-problem">{t.problemText}</p>}
                    <textarea rows={3} disabled={readOnly}
                      value={t.recommendationOverride || t.recommendationDefault || ''}
                      onChange={(e) => setEdits({
                        ...edits,
                        [t.taskCode]: { ...edits[t.taskCode], override: e.target.value === t.recommendationDefault ? '' : e.target.value }
                      })} />
                    <div className="task-owner">Chi: {t.owner}</div>
                  </div>
                ))}
              </div>
            ))}
          </section>
        </aside>
      </div>
    </div>
  )
}

function tasksByCategory<T extends { category: string }>(tasks: T[]): [string, T[]][] {
  const m = new Map<string, T[]>()
  for (const t of tasks) m.set(t.category, [...(m.get(t.category) ?? []), t])
  return [...m.entries()]
}

function DatedRows({ codes, labels, values, statuses, onChange }: {
  codes: readonly string[]
  labels: Record<string, string>
  values: Record<string, Dated>
  statuses: string[]
  onChange: (code: string, v: Partial<Dated>) => void
}) {
  return (
    <div className="dated-rows">
      {codes.map((c) => (
        <div className="dated-row" key={c}>
          <span className="dated-label">{labels[c]}</span>
          <select aria-label={`${labels[c]} stato`} value={values[c]!.status} onChange={(e) => onChange(c, { status: e.target.value })}>
            {statuses.map((st) => <option key={st} value={st}>{STATUS_LABELS[st]}</option>)}
          </select>
          {values[c]!.status === 'done' && (
            <input aria-label={`${labels[c]} data`} type="date" value={values[c]!.date} onChange={(e) => onChange(c, { date: e.target.value })} />
          )}
        </div>
      ))}
    </div>
  )
}
