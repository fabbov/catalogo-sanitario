import { computeBmi } from '@shared/normalize'
import { evaluate } from '@shared/rules/engine'
import { reconcileTasks, type ExistingTask } from '@shared/rules/reconcile'
import { getRuleSet } from '@shared/rules/ruleset'
import { assessmentInputSchema, publicCodeSchema } from '@shared/schemas'
import type { AssessmentDetail, AssessmentSummary, TaskRecord } from '@shared/types'
import { DuplicateAssessmentDateError, NotFoundError, ReadOnlyRecordError, Store } from '../db/store'

interface AssessmentRow {
  id: string; person_code: string; assessment_date: string; rule_set_version: string
  notes: string | null; updated_at: string; person_dataset_id: string
}

const SELECT_ASSESSMENT = `
  SELECT a.id, a.person_code, a.assessment_date, a.rule_set_version, a.notes, a.updated_at,
         p.dataset_id AS person_dataset_id
  FROM assessment a JOIN person p ON p.public_code = a.person_code`

const toSummary = (r: AssessmentRow, localId: string | undefined): AssessmentSummary => ({
  id: r.id,
  personCode: r.person_code,
  assessmentDate: r.assessment_date,
  ruleSetVersion: r.rule_set_version,
  notes: r.notes,
  readOnly: r.person_dataset_id !== localId,
  updatedAt: r.updated_at
})

export function listAssessments(store: Store, personCode: string): AssessmentSummary[] {
  const localId = store.localDataset()?.datasetId
  return store
    .all<AssessmentRow>(
      `${SELECT_ASSESSMENT} WHERE a.person_code = ? AND a.deleted_at IS NULL ORDER BY a.assessment_date DESC`,
      personCode
    )
    .map((r) => toSummary(r, localId))
}

export function getAssessment(store: Store, id: string): AssessmentDetail | null {
  const r = store.get<AssessmentRow>(`${SELECT_ASSESSMENT} WHERE a.id = ? AND a.deleted_at IS NULL`, id)
  if (!r) return null
  const summary = toSummary(r, store.localDataset()?.datasetId)

  const wg = Object.fromEntries(
    store.all<{ item_code: string; value: string }>('SELECT item_code, value FROM wg_answer WHERE assessment_id = ?', id)
      .map((x) => [x.item_code, x.value])
  )
  const answers = Object.fromEntries(
    store.all<{ item_code: string; value: string }>('SELECT item_code, value FROM dysphagia_answer WHERE assessment_id = ?', id)
      .map((x) => [x.item_code, x.value])
  )
  const hist = store.get<{ previous_assessment_done: string; previous_assessment_date: string | null }>(
    'SELECT previous_assessment_done, previous_assessment_date FROM dysphagia_history WHERE assessment_id = ?', id
  )
  const m = store.get<{
    sbp: number | null; dbp: number | null; weight_kg: number | null
    height_cm: number | null; waist_cm: number | null; bmi: number | null
  }>('SELECT * FROM measurement WHERE assessment_id = ?', id)

  return {
    ...summary,
    wg,
    dysphagia: {
      answers,
      previousAssessmentDone: hist?.previous_assessment_done ?? 'unknown',
      previousAssessmentDate: hist?.previous_assessment_date ?? null
    },
    measurement: {
      sbp: m?.sbp ?? null, dbp: m?.dbp ?? null, weightKg: m?.weight_kg ?? null,
      heightCm: m?.height_cm ?? null, waistCm: m?.waist_cm ?? null, bmi: m?.bmi ?? null
    },
    exams: Object.fromEntries(
      store.all<{ exam_code: string; status: string; performed_on: string | null }>(
        'SELECT exam_code, status, performed_on FROM exam WHERE assessment_id = ?', id
      ).map((x) => [x.exam_code, { status: x.status, date: x.performed_on }])
    ),
    screenings: Object.fromEntries(
      store.all<{ screening_code: string; status: string; performed_on: string | null; eligible: number | null; eligibility_reason: string | null }>(
        'SELECT screening_code, status, performed_on, eligible, eligibility_reason FROM screening WHERE assessment_id = ?', id
      ).map((x) => [x.screening_code, {
        status: x.status, date: x.performed_on,
        eligible: x.eligible === null ? null : x.eligible === 1, eligibilityReason: x.eligibility_reason
      }])
    ),
    vaccinations: Object.fromEntries(
      store.all<{ vaccine_code: string; status: string; administered_on: string | null }>(
        'SELECT vaccine_code, status, administered_on FROM vaccination WHERE assessment_id = ?', id
      ).map((x) => [x.vaccine_code, { status: x.status, date: x.administered_on }])
    ),
    tasks: store.all<{
      id: string; task_code: string; category: string; title: string; problem_text: string | null
      recommendation_default: string | null; recommendation_override: string | null; owner: string | null
      status: string; completed_at: string | null; completed_by: string | null
      rule_id: string | null; rule_version: string | null
    }>('SELECT * FROM task WHERE assessment_id = ? ORDER BY rowid', id).map((t) => ({
      id: t.id, taskCode: t.task_code, category: t.category, title: t.title, problemText: t.problem_text,
      recommendationDefault: t.recommendation_default, recommendationOverride: t.recommendation_override,
      owner: t.owner, status: t.status, completedAt: t.completed_at, completedBy: t.completed_by,
      ruleId: t.rule_id, ruleVersion: t.rule_version
    }))
  }
}

