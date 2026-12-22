import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'

export const PIN_RE = /^\d{6,12}$/
export const DEFAULT_IDLE_MS = 20 * 60 * 1000
const MAX_FAILS_BEFORE_DELAY = 5
const BASE_DELAY_MS = 5_000
const MAX_DELAY_MS = 5 * 60 * 1000

export class LockedError extends Error {
  constructor() { super('L’app è bloccata: inserisci il PIN.'); this.name = 'LockedError' }
}
export class PinError extends Error {
  constructor(message: string) { super(message); this.name = 'PinError' }
}

interface Stored { salt: string; hash: string }
export interface LockState { pinSet: boolean; locked: boolean; idleMinutes: number }

const hashPin = (pin: string, salt: Buffer): Buffer => scryptSync(pin, salt, 32, { N: 2 ** 14, r: 8, p: 1 })

/**
 * Blocco dell'interfaccia: conserva solo hash + salt del PIN. Non protegge i file sul disco (spec §13).
 * Lo stato di blocco vive nel processo principale, che rifiuta le operazioni finché è bloccato.
 */
export class LockService {
  private locked: boolean
  private lastActivity: number
  private fails = 0
  private blockedUntil = 0

  constructor(
    private readonly file: string,
    private readonly now: () => number = Date.now,
    private readonly idleMs: number = DEFAULT_IDLE_MS
  ) {
    this.lastActivity = now()
    this.locked = this.read() !== null
  }

  private read(): Stored | null {
    if (!existsSync(this.file)) return null
    try { return JSON.parse(readFileSync(this.file, 'utf8')) as Stored } catch { return null }
  }

  private write(s: Stored | null): void {
    if (!s) { if (existsSync(this.file)) unlinkSync(this.file); return }
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(s), { mode: 0o600 })
    renameSync(tmp, this.file)
  }

  private matches(pin: string): boolean {
    const s = this.read()
    if (!s) return false
    const expected = Buffer.from(s.hash, 'hex')
    const got = hashPin(pin, Buffer.from(s.salt, 'hex'))
    return expected.length === got.length && timingSafeEqual(expected, got)
  }

  private checkThrottle(): void {
    const wait = this.blockedUntil - this.now()
    if (wait > 0) throw new PinError(`Troppi tentativi: riprova tra ${Math.ceil(wait / 1000)} secondi.`)
  }

  private verify(pin: string): void {
    this.checkThrottle()
    if (this.matches(pin)) { this.fails = 0; return }
    this.fails++
    if (this.fails >= MAX_FAILS_BEFORE_DELAY) {
      this.blockedUntil = this.now() + Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (this.fails - MAX_FAILS_BEFORE_DELAY))
    }
    throw new PinError('PIN non corretto.')
  }

  state(): LockState {
    return { pinSet: this.read() !== null, locked: this.isLocked(), idleMinutes: Math.round(this.idleMs / 60000) }
  }

  isLocked(): boolean {
    if (this.read() === null) return false
    if (!this.locked && this.now() - this.lastActivity > this.idleMs) this.locked = true
    return this.locked
  }

  /** Registra attività dell'operatore; non sblocca. */
  touch(): void {
    if (!this.isLocked()) this.lastActivity = this.now()
  }

  lockNow(): void {
    if (this.read()) this.locked = true
  }

  unlock(pin: string): void {
    this.verify(pin)
    this.locked = false
    this.lastActivity = this.now()
  }

  setPin(pin: string, currentPin?: string): void {
    if (!PIN_RE.test(pin)) throw new PinError('Il PIN deve contenere da 6 a 12 cifre.')
    if (this.read()) this.verify(currentPin ?? '')
    const salt = randomBytes(16)
    this.write({ salt: salt.toString('hex'), hash: hashPin(pin, salt).toString('hex') })
    this.locked = false
    this.lastActivity = this.now()
  }

  removePin(currentPin: string): void {
    if (!this.read()) return
    this.verify(currentPin)
    this.write(null)
    this.locked = false
  }
}
