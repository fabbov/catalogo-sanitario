import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { LockState } from '@shared/api'
import type { LocalDataset, PersonRecord } from '@shared/types'
import { ageOn } from '@shared/normalize'
import { AssessmentForm } from './AssessmentForm'
import { ExportView } from './ExportView'
import { LockScreen } from './LockScreen'
import { SecurityView } from './SecurityView'
import { ImportView } from './ImportView'
import { PersonForm } from './PersonForm'
import { PersonSheet } from './PersonSheet'
import { describeError, todayIso as today } from './common'

const useApi = () => window.api

export function App() {
  const api = useApi()
  const [dataset, setDataset] = useState<LocalDataset | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const [lock, setLock] = useState<LockState | null>(null)

  const refreshLock = useCallback(async () => {
    const r = await api.getLockState()
    if (r.ok) setLock(r.data)
  }, [api])

  // Il blocco è deciso dal processo principale: la UI lo interroga e segnala l'attività (al massimo ogni 30 s).
  useEffect(() => {
    void refreshLock()
    const poll = setInterval(() => void refreshLock(), 10_000)
    let last = 0
    const onActivity = () => {
      const t = Date.now()
      if (t - last > 30_000) { last = t; void api.touch() }
    }
    window.addEventListener('pointerdown', onActivity)
    window.addEventListener('keydown', onActivity)
    return () => {
      clearInterval(poll)
      window.removeEventListener('pointerdown', onActivity)
      window.removeEventListener('keydown', onActivity)
    }
  }, [api, refreshLock])

  useEffect(() => {
    void api.getDataset().then((r) => (r.ok ? setDataset(r.data) : setError(describeError(r.error))))
  }, [api])

  if (lock?.locked) return <LockScreen onUnlocked={() => void refreshLock()} />
  if (error) return <div className="content"><div className="alert alert-error">{error}</div></div>
  if (dataset === undefined) return null
  if (dataset === null) return <Setup onDone={setDataset} />

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">+</div>
          <div>
            <div className="brand-name">Giornate della prevenzione</div>
            <div className="brand-sub">App locale · pilota</div>
          </div>
        </div>
        <div className="side-bottom">
          <strong>{dataset.operatorName}</strong>
          {dataset.zone}
          <div className="code" style={{ marginTop: 6 }}>archivio {dataset.datasetId.slice(0, 8)} · v{dataset.revision}</div>
        </div>
      </aside>
      <main className="content">
        <Persons operatorName={dataset.operatorName} onLocked={() => void refreshLock()} />
      </main>
    </div>
  )
}

