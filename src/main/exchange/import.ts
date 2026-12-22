import { join } from 'node:path'
import type {
  ImportBatchSummary, ImportDatasetPreview, ImportDuplicateWarning, ImportPreview
} from '@shared/types'
import { NotFoundError, type Store } from '../db/store'
import { writeFileAtomic } from '../documents/service'
import type { ExportData } from './archive'

export class ImportError extends Error {
  constructor(message: string) { super(message); this.name = 'ImportError' }
}

type Scalar = string | number | null
type Row = Record<string, Scalar>
interface Bundle {
  person: Row
  assessments: Row[]
  details: Record<string, Row[]>
  consents: Row[]
  documents: Row[]
}
interface Version { restoreEpoch: number; revision: number }
interface DatasetPlan {
  preview: ImportDatasetPreview
  /** Persone da scrivere (nuove o con contenuto diverso). */
  write: { bundle: Bundle; kind: 'new' | 'updated' | 'deleted' }[]
  apply: boolean
}
interface Plan { datasets: DatasetPlan[]; warnings: string[]; duplicates: ImportDuplicateWarning[] }

export interface ImportFile { data: ExportData; files: Record<string, Uint8Array>; fileHash: string }

const DETAIL_TABLES = ['wg_answer', 'dysphagia_answer', 'dysphagia_history', 'measurement', 'exam', 'screening', 'vaccination', 'task'] as const

const columnCache = new WeakMap<Store, Map<string, Set<string>>>()
function columns(store: Store, table: string): Set<string> {
  let m = columnCache.get(store)
  if (!m) { m = new Map(); columnCache.set(store, m) }
  let c = m.get(table)
  if (!c) {
    c = new Set(store.all<{ name: string }>(`PRAGMA table_info(${table})`).map((r) => r.name))
    m.set(table, c)
  }
  return c
}

function insertRow(store: Store, table: string, row: Row, orIgnore = false): void {
  const cols = columns(store, table)
  const keys = Object.keys(row)
  for (const k of keys) {
    const v = row[k]
    if (!cols.has(k) || !(v === null || typeof v === 'string' || typeof v === 'number')) {
      throw new ImportError('Il file contiene dati non compatibili con questa versione dell’app.')
    }
  }
  store.run(`INSERT ${orIgnore ? 'OR IGNORE ' : ''}INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map((k) => row[k] as Scalar))
}

const version = (r: { restore_epoch: number; revision: number }): Version => ({ restoreEpoch: r.restore_epoch, revision: r.revision })
const compare = (a: Version, b: Version): number => a.restoreEpoch - b.restoreEpoch || a.revision - b.revision

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`
  }
  return JSON.stringify(v)
}

/** Forma confrontabile: ignora i campi locali dei documenti (percorso, origine). */
function canonical(b: Bundle): string {
  const sorted = (rows: Row[]) => rows.map(stable).sort()
  return stable({
    person: b.person,
    assessments: sorted(b.assessments),
    details: Object.fromEntries(DETAIL_TABLES.map((t) => [t, sorted(b.details[t] ?? [])])),
    consents: sorted(b.consents),
    documents: sorted(b.documents.map(({ storage_path: _s, archive_path: _a, source: _o, ...rest }) => rest))
  })
}

function bundlesFromFile(data: ExportData): Map<string, Bundle> {
  const out = new Map<string, Bundle>()
  const empty = (): Record<string, Row[]> => Object.fromEntries(DETAIL_TABLES.map((t) => [t, []]))
  for (const p of data.persons) out.set(p.public_code, { person: p as Row, assessments: [], details: empty(), consents: [], documents: [] })
  const byAssessment = new Map<string, Bundle>()
  for (const a of data.assessments) {
    const b = out.get(a.person_code)
    if (!b) throw new ImportError('Il file contiene valutazioni di persone sconosciute.')
    b.assessments.push(a as Row)
    byAssessment.set(a.id, b)
  }
  for (const [table, rows] of Object.entries(data.assessment_details)) {
    if (!(DETAIL_TABLES as readonly string[]).includes(table)) throw new ImportError('Il file contiene tabelle non riconosciute.')
    for (const r of rows) {
      const b = byAssessment.get(String(r.assessment_id))
      if (!b) throw new ImportError('Il file contiene dettagli di valutazioni sconosciute.')
      ;(b.details[table] as Row[]).push(r as Row)
    }
  }
  for (const c of data.consents) {
    const b = out.get(c.person_code)
    if (!b) throw new ImportError('Il file contiene consensi di persone sconosciute.')
    b.consents.push(c as Row)
  }
  for (const d of data.documents) {
    const b = out.get(d.person_code)
    if (!b) throw new ImportError('Il file contiene documenti di persone sconosciute.')
    b.documents.push(d as Row)
  }
  return out
}

