import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]))

describe('nessuna chiamata di rete né log applicativi', () => {
  const sources = walk('src').filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
  const forbidden = [
    /\bfetch\(/, /XMLHttpRequest/, /WebSocket\(/, /net\.request/, /autoUpdater/, /from 'node:(https?|net|dgram|tls)'/,
    /from 'electron'[^\n]*\bnet\b/, /crashReporter/, /console\.(log|info|warn|error|debug)/
  ]
  it.each(forbidden.map((r) => [String(r), r] as const))('sorgenti senza %s', (_n, re) => {
    const hits = sources.filter((f) => re.test(readFileSync(f, 'utf8')))
    expect(hits).toEqual([])
  })
})
