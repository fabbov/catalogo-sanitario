import { useCallback, useEffect, useState } from 'react'
import type { AssessmentSummary, ConsentRecord, DocumentRecord, PersonRecord } from '@shared/types'
import { ageOn } from '@shared/normalize'
import { describeError, formatDate, todayIso } from './common'
import { SEX_LABELS } from './labels'

const CONSENT_VERSION = 'informativa-v1'
const RECIPIENT_LABELS = { person: 'La persona', caregiver: 'Caregiver / persona di riferimento', legal_rep: 'Amministratore di sostegno / tutore' } as const
const DOC_LABELS: Record<string, string> = { recommendations_pdf: 'PDF raccomandazioni', eml: 'Bozza e-mail', privacy_signed_pdf: 'Informativa firmata' }
const CONSENT_LABELS: Record<string, string> = { given: 'Presa visione registrata', revoked: 'Revocata', missing: 'Non registrata' }

export function PersonSheet({ personCode, operatorName, onBack, onEdit, onOpenAssessment }: {
  personCode: string
  operatorName: string
  onBack: () => void
  onEdit: (p: PersonRecord) => void
  onOpenAssessment: (p: PersonRecord, assessmentId: string | null) => void
}) {
  const api = window.api
  const [person, setPerson] = useState<PersonRecord | null>(null)
  const [assessments, setAssessments] = useState<AssessmentSummary[]>([])
  const [consents, setConsents] = useState<ConsentRecord[]>([])
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [recipient, setRecipient] = useState<keyof typeof RECIPIENT_LABELS>('person')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [p, a, c, d] = await Promise.all([api.getPerson(personCode), api.listAssessments(personCode), api.listConsents(personCode), api.listPersonDocuments(personCode)])
    if (!p.ok) return setError(describeError(p.error))
    setPerson(p.data)
    if (a.ok) setAssessments(a.data)
    if (c.ok) setConsents(c.data)
    if (d.ok) setDocuments(d.data)
  }, [api, personCode])

  useEffect(() => { void load() }, [load])

  if (!person) return error ? <div className="alert alert-error">{error}</div> : null

  const consent = consents[0]
  const consentStatus = consent?.status ?? 'missing'

  const recordConsent = async (status: 'given' | 'revoked') => {
    const r = await api.recordConsent({
      personCode, consentType: 'privacy_informativa', consentVersion: CONSENT_VERSION, status,
      signedAt: status === 'given' ? new Date().toISOString() : null, collectedBy: operatorName
    })
    if (!r.ok) setError(describeError(r.error))
    await load()
  }

  const run = async (fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: Parameters<typeof describeError>[0] }>, done?: string) => {
    setError(null)
    setNotice(null)
    const r = await fn()
    if (!r.ok) setError(describeError(r.error))
    else if (done) setNotice(done)
    await load()
  }

  const removeAssessment = async (a: AssessmentSummary) => {
    if (!window.confirm(`Eliminare la valutazione del ${formatDate(a.assessmentDate)}? L’eliminazione è logica e tracciata.`)) return
    const r = await api.deleteAssessment(a.id)
    if (!r.ok) setError(describeError(r.error))
    await load()
  }

  const age = person.birthDate ? `${ageOn(person.birthDate, todayIso())} anni` : person.declaredAge !== null ? `${person.declaredAge} anni (dichiarata)` : '—'

  return (
    <>
      <div className="page-head">
        <div>
          <button className="link" onClick={onBack}>← Elenco persone</button>
          <h1>{person.lastName} {person.firstName}</h1>
          <p>
            <span className="code">{person.publicCode}</span>{' '}
            <span className={`status ${person.readOnly ? 's-readonly' : 's-own'}`}>{person.readOnly ? 'Sola lettura' : 'Modificabile'}</span>
          </p>
        </div>
        {!person.readOnly && (
          <div className="row-actions">
            <button className="button button-quiet" onClick={() => onEdit(person)}>Modifica anagrafica</button>
            <button className="button button-primary" onClick={() => onOpenAssessment(person, null)}>Nuova valutazione</button>
          </div>
        )}
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}
      {consentStatus !== 'given' && <div className="alert alert-warn">Informativa privacy non registrata: i documenti si possono comunque generare.</div>}

      <section className="card block">
        <h2>Anagrafica</h2>
        <dl className="facts">
          <div><dt>Età</dt><dd>{age}</dd></div>
          <div><dt>Data di nascita</dt><dd>{formatDate(person.birthDate)}</dd></div>
          <div><dt>Sesso ai fini dei percorsi</dt><dd>{SEX_LABELS[person.sexForPathways]}</dd></div>
          <div><dt>Quartiere</dt><dd>{person.area ?? '—'}</dd></div>
          <div><dt>MMG</dt><dd>{person.mmg ?? '—'}</dd></div>
          <div><dt>Persona di riferimento</dt><dd>{person.referencePerson ?? '—'}{person.relationship ? ` (${person.relationship})` : ''}</dd></div>
          <div><dt>E-mail di riferimento</dt><dd>{person.referenceEmail ?? '—'}</dd></div>
        </dl>
      </section>

      <section className="card block">
        <h2>Informativa privacy</h2>
        <p>
          <span className={`status ${consentStatus === 'given' ? 's-own' : 's-readonly'}`}>{CONSENT_LABELS[consentStatus]}</span>
          {consent?.signedAt && <span className="hint"> · {formatDate(consent.signedAt.slice(0, 10))} · {consent.collectedBy}</span>}
        </p>
        {!person.readOnly && (
          <div className="row-actions">
            {consentStatus !== 'given' && <button className="button button-quiet button-small" onClick={() => void recordConsent('given')}>Registra presa visione</button>}
            {consentStatus === 'given' && <button className="button button-quiet button-small" onClick={() => void run(() => api.storePrivacyPdf(personCode), 'PDF firmato archiviato.')}>Archivia PDF firmato</button>}
            {consentStatus === 'given' && <button className="button button-danger button-small" onClick={() => void recordConsent('revoked')}>Registra revoca</button>}
          </div>
        )}
      </section>

      <section className="card block">
        <h2>Valutazioni</h2>
        <label className="field-inline">Destinatario dei documenti{' '}
          <select value={recipient} onChange={(e) => setRecipient(e.target.value as keyof typeof RECIPIENT_LABELS)}>
            {Object.entries(RECIPIENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {assessments.length === 0 ? (
          <div className="empty">Nessuna valutazione.</div>
        ) : (
          <table className="table">
            <thead><tr><th>Data</th><th>Regole</th><th>Ultima modifica</th><th /></tr></thead>
            <tbody>
              {assessments.map((a) => (
                <tr key={a.id}>
                  <td>{formatDate(a.assessmentDate)}</td>
                  <td className="code">{a.ruleSetVersion}</td>
                  <td>{formatDate(a.updatedAt.slice(0, 10))}</td>
                  <td>
                    <div className="row-actions">
                      <button className="button button-quiet button-small" onClick={() => onOpenAssessment(person, a.id)}>
                        {a.readOnly ? 'Apri' : 'Apri / modifica'}
                      </button>
                      <button className="button button-quiet button-small" onClick={() => void run(() => api.generateRecommendationsPdf({ assessmentId: a.id, recipient }), 'PDF generato.')}>Genera PDF</button>
                      <button className="button button-quiet button-small" onClick={() => void run(() => api.generateEmailDraft({ assessmentId: a.id, recipient }), 'Bozza e-mail generata.')}>Bozza e-mail</button>
                      {!a.readOnly && <button className="button button-danger button-small" onClick={() => void removeAssessment(a)}>Elimina</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card block">
        <h2>Documenti</h2>
        {documents.length === 0 ? (
          <div className="empty">Nessun documento.</div>
        ) : (
          <table className="table">
            <thead><tr><th>Tipo</th><th>File</th><th>Data</th><th>SHA-256</th><th>Dimensione</th><th /></tr></thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id}>
                  <td>{DOC_LABELS[d.type] ?? d.type}</td>
                  <td>{d.filename}</td>
                  <td>{formatDate(d.generatedAt.slice(0, 10))}</td>
                  <td className="code" title={d.sha256}>{d.sha256.slice(0, 12)}…</td>
                  <td>{Math.ceil(d.sizeBytes / 1024)} KB</td>
                  <td>
                    <div className="row-actions">
                      <button className="button button-quiet button-small" onClick={() => void run(() => api.openDocument(d.id))}>Apri</button>
                      <button className="button button-quiet button-small" onClick={() => void run(() => api.saveDocumentAs(d.id))}>Salva con nome</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  )
}