function dumpBundle(store: Store, code: string): Bundle | null {
  const person = store.get<Row>('SELECT * FROM person WHERE public_code = ?', code)
  if (!person) return null
  const assessments = store.all<Row>('SELECT * FROM assessment WHERE person_code = ?', code).map((r) => ({ ...r }))
  const details: Record<string, Row[]> = {}
  for (const t of DETAIL_TABLES) {
    details[t] = store.all<Row>(`SELECT d.* FROM ${t} d JOIN assessment a ON a.id = d.assessment_id WHERE a.person_code = ?`, code).map((r) => ({ ...r }))
  }
  return {
    person: { ...person },
    assessments,
    details,
    consents: store.all<Row>('SELECT * FROM consent_record WHERE person_code = ?', code).map((r) => ({ ...r })),
    documents: store.all<Row>('SELECT * FROM document WHERE person_code = ?', code).map((r) => ({ ...r }))
  }
}

function deleteBundle(store: Store, code: string): void {
  store.run('DELETE FROM document WHERE person_code = ?', code)
  store.run('DELETE FROM consent_record WHERE person_code = ?', code)
  store.run('DELETE FROM assessment WHERE person_code = ?', code)
  store.run('DELETE FROM person WHERE public_code = ?', code)
}

function insertBundle(store: Store, b: Bundle): void {
  insertRow(store, 'person', b.person)
  for (const a of b.assessments) insertRow(store, 'assessment', a)
  for (const t of DETAIL_TABLES) for (const r of b.details[t] ?? []) insertRow(store, t, r)
  for (const c of b.consents) insertRow(store, 'consent_record', c)
  for (const d of b.documents) insertRow(store, 'document', d)
}

const docExt = (d: Row): string => (String(d.archive_path).endsWith('.eml') ? 'eml' : 'pdf')

interface PoolPerson { code: string; datasetId: string; nameKey: string; birth: string | null; age: number | null; cf: string | null; name: string }
const poolOf = (r: Row): PoolPerson => ({
  code: String(r.public_code), datasetId: String(r.dataset_id), nameKey: String(r.name_key),
  birth: (r.birth_date as string | null) ?? null, age: (r.declared_age as number | null) ?? null,
  cf: (r.codice_fiscale as string | null) ?? null, name: `${String(r.last_name)} ${String(r.first_name)}`
})

