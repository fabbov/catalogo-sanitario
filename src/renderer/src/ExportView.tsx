import { useState, type FormEvent } from 'react'
import { describeError } from './common'

export function ExportView({ onBack }: { onBack: () => void }) {
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setDone(null)
    setBusy(true)
    const r = await window.api.exportArchive({ password, passwordConfirm })
    setBusy(false)
    if (!r.ok) return setError(describeError(r.error))
    if (!r.data.saved) return setDone('Export annullato: nessun file creato.')
    setPassword('')
    setPasswordConfirm('')
    const c = r.data.counts
    setDone(`Export creato: ${r.data.filename} (${c.persons} persone, ${c.assessments} valutazioni, ${c.consents} consensi, ${c.documents} documenti).`)
  }

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link" onClick={onBack}>← Elenco persone</button>
          <h1>Esporta archivio</h1>
          <p>Crea un file cifrato con tutte le schede (proprie e importate), utilizzabile per lo scambio con l’altro operatore e come backup.</p>
        </div>
      </div>
      <div className="alert alert-warn">
        Senza la password il file non è recuperabile: l’app non la salva. Comunicala all’altro operatore su un canale diverso da quello del file.
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {done && <div className="alert alert-ok">{done}</div>}
      <form className="card block" onSubmit={(e) => void submit(e)}>
        <label className="field-inline">Password (almeno 12 caratteri)
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field-inline">Ripeti la password
          <input type="password" autoComplete="new-password" value={passwordConfirm} onChange={(e) => setPasswordConfirm(e.target.value)} />
        </label>
        <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Cifratura in corso…' : 'Crea export'}</button>
      </form>
    </>
  )
}
