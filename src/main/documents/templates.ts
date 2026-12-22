import type { TaskRecord } from '@shared/types'
import { TASK_CATEGORIES } from '@shared/rules/ruleset'

export const TEMPLATE_VERSION = 'raccomandazioni-1'

export function escapeHtml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export const formatItDate = (iso: string): string => iso.slice(0, 10).split('-').reverse().join('/')

/** Nome file ASCII: gli accenti restano nel contenuto dei documenti, non nei nomi dei file. */
export function safeFileName(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'persona'
}

export interface RecommendationGroup { category: string; items: { title: string; text: string }[] }

/** Raccomandazioni aperte per categoria, con il testo personalizzato dove presente (RF-RC-04). */
export function groupOpenTasks(tasks: TaskRecord[]): RecommendationGroup[] {
  const order = (c: string) => {
    const i = (TASK_CATEGORIES as readonly string[]).indexOf(c)
    return i === -1 ? TASK_CATEGORIES.length : i
  }
  const groups = new Map<string, RecommendationGroup>()
  for (const t of tasks) {
    if (t.status === 'completed') continue
    const text = (t.recommendationOverride || t.recommendationDefault || '').trim()
    if (!text) continue
    const g = groups.get(t.category) ?? { category: t.category, items: [] }
    g.items.push({ title: t.title, text })
    groups.set(t.category, g)
  }
  return [...groups.values()].sort((a, b) => order(a.category) - order(b.category))
}

export interface PdfInput {
  personName: string
  personCode: string
  assessmentDate: string
  groups: RecommendationGroup[]
  generatedAt: string
  operatorName: string
  fontCss: string
}

/** Modello HTML A4 delle raccomandazioni; il PDF si ottiene stampandolo (vedi `PdfRenderer`). */
export function buildRecommendationsHtml(i: PdfInput): string {
  let n = 0
  const body = i.groups.length === 0
    ? '<p>Nessuna raccomandazione aperta.</p>'
    : i.groups.map((g) => `
      <section>
        <h2>${escapeHtml(g.category)}</h2>
        <ol start="${n + 1}">${g.items.map((it) => { n++; return `<li><strong>${escapeHtml(it.title)}</strong><br>${escapeHtml(it.text)}</li>` }).join('')}</ol>
      </section>`).join('')
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><title>Raccomandazioni per la prevenzione</title>
<style>
${i.fontCss}
@page { size: A4; margin: 18mm 16mm 20mm; }
body { font-family: 'Inter', sans-serif; font-size: 11pt; color: #1c2b36; line-height: 1.45; }
header { border-top: 3px solid #167b77; padding-top: 8px; margin-bottom: 18px; }
.brand { color: #167b77; font-weight: 700; font-size: 9pt; letter-spacing: .08em; text-transform: uppercase; }
h1 { font-size: 20pt; margin: 6px 0 10px; }
.meta { display: flex; justify-content: space-between; color: #5d6b73; font-size: 9.5pt; border-bottom: 1px solid #d9e2de; padding-bottom: 8px; }
h2 { font-size: 12pt; color: #167b77; border-bottom: 1px solid #d9e2de; padding-bottom: 4px; margin: 20px 0 8px; break-after: avoid; }
ol { padding-left: 22px; margin: 0; }
li { margin-bottom: 10px; break-inside: avoid; }
footer.note { margin-top: 26px; font-size: 8.5pt; color: #5d6b73; }
</style></head><body>
<header>
  <div class="brand">Giornate della prevenzione</div>
  <h1>Raccomandazioni per la prevenzione</h1>
  <div class="meta"><span>Persona: ${escapeHtml(i.personName)}</span><span>Valutazione del ${formatItDate(i.assessmentDate)}</span></div>
</header>
${body}
<footer class="note">
  Promemoria operativo da verificare con il medico di medicina generale: non è una diagnosi.
  Prodotto dall’app locale del pilota il ${formatItDate(i.generatedAt)} · operatore ${escapeHtml(i.operatorName)} · ID ${escapeHtml(i.personCode.slice(0, 8))} · modello ${TEMPLATE_VERSION}.
</footer>
</body></html>`
}

export function buildEmailBody(assessmentDate: string, groups: RecommendationGroup[]): string {
  const text = groups.length === 0
    ? 'Nessuna raccomandazione aperta.'
    : groups.map((g) => `${g.category}\n${g.items.map((it) => `- ${it.text}`).join('\n')}`).join('\n\n')
  return `Buongiorno,\n\nin allegato trova le raccomandazioni della valutazione del ${formatItDate(assessmentDate)} e il volantino per l’igiene orale.\n\n${text}\n\nCordiali saluti`
}

export interface EmlAttachment { filename: string; contentType: string; bytes: Buffer }

const b64 = (buf: Buffer): string => (buf.toString('base64').match(/.{1,76}/g) ?? []).join('\r\n')

export const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/

/** Bozza `.eml` MIME (non inviata: l'operatore la apre nel proprio programma di posta). */
export function buildEml(i: { to: string; subject: string; body: string; attachments: EmlAttachment[]; boundary: string }): string {
  if (!EMAIL_RE.test(i.to)) throw new Error('L’indirizzo e-mail della persona di riferimento non è valido.')
  const part = (a: EmlAttachment) =>
    `--${i.boundary}\r\nContent-Type: ${a.contentType}; name="${a.filename}"\r\nContent-Transfer-Encoding: base64\r\n` +
    `Content-Disposition: attachment; filename="${a.filename}"\r\n\r\n${b64(a.bytes)}\r\n`
  return (
    `To: ${i.to}\r\nSubject: =?UTF-8?B?${Buffer.from(i.subject).toString('base64')}?=\r\nX-Unsent: 1\r\nMIME-Version: 1.0\r\n` +
    `Content-Type: multipart/mixed; boundary="${i.boundary}"\r\n\r\n` +
    `--${i.boundary}\r\nContent-Type: text/plain; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(Buffer.from(i.body))}\r\n` +
    i.attachments.map(part).join('') +
    `--${i.boundary}--\r\n`
  )
}