function planImport(store: Store, file: ImportFile, restoreId?: string): Plan {
  const { data } = file
  const local = store.requireLocalDataset()
  const bundles = bundlesFromFile(data)
  const fileDatasetIds = new Set(data.datasets.map((d) => d.dataset_id))
  if (restoreId && !fileDatasetIds.has(restoreId)) throw new ImportError('L’installazione scelta non è presente nel file.')
  const ownId = restoreId ?? local.datasetId

  for (const [code, b] of bundles) {
    const ds = String(b.person.dataset_id)
    if (!fileDatasetIds.has(ds)) throw new ImportError('Il file contiene persone di un’installazione non dichiarata.')
    const existing = store.get<{ dataset_id: string }>('SELECT dataset_id FROM person WHERE public_code = ?', code)
    if (existing && existing.dataset_id !== ds && !restoreId) {
      throw new ImportError(`Il codice persona ${code} risulta attribuito a due installazioni diverse: file rifiutato.`)
    }
  }

  const warnings: string[] = []
  const plans: DatasetPlan[] = []
  for (const fd of data.datasets) {
    const fileVersion = version(fd)
    const row = store.get<{ restore_epoch: number; revision: number }>('SELECT restore_epoch, revision FROM dataset WHERE dataset_id = ?', fd.dataset_id)
    const localVersion = row ? version(row) : null
    const own = fd.dataset_id === ownId
    let action: ImportDatasetPreview['action']
    if (restoreId && own) action = 'restore'
    else if (own) action = 'local'
    else if (!localVersion) action = 'new'
    else {
      const c = compare(fileVersion, localVersion)
      action = c > 0 ? 'newer' : c === 0 ? 'same' : 'older'
    }
    const label = `${fd.operator_name} (${fd.zone})`
    if (action === 'older') warnings.push(`I dati di ${label} nel file sono più vecchi di quelli già presenti: ignorati.`)
    if (action === 'local' && localVersion && compare(fileVersion, localVersion) > 0) {
      warnings.push('Il file contiene una versione delle TUE schede più recente di quella locale: non viene applicata. Può indicare un ripristino da un backup vecchio o due PC con lo stesso archivio.')
    }
    const counts = { new: 0, updated: 0, unchanged: 0, deleted: 0, absentFromFile: 0 }
    const write: DatasetPlan['write'] = []
    const apply = action === 'new' || action === 'newer' || action === 'restore'
    if (apply) {
      const inFile = new Set<string>()
      for (const [code, b] of bundles) {
        if (b.person.dataset_id !== fd.dataset_id) continue
        inFile.add(code)
        const current = dumpBundle(store, code)
        if (!current) {
          counts.new++
          write.push({ bundle: b, kind: 'new' })
        } else if (canonical(current) === canonical(b)) {
          counts.unchanged++
        } else if (b.person.deleted_at && !current.person.deleted_at) {
          counts.deleted++
          write.push({ bundle: b, kind: 'deleted' })
        } else {
          counts.updated++
          write.push({ bundle: b, kind: 'updated' })
        }
      }
      for (const r of store.all<{ public_code: string }>('SELECT public_code FROM person WHERE dataset_id = ?', fd.dataset_id)) {
        if (!inFile.has(r.public_code)) counts.absentFromFile++
      }
      if (counts.absentFromFile > 0) warnings.push(`${counts.absentFromFile} schede di ${label} sono presenti qui ma assenti dal file: non vengono cancellate.`)
    }
    plans.push({
      apply, write,
      preview: { datasetId: fd.dataset_id, operatorName: fd.operator_name, zone: fd.zone, action, fileVersion, localVersion, persons: counts }
    })
  }

  // §11.2: avvisi informativi su possibili duplicati tra installazioni diverse
  const incoming = plans.filter((p) => p.apply).flatMap((p) => p.write).filter((w) => !w.bundle.person.deleted_at).map((w) => poolOf(w.bundle.person))
  const replaced = new Set(incoming.map((p) => p.code))
  const pool = store.all<Row>('SELECT * FROM person WHERE deleted_at IS NULL').map(poolOf).filter((p) => !replaced.has(p.code))
  const duplicates: ImportDuplicateWarning[] = []
  const seen = new Set<string>()
  const same = (a: PoolPerson, b: PoolPerson): 'name_and_birth' | 'codice_fiscale' | null => {
    if (a.cf && a.cf === b.cf) return 'codice_fiscale'
    if (a.nameKey === b.nameKey && ((a.birth && a.birth === b.birth) || (!a.birth && !b.birth && a.age !== null && a.age === b.age))) return 'name_and_birth'
    return null
  }
  const ref = (p: PoolPerson) => ({ publicCode: p.code, name: p.name, datasetId: p.datasetId })
  for (const i of incoming) {
    for (const o of [...pool, ...incoming]) {
      if (o.code === i.code || o.datasetId === i.datasetId) continue
      const reason = same(i, o)
      const key = [i.code, o.code].sort().join('|')
      if (!reason || seen.has(key)) continue
      seen.add(key)
      if (duplicates.length < 200) duplicates.push({ incoming: ref(i), existing: ref(o), reason })
    }
  }
  return { datasets: plans, warnings, duplicates }
}

