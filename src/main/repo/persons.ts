import { personCreateSchema, personInputSchema, personUpdateSchema, publicCodeSchema } from '@shared/schemas'
import { nameKey } from '@shared/normalize'
import type { PersonRecord, LocalDataset } from '@shared/types'
import type { z } from 'zod'
import { NotFoundError, PossibleDuplicateError, Store } from '../db/store'

export type { PersonRecord }

interface PersonRow {
  public_code: string
  dataset_id: string
  first_name: string
  last_name: string
  birth_date: string | null
  declared_age: number | null
  area: string | null
  sex_for_pathways: string
  reference_person: string | null
  relationship: string | null
  reference_email: string | null
  mmg: string | null
  legal_rep_type: string
  legal_rep_name: string | null
  codice_fiscale: string | null
  created_at: string
  updated_at: string
  last_assessment_date: string | null
}

const SELECT_PERSON = `
  SELECT p.*, (SELECT MAX(a.assessment_date) FROM assessment a
               WHERE a.person_code = p.public_code AND a.deleted_at IS NULL) AS last_assessment_date
  FROM person p`

function toRecord(r: PersonRow, localDatasetId: string | undefined): PersonRecord {
  return {
    publicCode: r.public_code,
    datasetId: r.dataset_id,
    readOnly: r.dataset_id !== localDatasetId,
    firstName: r.first_name,
    lastName: r.last_name,
    birthDate: r.birth_date,
    declaredAge: r.declared_age,
    area: r.area,
    sexForPathways: r.sex_for_pathways,
    referencePerson: r.reference_person,
    relationship: r.relationship,
    referenceEmail: r.reference_email,
    mmg: r.mmg,
    legalRepType: r.legal_rep_type,
    legalRepName: r.legal_rep_name,
    codiceFiscale: r.codice_fiscale,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    lastAssessmentDate: r.last_assessment_date
  }
}

type ParsedPerson = z.output<typeof personInputSchema>

/** Persone (di qualunque installazione) con stesso nome normalizzato e stessa data di nascita (o età). */
export function findPossibleDuplicates(
  store: Store,
  person: Pick<ParsedPerson, 'firstName' | 'lastName' | 'birthDate' | 'declaredAge'>,
  excludePublicCode?: string
): { publicCode: string; datasetId: string }[] {
  const key = nameKey(person.lastName, person.firstName)
  const rows =
    person.birthDate !== null
      ? store.all<{ public_code: string; dataset_id: string }>(
          `SELECT public_code, dataset_id FROM person
           WHERE name_key = ? AND birth_date = ? AND deleted_at IS NULL AND public_code <> ?`,
          key, person.birthDate, excludePublicCode ?? ''
        )
      : store.all<{ public_code: string; dataset_id: string }>(
          `SELECT public_code, dataset_id FROM person
           WHERE name_key = ? AND birth_date IS NULL AND declared_age = ? AND deleted_at IS NULL AND public_code <> ?`,
          key, person.declaredAge, excludePublicCode ?? ''
        )
  return rows.map((r) => ({ publicCode: r.public_code, datasetId: r.dataset_id }))
}

function assertTaxCodeFree(store: Store, dataset: LocalDataset, cf: string | null, self?: string): void {
  if (!cf) return
  const clash = store.get<{ public_code: string }>(
    `SELECT public_code FROM person
     WHERE dataset_id = ? AND codice_fiscale = ? AND deleted_at IS NULL AND public_code <> ?`,
    dataset.datasetId, cf, self ?? ''
  )
  if (clash) throw new Error('Codice fiscale già presente in un’altra scheda di questa installazione')
}

