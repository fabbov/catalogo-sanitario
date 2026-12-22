/** Normalizza un nome per il confronto dei duplicati: maiuscolo, senza accenti, spazi ridotti. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function nameKey(lastName: string, firstName: string): string {
  return `${normalizeText(lastName)}|${normalizeText(firstName)}`
}

/** Età in anni compiuti alla data di riferimento, su date di calendario (nessun 365,25). */
export function ageOn(birthDate: string, refDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number]
  const [ry, rm, rd] = refDate.split('-').map(Number) as [number, number, number]
  let age = ry - by
  if (rm < bm || (rm === bm && rd < bd)) age -= 1
  return age
}

/** BMI con un decimale; null se mancano peso o altezza. */
export function computeBmi(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm) return null
  const m = heightCm / 100
  return Math.round((weightKg / (m * m)) * 10) / 10
}
