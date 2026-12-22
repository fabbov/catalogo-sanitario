import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase } from '../db/connection'
import {
  DuplicateAssessmentDateError, PossibleDuplicateError, ReadOnlyRecordError, Store
} from '../db/store'
import { initLocalDataset } from './dataset'
import { createPerson, deletePerson, getPerson, listPersons, updatePerson } from './persons'
import { deleteAssessment, getAssessment, listAssessments, saveAssessment } from './assessments'
import { hasValidConsent, listConsents, recordConsent, registerDocument } from './consents'

const REMOTE_CODE = '11111111-1111-4111-8111-111111111111'

function setup() {
  const store = new Store(openDatabase(':memory:'))
  const local = initLocalDataset(store, { operatorName: 'Operatore A', zone: 'Zona 1' })
  return { store, local }
}

const mario = { firstName: 'Mario', lastName: 'Rossi', birthDate: '1950-03-10' }

/** Simula una scheda importata dall'altra installazione (l'import vero arriverà più avanti). */
function insertRemotePerson(store: Store) {
  store.run("INSERT INTO dataset (dataset_id, operator_name, zone, is_local) VALUES ('remote', 'Operatore B', 'Zona 2', 0)")
  store.run(
    `INSERT INTO person (public_code, dataset_id, first_name, last_name, name_key, birth_date, created_at, updated_at)
     VALUES (?, 'remote', 'Anna', 'Verdi', 'VERDI|ANNA', '1948-01-01', 'x', 'x')`,
    REMOTE_CODE
  )
}

describe('persone', () => {
  let ctx: ReturnType<typeof setup>
  beforeEach(() => { ctx = setup() })

  it('crea una persona senza codice fiscale con public_code generato e dataset locale', () => {
    const p = createPerson(ctx.store, { person: mario })
    expect(p.publicCode).toMatch(/^[0-9a-f-]{36}$/)
    expect(p.codiceFiscale).toBeNull()
    expect(p.datasetId).toBe(ctx.local.datasetId)
    expect(p.readOnly).toBe(false)
  })

  it('richiede data di nascita oppure età, non entrambe', () => {
    expect(() => createPerson(ctx.store, { person: { firstName: 'A', lastName: 'B' } })).toThrow()
    expect(() => createPerson(ctx.store, { person: { ...mario, declaredAge: 70 } })).toThrow()
    expect(() => createPerson(ctx.store, { person: { firstName: 'A', lastName: 'B', declaredAge: 121 } })).toThrow()
  })

  it('segnala un possibile duplicato (normalizzato) ma lo permette se confermato', () => {
    createPerson(ctx.store, { person: mario })
    const twin = { ...mario, firstName: ' mário ', lastName: 'ROSSI' }
    expect(() => createPerson(ctx.store, { person: twin })).toThrow(PossibleDuplicateError)
    expect(createPerson(ctx.store, { person: twin, confirmDuplicate: true }).publicCode).toBeTruthy()
  })

  it('segnala il duplicato anche con persone importate e con età dichiarata', () => {
    insertRemotePerson(ctx.store)
    expect(() =>
      createPerson(ctx.store, { person: { firstName: 'Anna', lastName: 'Verdi', birthDate: '1948-01-01' } })
    ).toThrow(PossibleDuplicateError)
    createPerson(ctx.store, { person: { firstName: 'Luca', lastName: 'Neri', declaredAge: 80 } })
    expect(() =>
      createPerson(ctx.store, { person: { firstName: 'Luca', lastName: 'Neri', declaredAge: 80 } })
    ).toThrow(PossibleDuplicateError)
  })

  it('il codice fiscale è unico nell’installazione', () => {
    createPerson(ctx.store, { person: { ...mario, codiceFiscale: 'rssmra50c10h501z' } })
    expect(() =>
      createPerson(ctx.store, { person: { firstName: 'Altro', lastName: 'Nome', declaredAge: 60, codiceFiscale: 'RSSMRA50C10H501Z' } })
    ).toThrow(/Codice fiscale/)
  })

  it('le schede dell’altra installazione sono visibili ma non modificabili', () => {
    insertRemotePerson(ctx.store)
    const remote = getPerson(ctx.store, REMOTE_CODE)!
    expect(remote.readOnly).toBe(true)
    expect(listPersons(ctx.store).map((p) => p.publicCode)).toContain(REMOTE_CODE)

    const patch = { firstName: 'Anna', lastName: 'Bianchi', birthDate: '1948-01-01' }
    expect(() => updatePerson(ctx.store, { publicCode: REMOTE_CODE, person: patch })).toThrow(ReadOnlyRecordError)
    expect(() => deletePerson(ctx.store, REMOTE_CODE)).toThrow(ReadOnlyRecordError)
    expect(() =>
      saveAssessment(ctx.store, { personCode: REMOTE_CODE, assessmentDate: '2026-12-10', ruleSetVersion: '2026-11-19' })
    ).toThrow(ReadOnlyRecordError)
    expect(() =>
      recordConsent(ctx.store, { personCode: REMOTE_CODE, consentVersion: '1', status: 'given', collectedBy: 'A' })
    ).toThrow(ReadOnlyRecordError)
    expect(getPerson(ctx.store, REMOTE_CODE)!.lastName).toBe('Verdi')
  })

  it('aggiorna ed elimina logicamente la persona con le sue valutazioni', () => {
    const p = createPerson(ctx.store, { person: mario })
    updatePerson(ctx.store, { publicCode: p.publicCode, person: { ...mario, area: 'Garbatella' } })
    expect(getPerson(ctx.store, p.publicCode)!.area).toBe('Garbatella')

    const a = saveAssessment(ctx.store, { personCode: p.publicCode, assessmentDate: '2026-12-10', ruleSetVersion: '2026-11-19' })
    deletePerson(ctx.store, p.publicCode)
    expect(getPerson(ctx.store, p.publicCode)).toBeNull()
    expect(getAssessment(ctx.store, a.id)).toBeNull()
    expect(ctx.store.get('SELECT 1 AS x FROM person WHERE public_code = ?', p.publicCode)).toBeTruthy()
  })

  it('cerca per nome senza accenti e per codice', () => {
    const p = createPerson(ctx.store, { person: { firstName: 'Niccolò', lastName: 'De Santis', declaredAge: 66 } })
    expect(listPersons(ctx.store, 'niccolo').length).toBe(1)
    expect(listPersons(ctx.store, 'santis nicc').length).toBe(1)
    expect(listPersons(ctx.store, p.publicCode.slice(0, 8)).length).toBe(1)
    expect(listPersons(ctx.store, 'zzz').length).toBe(0)
  })
})

