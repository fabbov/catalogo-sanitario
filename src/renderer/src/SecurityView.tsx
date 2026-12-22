import { useEffect, useState, type FormEvent } from 'react'
import type { LockState } from '@shared/api'
import { describeError } from './common'

export function SecurityView({ onBack, onLocked }: { onBack: () => void; onLocked: () => void }) {
  const api = window.api
  const [state, setState] = useState<LockState | null>(null)
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [current, setCurrent] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const load = async () => { const r = await api.getLockState(); if (r.ok) setState(r.data) }
  useEffect(() => { void load() }, [])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setError(null); setDone(null)
    if (pin !== pin2) return setError('I due PIN non coincidono.')
    const r = await api.setPin({ pin, ...(state?.pinSet ? { currentPin: current } : {}) })
    if (!r.ok) return setError(describeError(r.error))
    setPin(''); setPin2(''); setCurrent('')
    setDone('PIN impostato.')
    await load()
  }

  const remove = async () => {
    setError(null); setDone(null)
    const r = await api.removePin(current)
    if (!r.ok) return setError(describeError(r.error))
    setCurrent('')
    setDone('PIN rimosso: l’app non si blocca più.')
    await load()
  }

  const lockNow = async () => {
    await api.lockNow()
    onLocked()
  }

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link" onClick={onBack}>← Elenco persone</button>
          <h1>Blocco con PIN</h1>
          <p>Il PIN blocca l’interfaccia dopo {state?.idleMinutes || 20} minuti di inattività. Non protegge i file sul disco: attiva anche BitLocker (Windows) o FileVault (macOS).</p>
        </div>
        {state?.pinSet && <button className="button button-primary" onClick={() => void lockNow()}>Blocca ora</button>}
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {done && <div className="alert alert-ok">{done}</div>}
      <form className="card block" onSubmit={(e) => void save(e)}>
        <h2>{state?.pinSet ? 'Cambia PIN' : 'Imposta PIN'}</h2>
        {state?.pinSet && (
          <label className="field-inline">PIN attuale
            <input type="password" inputMode="numeric" autoComplete="off" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </label>
        )}
        <label className="field-inline">Nuovo PIN (6–12 cifre)
          <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
        <label className="field-inline">Ripeti il PIN
          <input type="password" inputMode="numeric" autoComplete="off" value={pin2} onChange={(e) => setPin2(e.target.value)} />
        </label>
        <div className="row-actions">
          <button className="button button-primary" type="submit">Salva PIN</button>
          {state?.pinSet && <button className="button button-danger" type="button" onClick={() => void remove()}>Rimuovi PIN</button>}
        </div>
      </form>
    </>
  )
}