export class ImportService {
  constructor(private readonly store: Store, private readonly documentsDir: string) {}

  isInstallationEmpty(): boolean {
    return (this.store.get<{ n: number }>('SELECT COUNT(*) AS n FROM person')?.n ?? 0) === 0
  }

  preview(file: ImportFile, token: string): ImportPreview {
    const plan = planImport(this.store, file)
    return {
      token, fileHash: file.fileHash, exportedAt: file.data.exported_at, appVersion: file.data.app_version,
      ruleSetVersion: file.data.rule_set_version,
      exportedBy: file.data.datasets.find((d) => d.dataset_id === file.data.exported_by)?.operator_name ?? '—',
      datasets: plan.datasets.map((p) => p.preview), warnings: plan.warnings, duplicates: plan.duplicates,
      hasChanges: plan.datasets.some((p) => p.apply && (p.write.length > 0 || p.preview.action === 'new' || p.preview.action === 'newer')),
      canRestore: this.isInstallationEmpty()
    }
  }

  /** Applica in un'unica transazione; i file dei documenti (indirizzati per hash) sono scritti prima, quindi innocui se la transazione fallisce. */
  apply(file: ImportFile, restoreId?: string): ImportBatchSummary {
    const { store } = this
    if (restoreId && !this.isInstallationEmpty()) throw new ImportError('Il ripristino è possibile solo in un’installazione vuota.')
    const plan = planImport(store, file, restoreId)
    const batchId = store.newId()
    const imported = new Map(plan.datasets.map((p) => [p.preview.datasetId, p]))

    const storagePathFor = (d: Row, own: boolean): string => `documents/${own ? '' : 'imported/'}${String(d.sha256)}.${docExt(d)}`
    for (const p of plan.datasets) {
      for (const w of p.write) {
        for (const d of w.bundle.documents) {
          const bytes = file.files[String(d.archive_path)]
          if (!bytes) throw new ImportError('Documento mancante nell’archivio.')
          writeFileAtomic(join(this.documentsDir, storagePathFor(d, p.preview.action === 'restore')), Buffer.from(bytes))
        }
      }
    }

    return store.transaction(() => {
      const datasetsInfo: unknown[] = []
      const addedPersons: string[] = []
      const addedDatasets: string[] = []
      const beforePersons: Bundle[] = []
      const totals = { new: 0, updated: 0, deleted: 0, documents: 0 }
      let changed = false

      if (restoreId) {
        const fd = file.data.datasets.find((d) => d.dataset_id === restoreId)!
        const own = imported.get(restoreId)!
        store.run('UPDATE dataset SET dataset_id = ?, operator_name = ?, zone = ?, restore_epoch = ?, revision = ? WHERE is_local = 1',
          restoreId, fd.operator_name, fd.zone, fd.restore_epoch + 1, fd.revision)
        own.preview.localVersion = { restoreEpoch: fd.restore_epoch + 1, revision: fd.revision }
      }

      for (const p of plan.datasets) {
        const pv = p.preview
        if (!p.apply) continue
        const fd = file.data.datasets.find((d) => d.dataset_id === pv.datasetId)!
        if (pv.action !== 'restore') {
          const before = store.get<{ operator_name: string; zone: string; restore_epoch: number; revision: number }>(
            'SELECT operator_name, zone, restore_epoch, revision FROM dataset WHERE dataset_id = ?', pv.datasetId)
          if (!before) {
            store.run('INSERT INTO dataset (dataset_id, operator_name, zone, is_local, restore_epoch, revision) VALUES (?, ?, ?, 0, ?, ?)',
              fd.dataset_id, fd.operator_name, fd.zone, fd.restore_epoch, fd.revision)
            addedDatasets.push(fd.dataset_id)
          } else {
            store.run('UPDATE dataset SET operator_name = ?, zone = ?, restore_epoch = ?, revision = ? WHERE dataset_id = ?',
              fd.operator_name, fd.zone, fd.restore_epoch, fd.revision, fd.dataset_id)
          }
          datasetsInfo.push({ datasetId: fd.dataset_id, before: before ?? null, after: { restoreEpoch: fd.restore_epoch, revision: fd.revision } })
          changed = true
        }
        const own = pv.action === 'restore'
        for (const w of p.write) {
          const code = String(w.bundle.person.public_code)
          const current = dumpBundle(store, code)
          if (current) { beforePersons.push(current); deleteBundle(store, code) } else addedPersons.push(code)
          insertBundle(store, {
            ...w.bundle,
            documents: w.bundle.documents.map((d) => {
              const { archive_path: _a, ...rest } = d
              return { ...rest, storage_path: storagePathFor(d, own), source: own ? 'local' : 'imported' }
            })
          })
          totals.documents += w.bundle.documents.length
          totals[w.kind === 'deleted' ? 'deleted' : w.kind]++
          changed = true
        }
        for (const a of file.data.audit) {
          if (a.dataset_id === pv.datasetId) insertRow(store, 'audit_event', a as Row, true)
        }
      }

      const outcome: ImportBatchSummary['outcome'] = restoreId ? 'restored' : changed ? 'applied' : 'no_changes'
      store.run(
        `INSERT INTO import_batch (id, imported_at, file_hash, datasets, counts, added_ids, before_snapshot, outcome)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        batchId, store.nowIso, file.fileHash, JSON.stringify(datasetsInfo), JSON.stringify(totals),
        JSON.stringify({ persons: addedPersons, datasets: addedDatasets }), JSON.stringify({ persons: beforePersons }), outcome
      )
      store.audit(store.requireLocalDataset(), restoreId ? 'import.restore' : 'import.apply', 'import_batch', batchId, null,
        { fileHash: file.fileHash, outcome, counts: totals })
      return { id: batchId, importedAt: store.nowIso, fileHash: file.fileHash, outcome, counts: totals }
    })
  }

  list(): ImportBatchSummary[] {
    return this.store.all<{ id: string; imported_at: string; file_hash: string; outcome: string; counts: string }>(
      'SELECT id, imported_at, file_hash, outcome, counts FROM import_batch ORDER BY imported_at DESC, rowid DESC'
    ).map((r) => ({
      id: r.id, importedAt: r.imported_at, fileHash: r.file_hash,
      outcome: r.outcome as ImportBatchSummary['outcome'], counts: JSON.parse(r.counts) as ImportBatchSummary['counts']
    }))
  }

  /** Annulla l'ultimo import applicato: le schede proprie non vengono mai toccate. */
  undoLast(): ImportBatchSummary {
    const { store } = this
    return store.transaction(() => {
      const last = store.get<{ id: string; datasets: string; added_ids: string; before_snapshot: string }>(
        "SELECT id, datasets, added_ids, before_snapshot FROM import_batch WHERE outcome = 'applied' ORDER BY imported_at DESC, rowid DESC LIMIT 1")
      if (!last) throw new NotFoundError('Import da annullare')
      const added = JSON.parse(last.added_ids) as { persons: string[]; datasets: string[] }
      const before = JSON.parse(last.before_snapshot) as { persons: Bundle[] }
      const datasets = JSON.parse(last.datasets) as { datasetId: string; before: { operator_name: string; zone: string; restore_epoch: number; revision: number } | null }[]
      for (const code of added.persons) deleteBundle(store, code)
      for (const b of before.persons) { deleteBundle(store, String(b.person.public_code)); insertBundle(store, b) }
      for (const d of datasets) {
        if (!d.before) { if (added.datasets.includes(d.datasetId)) store.run('DELETE FROM dataset WHERE dataset_id = ?', d.datasetId) }
        else store.run('UPDATE dataset SET operator_name = ?, zone = ?, restore_epoch = ?, revision = ? WHERE dataset_id = ?',
          d.before.operator_name, d.before.zone, d.before.restore_epoch, d.before.revision, d.datasetId)
      }
      store.run("UPDATE import_batch SET outcome = 'undone' WHERE id = ?", last.id)
      store.audit(store.requireLocalDataset(), 'import.undo', 'import_batch', last.id)
      return this.list().find((b) => b.id === last.id) as ImportBatchSummary
    })
  }
}
