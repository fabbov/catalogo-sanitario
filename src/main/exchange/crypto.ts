import { createCipheriv, createDecipheriv, randomBytes, scrypt as scryptCb, type ScryptOptions } from 'node:crypto'

export const MIN_PASSWORD_LENGTH = 12

const MAGIC = Buffer.from('GPEXPORT')
const FORMAT_VERSION = 1
const SALT_LEN = 16
const NONCE_LEN = 12
const TAG_LEN = 16
// MAGIC(8) | versione(1) | log2(N)(1) | r(1) | p(1) | salt(16) | nonce(12)
const HEADER_LEN = MAGIC.length + 4 + SALT_LEN + NONCE_LEN
const MAX_LOG2_N = 18

export interface KdfParams { log2N: number; r: number; p: number }
export const DEFAULT_KDF: KdfParams = { log2N: 17, r: 8, p: 1 }

/** Messaggio unico per password errata, file alterato o troncato: non rivela quale dei casi si è verificato. */
export class ExportDecryptError extends Error {
  constructor(message = 'Password errata oppure file danneggiato o alterato.') { super(message); this.name = 'ExportDecryptError' }
}
export class ExportFormatError extends Error {
  constructor(message: string) { super(message); this.name = 'ExportFormatError' }
}

function deriveKey(password: string, salt: Buffer, kdf: KdfParams): Promise<Buffer> {
  const options: ScryptOptions = { N: 2 ** kdf.log2N, r: kdf.r, p: kdf.p, maxmem: 2 ** kdf.log2N * kdf.r * 256 }
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize('NFKC'), salt, 32, options, (err, key) => (err ? reject(err) : resolve(key)))
  })
}

/** Cifra l'intero archivio: l'intestazione (parametri KDF, salt, nonce) è autenticata come AAD. */
export async function encryptArchive(plain: Buffer, password: string, kdf: KdfParams = DEFAULT_KDF): Promise<Buffer> {
  const salt = randomBytes(SALT_LEN)
  const nonce = randomBytes(NONCE_LEN)
  const header = Buffer.concat([MAGIC, Buffer.from([FORMAT_VERSION, kdf.log2N, kdf.r, kdf.p]), salt, nonce])
  const key = await deriveKey(password, salt, kdf)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(header)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([header, body, cipher.getAuthTag()])
}

export async function decryptArchive(file: Buffer, password: string): Promise<Buffer> {
  if (file.length < HEADER_LEN + TAG_LEN || !file.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new ExportFormatError('Il file non è un export dell’applicazione.')
  }
  const version = file[MAGIC.length] as number
  if (version !== FORMAT_VERSION) throw new ExportFormatError('Versione del formato di cifratura non riconosciuta: aggiorna l’applicazione.')
  const kdf: KdfParams = { log2N: file[MAGIC.length + 1] as number, r: file[MAGIC.length + 2] as number, p: file[MAGIC.length + 3] as number }
  if (kdf.log2N < 14 || kdf.log2N > MAX_LOG2_N || kdf.r !== 8 || kdf.p < 1 || kdf.p > 4) {
    throw new ExportFormatError('Parametri di cifratura non validi.')
  }
  const header = file.subarray(0, HEADER_LEN)
  const salt = header.subarray(MAGIC.length + 4, MAGIC.length + 4 + SALT_LEN)
  const nonce = header.subarray(HEADER_LEN - NONCE_LEN)
  const key = await deriveKey(password, salt, kdf)
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, nonce)
    decipher.setAAD(header)
    decipher.setAuthTag(file.subarray(file.length - TAG_LEN))
    return Buffer.concat([decipher.update(file.subarray(HEADER_LEN, file.length - TAG_LEN)), decipher.final()])
  } catch {
    throw new ExportDecryptError()
  }
}
