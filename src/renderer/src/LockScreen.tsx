import { useState, type FormEvent } from 'react'
import { describeError } from './common'

export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const r = await window.api.unlock(pin)
    setPin('')
    if (r.ok) return onUnlocked()
    setError(describeError(r.error))
  }

  return (
    <div className="content">
      <form className="card block lock-card" onSubmit={(e) => void submit(e)}>
        <h1>App bloccata</h1>
        <p>Inserisci il PIN per continuare.</p>
        {error && <div className="alert alert-error">{error}</div>}
        <label className="field-inline">PIN
          <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
        <button className="button button-primary" type="submit" disabled={!pin}>Sblocca</button>
      </form>
    </div>
  )
}