export function createPerson(store: Store, input: unknown): PersonRecord {
  const { person, confirmDuplicate } = personCreateSchema.parse(input)
  return store.write((dataset) => {
    const duplicates = findPossibleDuplicates(store, person)
    if (duplicates.length > 0 && !confirmDuplicate) throw new PossibleDuplicateError(duplicates)
    assertTaxCodeFree(store, dataset, person.codiceFiscale)

    const publicCode = store.newId()
    const now = store.nowIso
    store.run(
      `INSERT INTO person (public_code, dataset_id, first_name, last_name, name_key, birth_date, declared_age,
         area, sex_for_pathways, reference_person, relationship, reference_email, mmg, legal_rep_type,
         legal_rep_name, codice_fiscale, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      publicCode, dataset.datasetId, person.firstName, person.lastName,
      nameKey(person.lastName, person.firstName), person.birthDate, person.declaredAge, person.area,
      person.sexForPathways, person.referencePerson, person.relationship, person.referenceEmail,
      person.mmg, person.legalRepType, person.legalRepName, person.codiceFiscale,
      now, now, dataset.operatorName, dataset.operatorName
    )
    const created = getPerson(store, publicCode) as PersonRecord
    store.audit(dataset, 'person.create', 'person', publicCode, null, created)
    return created
  })
}

export function updatePerson(store: Store, input: unknown): PersonRecord {
  const { publicCode, person, confirmDuplicate } = personUpdateSchema.parse(input)
  return store.write((dataset) => {
    store.assertOwnedPerson(publicCode, dataset)
    const before = getPerson(store, publicCode) as PersonRecord
    const duplicates = findPossibleDuplicates(store, person, publicCode)
    if (duplicates.length > 0 && !confirmDuplicate) throw new PossibleDuplicateError(duplicates)
    assertTaxCodeFree(store, dataset, person.codiceFiscale, publicCode)

    store.run(
      `UPDATE person SET first_name = ?, last_name = ?, name_key = ?, birth_date = ?, declared_age = ?,
         area = ?, sex_for_pathways = ?, reference_person = ?, relationship = ?, reference_email = ?,
         mmg = ?, legal_rep_type = ?, legal_rep_name = ?, codice_fiscale = ?, updated_at = ?, updated_by = ?
       WHERE public_code = ?`,
      person.firstName, person.lastName, nameKey(person.lastName, person.firstName), person.birthDate,
      person.declaredAge, person.area, person.sexForPathways, person.referencePerson, person.relationship,
      person.referenceEmail, person.mmg, person.legalRepType, person.legalRepName, person.codiceFiscale,
      store.nowIso, dataset.operatorName, publicCode
    )
    const after = getPerson(store, publicCode) as PersonRecord
    store.audit(dataset, 'person.update', 'person', publicCode, before, after)
    return after
  })
}

/** Eliminazione logica della persona e delle sue valutazioni, con lo stesso timestamp. */
export function deletePerson(store: Store, publicCodeInput: unknown): void {
  const publicCode = publicCodeSchema.parse(publicCodeInput)
  store.write((dataset) => {
    store.assertOwnedPerson(publicCode, dataset)
    const before = getPerson(store, publicCode)
    const now = store.nowIso
    store.run('UPDATE person SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE public_code = ?',
      now, now, dataset.operatorName, publicCode)
    store.run(
      'UPDATE assessment SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE person_code = ? AND deleted_at IS NULL',
      now, now, dataset.operatorName, publicCode
    )
    store.audit(dataset, 'person.delete', 'person', publicCode, before, null)
  })
}

export function getPerson(store: Store, publicCode: string): PersonRecord | null {
  const r = store.get<PersonRow>(`${SELECT_PERSON} WHERE p.public_code = ? AND p.deleted_at IS NULL`, publicCode)
  return r ? toRecord(r, store.localDataset()?.datasetId) : null
}

export function requirePerson(store: Store, publicCode: string): PersonRecord {
  const p = getPerson(store, publicCode)
  if (!p) throw new NotFoundError('Persona')
  return p
}

/** Elenco di tutte le persone, proprie e importate; `readOnly` distingue le schede dell'altra installazione. */
export function listPersons(store: Store, search?: string): PersonRecord[] {
  const localId = store.localDataset()?.datasetId
  const rows = store.all<PersonRow>(`${SELECT_PERSON} WHERE p.deleted_at IS NULL ORDER BY p.last_name, p.first_name`)
  const needle = search ? nameKey(search, '').replace('|', '') : ''
  return rows
    .filter((r) => {
      if (!needle) return true
      const hay = `${nameKey(r.last_name, r.first_name).replace('|', ' ')} ${r.public_code.toUpperCase()}`
      return needle.split(' ').every((t) => hay.includes(t))
    })
    .map((r) => toRecord(r, localId))
}