function Setup({ onDone }: { onDone: (d: LocalDataset) => void }) {
  const api = useApi()
  const [operatorName, setOperatorName] = useState('')
  const [zone, setZone] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const r = await api.initDataset({ operatorName, zone })
    if (r.ok) onDone(r.data)
    else setError(describeError(r.error))
  }

  return (
    <form className="card setup" onSubmit={submit}>
      <div className="eyebrow">Primo avvio</div>
      <h1>Configura questa installazione</h1>
      <p style={{ color: 'var(--muted)' }}>
        Operatore e zona identificano le schede create su questo PC. Non si possono cambiare in seguito.
      </p>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="fields">
        <div className="field">
          <label htmlFor="op">Nome operatore</label>
          <input id="op" value={operatorName} onChange={(e) => setOperatorName(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="zone">Zona</label>
          <input id="zone" value={zone} onChange={(e) => setZone(e.target.value)} required />
        </div>
      </div>
      <div className="form-actions">
        <button className="button button-primary" type="submit">Inizia</button>
      </div>
    </form>
  )
}

type View =
  | { name: 'list' }
  | { name: 'new' }
  | { name: 'export' }
  | { name: 'import' }
  | { name: 'security' }
  | { name: 'sheet'; code: string }
  | { name: 'edit'; person: PersonRecord }
  | { name: 'assessment'; person: PersonRecord; assessmentId: string | null }

function Persons({ operatorName, onLocked }: { operatorName: string; onLocked: () => void }) {
  const api = window.api
  const [view, setView] = useState<View>({ name: 'list' })
  const [persons, setPersons] = useState<PersonRecord[]>([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await api.listPersons(search || undefined)
    if (r.ok) setPersons(r.data)
    else setError(describeError(r.error))
  }, [api, search])

  useEffect(() => { void load() }, [load])

  const remove = async (p: PersonRecord) => {
    if (!window.confirm(`Eliminare ${p.firstName} ${p.lastName}? L'eliminazione è logica e tracciata.`)) return
    const r = await api.deletePerson(p.publicCode)
    if (!r.ok) setError(describeError(r.error))
    await load()
  }

  const toList = () => { setView({ name: 'list' }); void load() }

  if (view.name === 'new') {
    return <PersonForm onCancel={toList} onSaved={(p) => setView({ name: 'sheet', code: p.publicCode })} />
  }
  if (view.name === 'security') return <SecurityView onBack={toList} onLocked={onLocked} />
  if (view.name === 'import') return <ImportView onBack={toList} />
  if (view.name === 'export') return <ExportView onBack={toList} />
  if (view.name === 'edit') {
    return <PersonForm person={view.person} onCancel={() => setView({ name: 'sheet', code: view.person.publicCode })}
      onSaved={(p) => setView({ name: 'sheet', code: p.publicCode })} />
  }
  if (view.name === 'sheet') {
    return (
      <PersonSheet personCode={view.code} operatorName={operatorName} onBack={toList}
        onEdit={(p) => setView({ name: 'edit', person: p })}
        onOpenAssessment={(p, assessmentId) => setView({ name: 'assessment', person: p, assessmentId })} />
    )
  }
  if (view.name === 'assessment') {
    return (
      <AssessmentForm person={view.person} assessmentId={view.assessmentId} operatorName={operatorName}
        onClose={() => setView({ name: 'sheet', code: view.person.publicCode })} />
    )
  }

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Persone</div>
          <h1>Elenco persone</h1>
          <p>Le schede dell’altra installazione sono in sola lettura.</p>
        </div>
        <div className="row-actions">
          <button className="button button-quiet" onClick={() => setView({ name: 'security' })}>Blocco PIN</button>
          <button className="button button-quiet" onClick={() => setView({ name: 'import' })}>Importa archivio</button>
          <button className="button button-quiet" onClick={() => setView({ name: 'export' })}>Esporta archivio</button>
          <button className="button button-primary" onClick={() => setView({ name: 'new' })}>Nuova persona</button>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="toolbar">
        <input placeholder="Cerca per nome, cognome o ID" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="card">
        {persons.length === 0 ? (
          <div className="empty">Nessuna persona.</div>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Cognome e nome</th><th>Età</th><th>Quartiere</th><th>Ultima valutazione</th><th>ID</th><th>Scheda</th><th /></tr>
            </thead>
            <tbody>
              {persons.map((p) => (
                <tr key={p.publicCode}>
                  <td><button className="link" onClick={() => setView({ name: 'sheet', code: p.publicCode })}>{p.lastName} {p.firstName}</button></td>
                  <td>{p.birthDate ? ageOn(p.birthDate, today()) : p.declaredAge !== null ? `${p.declaredAge} (dich.)` : '—'}</td>
                  <td>{p.area ?? '—'}</td>
                  <td>{p.lastAssessmentDate ? p.lastAssessmentDate.split('-').reverse().join('/') : '—'}</td>
                  <td className="code">{p.publicCode.slice(0, 8)}</td>
                  <td>
                    <span className={`status ${p.readOnly ? 's-readonly' : 's-own'}`}>
                      {p.readOnly ? 'Sola lettura' : 'Modificabile'}
                    </span>
                  </td>
                  <td>
                    {!p.readOnly && (
                      <button className="button button-danger button-small" onClick={() => void remove(p)}>Elimina</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