/**
 * Crea o aggiorna una valutazione con tutti i blocchi in un'unica transazione (RF-VA-03):
 * o si salva tutto o niente. Due valutazioni con la stessa data per la stessa persona
 * sono rifiutate (RF-VA-06): la UI chiede se aprire quella esistente.
 */
export function saveAssessment(store: Store, input: unknown): AssessmentDetail {
  const a = assessmentInputSchema.parse(input)
  return store.write((dataset) => {
    store.assertOwnedPerson(a.personCode, dataset)

    const clash = store.get<{ id: string }>(
      `SELECT id FROM assessment WHERE person_code = ? AND assessment_date = ? AND deleted_at IS NULL AND id <> ?`,
      a.personCode, a.assessmentDate, a.id ?? ''
    )
    if (clash) throw new DuplicateAssessmentDateError(clash.id)

    const now = store.nowIso
    const ruleSet = getRuleSet(a.ruleSetVersion)
    let id = a.id
    let before: AssessmentDetail | null = null
    if (id) {
      const existing = store.get<{ person_code: string }>(
        'SELECT person_code FROM assessment WHERE id = ? AND deleted_at IS NULL', id
      )
      if (!existing) throw new NotFoundError('Valutazione')
      if (existing.person_code !== a.personCode) throw new ReadOnlyRecordError('valutazione')
      before = getAssessment(store, id)
      store.run(
        `UPDATE assessment SET assessment_date = ?, rule_set_version = ?, notes = ?, updated_at = ?, updated_by = ? WHERE id = ?`,
        a.assessmentDate, a.ruleSetVersion, a.notes, now, dataset.operatorName, id
      )
      for (const table of ['wg_answer', 'dysphagia_answer', 'dysphagia_history', 'measurement', 'exam', 'screening', 'vaccination', 'task']) {
        store.run(`DELETE FROM ${table} WHERE assessment_id = ?`, id)
      }
    } else {
      id = store.newId()
      store.run(
        `INSERT INTO assessment (id, person_code, assessment_date, rule_set_version, notes, created_at, updated_at, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, a.personCode, a.assessmentDate, a.ruleSetVersion, a.notes, now, now, dataset.operatorName, dataset.operatorName
      )
    }

    for (const [code, value] of Object.entries(a.wg)) {
      store.run('INSERT INTO wg_answer (assessment_id, item_code, value) VALUES (?, ?, ?)', id, code, value)
    }
    for (const [code, value] of Object.entries(a.dysphagia.answers)) {
      store.run('INSERT INTO dysphagia_answer (assessment_id, item_code, value) VALUES (?, ?, ?)', id, code, value)
    }
    store.run(
      'INSERT INTO dysphagia_history (assessment_id, previous_assessment_done, previous_assessment_date) VALUES (?, ?, ?)',
      id, a.dysphagia.previousAssessmentDone, a.dysphagia.previousAssessmentDate
    )
    const m = a.measurement
    store.run(
      'INSERT INTO measurement (assessment_id, sbp, dbp, weight_kg, height_cm, waist_cm, bmi) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, m.sbp, m.dbp, m.weightKg, m.heightCm, m.waistCm, computeBmi(m.weightKg, m.heightCm)
    )
    for (const [code, e] of Object.entries(a.exams)) {
      store.run('INSERT INTO exam (assessment_id, exam_code, status, performed_on) VALUES (?, ?, ?, ?)', id, code, e.status, e.date)
    }
    for (const [code, s] of Object.entries(a.screenings)) {
      store.run(
        'INSERT INTO screening (assessment_id, screening_code, status, performed_on, eligible, eligibility_reason) VALUES (?, ?, ?, ?, ?, ?)',
        id, code, s.status, s.date, s.eligible === null ? null : s.eligible ? 1 : 0, s.eligibilityReason
      )
    }
    for (const [code, v] of Object.entries(a.vaccinations)) {
      store.run('INSERT INTO vaccination (assessment_id, vaccine_code, status, administered_on) VALUES (?, ?, ?, ?)', id, code, v.status, v.date)
    }
    const tasks = a.tasks ?? autoTasks(store, a, before, ruleSet)
    for (const t of tasks) {
      store.run(
        `INSERT INTO task (id, assessment_id, task_code, category, title, problem_text, recommendation_default,
           recommendation_override, owner, status, completed_at, completed_by, rule_id, rule_version)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        t.id ?? store.newId(), id, t.taskCode, t.category, t.title, t.problemText, t.recommendationDefault,
        t.recommendationOverride, t.owner, t.status, t.completedAt, t.completedBy, t.ruleId, a.ruleSetVersion
      )
    }

    const saved = getAssessment(store, id) as AssessmentDetail
    store.audit(dataset, before ? 'assessment.update' : 'assessment.create', 'assessment', id, before, saved)
    return saved
  })
}

