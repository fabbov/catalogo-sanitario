import { describe, expect, it } from 'vitest'
import { resolveDataDir } from './paths'

describe('resolveDataDir', () => {
  it('Windows: usa LOCALAPPDATA e mai APPDATA', () => {
    const dir = resolveDataDir('win32', { LOCALAPPDATA: 'C:\\Users\\op\\AppData\\Local', APPDATA: 'Z:\\roaming' }, 'C:\\Users\\op')
    expect(dir).toBe('C:\\Users\\op\\AppData\\Local\\GiornatePrevenzione')
  })

  it('Windows: senza LOCALAPPDATA ricade su AppData\\Local', () => {
    expect(resolveDataDir('win32', {}, 'C:\\Users\\op')).toBe('C:\\Users\\op\\AppData\\Local\\GiornatePrevenzione')
  })

  it('macOS: Application Support', () => {
    expect(resolveDataDir('darwin', {}, '/Users/op')).toBe('/Users/op/Library/Application Support/GiornatePrevenzione')
  })
})
