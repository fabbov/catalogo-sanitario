import { randomUUID } from 'node:crypto'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import type { LocalDataset } from '@shared/types'

export class ReadOnlyRecordError extends Error {
  constructor(what = 'scheda') {
    super(`La ${what} appartiene a un'altra installazione ed è in sola lettura`)
    this.name = 'ReadOnlyRecordError'
  }
}
export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} non trovata`)
    this.name = 'NotFoundError'
  }
}
export class DatasetNotInitializedError extends Error {
  constructor() {
    super('Installazione non ancora configurata (operatore e zona)')
    this.name = 'DatasetNotInitializedError'
  }
}
export class PossibleDuplicateError extends Error {
  constructor(readonly candidates: { publicCode: string; datasetId: string }[]) {
    super('Esiste già una persona con stesso nome, cognome e data di nascita (o età)')
    this.name = 'PossibleDuplicateError'
  }
}
export class DuplicateAssessmentDateError extends Error {
  constructor(readonly existingId: string) {
    super('Esiste già una valutazione per questa persona con la stessa data')
    this.name = 'DuplicateAssessmentDateError'
  }
}

/**
 * Accesso al database locale. Tutte le scritture sui dati passano da `write()`:
 * una transazione, un solo incremento di `revision`, un'unica fonte di verità per
 * stabilire quale snapshot è più recente (§9 della spec, senza orologio del PC).
 */
export class Store {
  private depth = 0

  constructor(
    readonly db: DatabaseSync,
    readonly now: () => Date = () => new Date()
  ) {}

  get nowIso(): string {
    return this.now().toISOString()
  }

  newId(): string {
    return randomUUID()
  }

  run(sql: string, ...params: SQLInputValue[]): void {
    this.db.prepare(sql).run(...params)
  }

  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined
  }

  all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[]
  }

  transaction<T>(fn: () => T): T {
    if (this.depth > 0) return fn()
    this.db.exec('BEGIN IMMEDIATE')
    this.depth++
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    } finally {
      this.depth--
    }
  }

  localDataset(): LocalDataset | null {
    const r = this.get<{
      dataset_id: string
      operator_name: string
      zone: string
      restore_epoch: number
      revision: number
    }>('SELECT * FROM dataset WHERE is_local = 1')
    return r
      ? {
          datasetId: r.dataset_id,
          operatorName: r.operator_name,
          zone: r.zone,
          restoreEpoch: r.restore_epoch,
          revision: r.revision
        }
      : null
  }

  requireLocalDataset(): LocalDataset {
    const d = this.localDataset()
    if (!d) throw new DatasetNotInitializedError()
    return d
  }

  /** Scrittura locale: transazione + incremento di `revision` di una sola unità. */
  write<T>(fn: (dataset: LocalDataset) => T): T {
    return this.transaction(() => {
      const dataset = this.requireLocalDataset()
      const result = fn(dataset)
      this.run('UPDATE dataset SET revision = revision + 1 WHERE is_local = 1')
      return result
    })
  }

  audit(
    dataset: LocalDataset,
    action: string,
    entityType: string,
    entityId: string | null,
    before: unknown = null,
    after: unknown = null
  ): void {
    this.run(
      `INSERT INTO audit_event (id, dataset_id, occurred_at, actor, action, entity_type, entity_id, before_json, after_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      this.newId(),
      dataset.datasetId,
      this.nowIso,
      dataset.operatorName,
      action,
      entityType,
      entityId,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after)
    )
  }

  /** Solo le persone create da questa installazione sono modificabili. */
  assertOwnedPerson(personCode: string, dataset: LocalDataset): void {
    const p = this.get<{ dataset_id: string; deleted_at: string | null }>(
      'SELECT dataset_id, deleted_at FROM person WHERE public_code = ?',
      personCode
    )
    if (!p || p.deleted_at) throw new NotFoundError('Persona')
    if (p.dataset_id !== dataset.datasetId) throw new ReadOnlyRecordError('persona')
  }
}