type SavedInput = ReturnType<typeof assessmentInputSchema.parse>

/** Calcola i task dal motore di regole e li riconcilia con quelli già presenti (testi personalizzati, completamenti). */
function autoTasks(store: Store, a: SavedInput, before: AssessmentDetail | null, ruleSet: ReturnType<typeof getRuleSet>) {
  const p = store.get<{ birth_date: string | null; declared_age: number | null; sex_for_pathways: string }>(
    'SELECT birth_date, declared_age, sex_for_pathways FROM person WHERE public_code = ?', a.personCode
  )
  if (!p) throw new NotFoundError('Persona')
  const result = evaluate(
    {
      assessmentDate: a.assessmentDate,
      person: { birthDate: p.birth_date, declaredAge: p.declared_age, sexForPathways: p.sex_for_pathways },
      dysphagiaAnswers: a.dysphagia.answers,
      measurement: a.measurement,
      exams: a.exams,
      screenings: a.screenings,
      vaccinations: a.vaccinations
    },
    ruleSet
  )
  const existing: ExistingTask[] = (before?.tasks ?? []).map((t) => ({
    id: t.id, taskCode: t.taskCode, status: t.status, completedAt: t.completedAt,
    completedBy: t.completedBy, recommendationOverride: t.recommendationOverride
  }))
  const rec = reconcileTasks(existing, result.tasks)
  const kept = (before?.tasks ?? []).filter((t) => rec.retainedCompletedIds.includes(t.id))
  return [
    ...rec.tasks.map((t) => ({ ...t, id: t.id ?? undefined })),
    ...kept.map((t) => ({
      id: t.id, taskCode: t.taskCode, category: t.category, title: t.title, problemText: t.problemText,
      recommendationDefault: t.recommendationDefault, recommendationOverride: t.recommendationOverride,
      owner: t.owner, status: t.status, completedAt: t.completedAt, completedBy: t.completedBy, ruleId: t.ruleId
    }))
  ]
}

export function deleteAssessment(store: Store, idInput: unknown): void {
  const id = publicCodeSchema.parse(idInput)
  store.write((dataset) => {
    const a = store.get<{ person_code: string }>('SELECT person_code FROM assessment WHERE id = ? AND deleted_at IS NULL', id)
    if (!a) throw new NotFoundError('Valutazione')
    store.assertOwnedPerson(a.person_code, dataset)
    const before = getAssessment(store, id)
    const now = store.nowIso
    store.run('UPDATE assessment SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE id = ?', now, now, dataset.operatorName, id)
    store.audit(dataset, 'assessment.delete', 'assessment', id, before, null)
  })
}

export type { AssessmentDetail, AssessmentSummary, TaskRecord }