describe('valutazioni', () => {
  let ctx: ReturnType<typeof setup>
  let code: string
  beforeEach(() => {
    ctx = setup()
    code = createPerson(ctx.store, { person: mario }).publicCode
  })

  const full = () => ({
    personCode: code,
    assessmentDate: '2026-12-10',
    ruleSetVersion: '2026-11-19',
    notes: 'nota',
    wg: { mobility: 'some', vision: 'none' },
    dysphagia: { answers: { dd1: 'yes', dd2: 'no' }, previousAssessmentDone: 'no' },
    measurement: { sbp: 135, dbp: 85, weightKg: 80, heightCm: 180, waistCm: 98 },
    exams: { cholesterol: { status: 'done', date: '2026-01-15' } },
    screenings: { colorectal: { status: 'not_done', eligible: true } },
    vaccinations: { flu: { status: 'unknown' } },
    tasks: [{ taskCode: 'dysphagia', category: 'disfagia', title: 'Valutazione della deglutizione', owner: 'Caregiver + MMG' }]
  })

  it('salva tutti i blocchi e calcola il BMI', () => {
    const saved = saveAssessment(ctx.store, full())
    const read = getAssessment(ctx.store, saved.id)!
    expect(read.measurement.bmi).toBe(24.7)
    expect(read.wg).toEqual({ mobility: 'some', vision: 'none' })
    expect(read.dysphagia.answers.dd1).toBe('yes')
    expect(read.exams.cholesterol).toEqual({ status: 'done', date: '2026-01-15' })
    expect(read.screenings.colorectal?.eligible).toBe(true)
    expect(read.tasks).toHaveLength(1)
    expect(read.tasks[0]!.ruleVersion).toBe('2026-11-19')
    expect(listAssessments(ctx.store, code)).toHaveLength(1)
  })

  it('un errore a metà non lascia scritture parziali', () => {
    const before = ctx.store.localDataset()!.revision
    const bad = { ...full(), screenings: { colorectal: { status: 'bogus' } } }
    expect(() => saveAssessment(ctx.store, bad)).toThrow()
    expect(listAssessments(ctx.store, code)).toHaveLength(0)

    // Errore del database dopo alcune scritture: la transazione deve annullare tutto.
    const failing = { ...full(), tasks: [{ id: '22222222-2222-4222-8222-222222222222', taskCode: 'a', category: 'c', title: 't' }, { id: '22222222-2222-4222-8222-222222222222', taskCode: 'b', category: 'c', title: 'u' }] }
    expect(() => saveAssessment(ctx.store, failing)).toThrow()
    expect(ctx.store.get('SELECT COUNT(*) AS n FROM assessment')).toEqual({ n: 0 })
    expect(ctx.store.get('SELECT COUNT(*) AS n FROM wg_answer')).toEqual({ n: 0 })
    expect(ctx.store.localDataset()!.revision).toBe(before)
  })

  it('rifiuta una seconda valutazione con la stessa data e permette di aggiornare la stessa', () => {
    const saved = saveAssessment(ctx.store, full())
    expect(() => saveAssessment(ctx.store, full())).toThrow(DuplicateAssessmentDateError)

    const updated = saveAssessment(ctx.store, { ...full(), id: saved.id, wg: { mobility: 'lot' }, tasks: [] })
    expect(updated.wg).toEqual({ mobility: 'lot' })
    expect(updated.tasks).toHaveLength(0)
    expect(listAssessments(ctx.store, code)).toHaveLength(1)
  })

  it('senza task espliciti li calcola dal motore e li riconcilia alla modifica', () => {
    const { tasks: _omit, ...noTasks } = full()
    const saved = saveAssessment(ctx.store, noTasks)
    const codes = saved.tasks.map((t) => t.taskCode)
    expect(codes).toEqual(expect.arrayContaining(['swallow', 'vax-flu', 'eyes']))
    expect(saved.tasks.every((t) => t.ruleVersion === '2026-11-19' && t.ruleId)).toBe(true)

    const eyes = saved.tasks.find((t) => t.taskCode === 'eyes')!
    const edited = saveAssessment(ctx.store, {
      ...noTasks, id: saved.id,
      tasks: [{ id: eyes.id, taskCode: 'eyes', category: eyes.category, title: eyes.title, recommendationOverride: 'Mio testo', status: 'completed', completedAt: '2026-12-11T10:00:00.000Z' }]
    })
    expect(edited.tasks).toHaveLength(1)

    const again = saveAssessment(ctx.store, { ...noTasks, id: saved.id, dysphagia: { answers: { dd1: 'no' }, previousAssessmentDone: 'no' } })
    expect(again.tasks.map((t) => t.taskCode)).not.toContain('swallow')
    expect(again.tasks.find((t) => t.taskCode === 'eyes')?.recommendationOverride).toBe('Mio testo')
    expect(again.tasks.find((t) => t.taskCode === 'eyes')?.status).toBe('completed')
  })

  it('dopo l’eliminazione logica la stessa data è di nuovo disponibile', () => {
    const saved = saveAssessment(ctx.store, full())
    deleteAssessment(ctx.store, saved.id)
    expect(listAssessments(ctx.store, code)).toHaveLength(0)
    expect(saveAssessment(ctx.store, full()).id).not.toBe(saved.id)
  })
})

