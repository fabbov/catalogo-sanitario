// Aritmetica su date di calendario (stringhe AAAA-MM-GG), senza fusi orari né divisioni per 365,25.

function parts(d: string): [number, number, number] {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number]
  return [y, m, day]
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Aggiunge mesi; se il giorno non esiste nel mese di arrivo (es. 29 feb) usa l'ultimo giorno del mese. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = parts(date)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return `${pad(ny, 4)}-${pad(nm)}-${pad(Math.min(d, daysInMonth(ny, nm)))}`
}

export const addYears = (date: string, years: number): string => addMonths(date, years * 12)

/** Vero se è trascorso l'intervallo: il giorno dell'anniversario conta già come scaduto. */
export const yearsElapsed = (from: string, to: string, years: number): boolean => to >= addYears(from, years)
export const monthsElapsed = (from: string, to: string, months: number): boolean => to >= addMonths(from, months)
