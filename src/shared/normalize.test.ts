import { describe, expect, it } from 'vitest'
import { ageOn, computeBmi, nameKey, normalizeText } from './normalize'

describe('normalize', () => {
  it('toglie accenti, maiuscole e spazi doppi', () => {
    expect(normalizeText('  Niccolò   d\u2019Angelo ')).toBe('NICCOLO D ANGELO')
    expect(nameKey('Rossi', 'Mário')).toBe('ROSSI|MARIO')
  })

  it('calcola l’età sulle date di calendario', () => {
    expect(ageOn('1950-03-10', '2026-03-09')).toBe(75)
    expect(ageOn('1950-03-10', '2026-03-10')).toBe(76)
    expect(ageOn('2000-02-29', '2026-02-28')).toBe(25)
  })

  it('calcola il BMI con un decimale', () => {
    expect(computeBmi(80, 180)).toBe(24.7)
    expect(computeBmi(null, 180)).toBeNull()
  })
})