describe('consensi e documenti', () => {
  it('storicizza i consensi e segnala la mancanza senza bloccare', () => {
    const { store } = setup()
    const code = createPerson(store, { person: mario }).publicCode
    expect(hasValidConsent(store, code)).toBe(false)

    recordConsent(store, { personCode: code, consentVersion: '1.0', status: 'given', signedAt: '2026-12-10T09:00:00Z', collectedBy: 'Operatore A' })
    expect(hasValidConsent(store, code)).toBe(true)
    recordConsent(store, { personCode: code, consentVersion: '1.0', status: 'revoked', collectedBy: 'Operatore A' })
    expect(hasValidConsent(store, code)).toBe(false)
    expect(listConsents(store, code)).toHaveLength(2)
  })

  it('registra i metadati del documento e rifiuta percorsi non relativi', () => {
    const { store } = setup()
    const code = createPerson(store, { person: mario }).publicCode
    const base = {
      personCode: code, type: 'privacy_signed_pdf', filename: 'privacy.pdf',
      sha256: 'a'.repeat(64), sizeBytes: 1234, generatedBy: 'Operatore A'
    }
    const d = registerDocument(store, { ...base, storagePath: 'documents/privacy/x.pdf' })
    expect(d.source).toBe('local')
    expect(() => registerDocument(store, { ...base, storagePath: '../../etc/passwd' })).toThrow()
    expect(() => registerDocument(store, { ...base, storagePath: '/etc/passwd' })).toThrow()
  })
})

describe('revision e audit', () => {
  it('incrementa revision a ogni scrittura e non su letture', () => {
    const { store } = setup()
    const r0 = store.localDataset()!.revision
    const p = createPerson(store, { person: mario })
    expect(store.localDataset()!.revision).toBe(r0 + 1)
    listPersons(store); getPerson(store, p.publicCode)
    expect(store.localDataset()!.revision).toBe(r0 + 1)
    updatePerson(store, { publicCode: p.publicCode, person: { ...mario, area: 'Ostia' } })
    expect(store.localDataset()!.revision).toBe(r0 + 2)
  })

  it('l’audit è append-only', () => {
    const { store } = setup()
    createPerson(store, { person: mario })
    expect(store.get<{ n: number }>('SELECT COUNT(*) AS n FROM audit_event')!.n).toBeGreaterThanOrEqual(2)
    expect(() => store.run("UPDATE audit_event SET action = 'x'")).toThrow(/append-only/)
    expect(() => store.run('DELETE FROM audit_event')).toThrow(/append-only/)
  })

  it('senza configurazione iniziale nessuna scrittura è possibile', () => {
    const store = new Store(openDatabase(':memory:'))
    expect(() => createPerson(store, { person: mario })).toThrow(/configurata/)
  })
})
