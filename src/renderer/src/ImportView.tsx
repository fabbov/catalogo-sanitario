import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { ImportBatchSummary, ImportPreview } from '@shared/types'
import { describeError } from './common'

const ACTION_LABELS: Record<string, string> = {
  local: 'Le tue schede: non cambiano', new: 'Nuova installazione (sola lettura)', newer: 'Versione più recente: aggiorna',
  same: 'Stessa versione: nessuna modifica', older: 'Versione più vecchia: ignorata', restore: 'Ripristino: schede modificabili'
}
const OUTCOME_LABELS: Record<string, string> = { applied: 'Applicato', no_changes: 'Nessuna modifica', undone: 'Annullato', restored: 'Ripristino' }

export function ImportView({ onBack }: { onBack: () => void }) {
  const api = window.api
  const [password, setPassword] = useState('')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [restoreId, setRestoreId] = useState('')
  const [history, setHistory] = useState<ImportBatchSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const loadHistory = useCallback(async () => {
    const r = await api.listImports()
    if (r.ok) setHistory(r.data)
  }, [api])
  useEffect(() => { void loadHistory() }, [loadHistory])

  const choose = async (e: FormEvent) => {
    e.preventDefault()
    setError(null); setDone(null); setPreview(null); setBusy(true)
    const r = await api.previewImport({ password })
    setBusy(false)
    if (!r.ok) return setError(describeError(r.error))
    if (!r.data) return setDone('Operazione annullata: nessun file selezionato.')
    setPassword('')
    setRestoreId('')
    setPreview(r.data)
  }

  const apply = async () => {
    if (!preview) return
    if (restoreId && !window.confirm('Il ripristino sostituisce l’identità di questa installazione con quella scelta. Il vecchio PC non andrà più usato con lo stesso archivio. Procedere?')) return
    setError(null); setBusy(true)
    const r = await api.applyImport({ token: preview.token, ...(restoreId ? { restoreDatasetId: restoreId } : {}) })
    setBusy(false)
    if (!r.ok) return setError(describeError(r.error))
    setPreview(null)
    const c = r.data.counts
    setDone(r.data.outcome === 'no_changes' ? 'Nessuna modifica: il file era già stato importato o non contiene novità.' : `Import completato: ${c.new} nuove, ${c.updated} aggiornate, ${c.deleted} cancellate.`)
    await loadHistory()
  }

  const cancel = async () => {
    if (preview) await api.discardImport(preview.token)
    setPreview(null)
  }

  const undo = async () => {
    if (!window.confirm('Annullare l’ultimo import? Le schede aggiunte spariscono e le versioni sostituite tornano come prima. Le tue schede non cambiano.')) return
    setError(null); setDone(null)
    const r = await api.undoLastImport()
    if (!r.ok) return setError(describeError(r.error))
    setDone('Ultimo import annullato.')
    await loadHistory()
  }

  const lastApplied = history.find((h) => h.outcome === 'applied')
  const name = (code: string) => preview?.datasets.find((d) => d.datasetId === code)

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link" onClick={() => { void cancel(); onBack() }}>← Elenco persone</button>
          <h1>Importa archivio</h1>
          <p>Leggi un file <code>.gpexport</code> dell’altro operatore (o un backup). Prima vedi l’anteprima, poi confermi.</p>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {done && <div className="alert alert-ok">{done}</div>}

      {!preview && (
        <form className="card block" onSubmit={(e) => void choose(e)}>
          <label className="field-inline">Password del file
            <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button className="button button-primary" type="submit" disabled={busy || !password}>{busy ? 'Lettura in corso…' : 'Scegli file e mostra anteprima'}</button>
        </form>
      )}

      {preview && (
        <section className="card block">
          <h2>Anteprima</h2>
          <p className="hint">Esportato da {preview.exportedBy} il {preview.exportedAt.slice(0, 10)} · regole {preview.ruleSetVersion} · app {preview.appVersion}</p>
          <table className="table">
            <thead><tr><th>Installazione</th><th>Esito</th><th>Nuove</th><th>Aggiornate</th><th>Invariate</th><th>Cancellate</th></tr></thead>
            <tbody>
              {preview.datasets.map((d) => (
                <tr key={d.datasetId}>
                  <td>{d.operatorName} ({d.zone})</td>
                  <td>{ACTION_LABELS[d.action]}</td>
                  <td>{d.persons.new}</td><td>{d.persons.updated}</td><td>{d.persons.unchanged}</td><td>{d.persons.deleted}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {preview.warnings.map((w) => <div key={w} className="alert alert-warn">{w}</div>)}
          {preview.duplicates.length > 0 && (
            <div className="alert alert-warn">
              Possibili duplicati tra installazioni diverse (le schede restano separate; verificate tra operatori):
              <ul>
                {preview.duplicates.map((d) => (
                  <li key={`${d.incoming.publicCode}${d.existing.publicCode}`}>
                    {d.incoming.name} ↔ {d.existing.name} ({d.reason === 'codice_fiscale' ? 'stesso codice fiscale' : 'stesso nome e data di nascita'})
                  </li>
                ))}
              </ul>
            </div>
          )}
          {preview.canRestore && (
            <label className="field-inline">Ripristino da backup (installazione vuota): riprendi le schede di
              <select value={restoreId} onChange={(e) => setRestoreId(e.target.value)}>
                <option value="">Nessuno: importa come sola lettura</option>
                {preview.datasets.map((d) => <option key={d.datasetId} value={d.datasetId}>{name(d.datasetId)?.operatorName} ({d.zone})</option>)}
              </select>
            </label>
          )}
          <div className="row-actions">
            <button className="button button-primary" disabled={busy || (!preview.hasChanges && !restoreId)} onClick={() => void apply()}>Conferma import</button>
            <button className="button button-quiet" onClick={() => void cancel()}>Annulla</button>
          </div>
        </section>
      )}

      <section className="card block">
        <h2>Import precedenti</h2>
        {history.length === 0 ? <div className="empty">Nessun import.</div> : (
          <table className="table">
            <thead><tr><th>Data</th><th>Esito</th><th>Nuove</th><th>Aggiornate</th><th>Cancellate</th><th>Impronta file</th></tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{h.importedAt.slice(0, 16).replace('T', ' ')}</td><td>{OUTCOME_LABELS[h.outcome]}</td>
                  <td>{h.counts.new}</td><td>{h.counts.updated}</td><td>{h.counts.deleted}</td>
                  <td className="code" title={h.fileHash}>{h.fileHash.slice(0, 12)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {lastApplied && <button className="button button-danger button-small" onClick={() => void undo()}>Annulla ultimo import</button>}
      </section>
    </>
  )
}
