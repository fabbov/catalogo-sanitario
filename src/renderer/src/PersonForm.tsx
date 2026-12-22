import { useState, type FormEvent } from 'react'
import { AREAS, LEGAL_REP_TYPES, SEXES } from '@shared/domain'
import type { PersonInput } from '@shared/schemas'
import type { PersonRecord } from '@shared/types'
import { describeError } from './common'
import { SEX_LABELS } from './labels'

const LEGAL_LABELS: Record<string, string> = {
  NOT_INDICATED: 'Non indicato', ADS: 'Amministratore di sostegno', TUTORE: 'Tutore', NO: 'No'
}

export function PersonForm({ person, onCancel, onSaved }: {
  person?: PersonRecord
  onCancel: () => void
  onSaved: (p: PersonRecord) => void
}) {
  const api = window.api
  const [f, setF] = useState({
    firstName: person?.firstName ?? '', lastName: person?.lastName ?? '',
    birthDate: person?.birthDate ?? '', declaredAge: person?.declaredAge?.toString() ?? '',
    area: person?.area ?? '', sexForPathways: person?.sexForPathways ?? 'NOT_INDICATED',
    referencePerson: person?.referencePerson ?? '', relationship: person?.relationship ?? '',
    referenceEmail: person?.referenceEmail ?? '', mmg: person?.mmg ?? '',
    legalRepType: person?.legalRepType ?? 'NOT_INDICATED', legalRepName: person?.legalRepName ?? ''
  })
  const [error, setError] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const save = async (confirmDuplicate: boolean) => {
    const input: PersonInput = {
      firstName: f.firstName, lastName: f.lastName,
      birthDate: f.birthDate || null,
      declaredAge: f.declaredAge === '' ? null : Number(f.declaredAge),
      area: (f.area || null) as (typeof AREAS)[number] | null,
      sexForPathways: f.sexForPathways as (typeof SEXES)[number],
      referencePerson: f.referencePerson, relationship: f.relationship,
      referenceEmail: f.referenceEmail, mmg: f.mmg,
      legalRepType: f.legalRepType as (typeof LEGAL_REP_TYPES)[number],
      legalRepName: f.legalRepName,
      codiceFiscale: person?.codiceFiscale ?? null
    }
    const r = person
      ? await api.updatePerson(person.publicCode, input, confirmDuplicate)
      : await api.createPerson(input, confirmDuplicate)
    if (r.ok) return onSaved(r.data)
    if (r.error.name === 'PossibleDuplicateError') {
      setDuplicate(true)
      setError(null)
    } else {
      setDuplicate(false)
      setError(describeError(r.error))
    }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); void save(false) }

  return (
    <form className="card" onSubmit={submit}>
      <div className="eyebrow">{person ? 'Modifica persona' : 'Nuova persona'}</div>
      <h1>Anagrafica</h1>
      <p style={{ color: 'var(--muted)' }}>Il codice fiscale non viene richiesto: l’ID è generato dall’app.</p>
      {error && <div className="alert alert-error">{error}</div>}
      {duplicate && (
        <div className="alert alert-warn">
          Esiste già una persona con stesso nome, cognome e data di nascita (o età).
          <div className="form-actions" style={{ marginTop: 8 }}>
            <button type="button" className="button button-quiet button-small" onClick={() => setDuplicate(false)}>Controlla</button>
            <button type="button" className="button button-primary button-small" onClick={() => void save(true)}>Salva comunque</button>
          </div>
        </div>
      )}
      <div className="fields">
        <div className="field"><label htmlFor="fn">Nome *</label><input id="fn" value={f.firstName} onChange={set('firstName')} required /></div>
        <div className="field"><label htmlFor="ln">Cognome *</label><input id="ln" value={f.lastName} onChange={set('lastName')} required /></div>
        <div className="field">
          <label htmlFor="area">Quartiere</label>
          <select id="area" value={f.area} onChange={set('area')}>
            <option value="">—</option>
            {AREAS.map((a) => <option key={a}>{a}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="bd">Data di nascita</label><input id="bd" type="date" value={f.birthDate} onChange={set('birthDate')} /></div>
        <div className="field"><label htmlFor="age">oppure età dichiarata</label><input id="age" type="number" min={0} max={120} value={f.declaredAge} onChange={set('declaredAge')} /></div>
        <div className="field">
          <label htmlFor="sex">Sesso ai fini dei percorsi</label>
          <select id="sex" value={f.sexForPathways} onChange={set('sexForPathways')}>
            {SEXES.map((s) => <option key={s} value={s}>{SEX_LABELS[s]}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="mmg">MMG</label><input id="mmg" value={f.mmg} onChange={set('mmg')} /></div>
        <div className="field"><label htmlFor="rp">Persona di riferimento</label><input id="rp" value={f.referencePerson} onChange={set('referencePerson')} /></div>
        <div className="field"><label htmlFor="rel">Chi è / ruolo o relazione</label><input id="rel" value={f.relationship} onChange={set('relationship')} /></div>
        <div className="field wide"><label htmlFor="em">E-mail della persona di riferimento</label><input id="em" type="email" value={f.referenceEmail} onChange={set('referenceEmail')} /></div>
        <div className="field">
          <label htmlFor="lr">Amministratore di sostegno o tutore</label>
          <select id="lr" value={f.legalRepType} onChange={set('legalRepType')}>
            {LEGAL_REP_TYPES.map((t) => <option key={t} value={t}>{LEGAL_LABELS[t]}</option>)}
          </select>
        </div>
        <div className="field wide"><label htmlFor="lrn">Nome e cognome</label><input id="lrn" value={f.legalRepName} onChange={set('legalRepName')} /></div>
      </div>
      <div className="form-actions">
        <button type="button" className="button button-quiet" onClick={onCancel}>Annulla</button>
        <button type="submit" className="button button-primary">Salva</button>
      </div>
    </form>
  )
}
