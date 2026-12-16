/**
 * API key storage. Keys are encrypted with Electron safeStorage (on macOS the
 * encryption key lives in the login Keychain) and only ciphertext touches disk.
 * Plaintext is available to the main process via getSecret() and is never sent
 * to the renderer.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { SecretProvider, SecretsStatus } from '@shared/ipc'

/** Subset of Electron's safeStorage async API (the sync API is deprecated in Electron 45). */
export interface Cipher {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(plain: string): Promise<Buffer>
  decryptStringAsync(cipher: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}

const PROVIDERS: SecretProvider[] = ['deepgram', 'anthropic']

export class SecretStore {
  constructor(
    private readonly file: string,
    private readonly cipher: Cipher
  ) {}

  private read(): Partial<Record<SecretProvider, string>> {
    if (!existsSync(this.file)) return {}
    try {
      return JSON.parse(readFileSync(this.file, 'utf8'))
    } catch {
      return {}
    }
  }

  private write(data: Partial<Record<SecretProvider, string>>): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 })
    renameSync(tmp, this.file)
  }

  async status(): Promise<SecretsStatus> {
    const data = this.read()
    const configured = Object.fromEntries(PROVIDERS.map((p) => [p, Boolean(data[p])])) as Record<
      SecretProvider,
      boolean
    >
    return { encryptionAvailable: await this.cipher.isAsyncEncryptionAvailable(), configured }
  }

  async set(provider: SecretProvider, value: string): Promise<SecretsStatus> {
    if (!(await this.cipher.isAsyncEncryptionAvailable())) {
      // Refuse rather than fall back to plaintext.
      throw new Error('Secure storage is unavailable; API key was not saved.')
    }
    const enc = await this.cipher.encryptStringAsync(value.trim())
    const data = this.read()
    data[provider] = enc.toString('base64')
    this.write(data)
    return this.status()
  }

  async clear(provider: SecretProvider): Promise<SecretsStatus> {
    const data = this.read()
    delete data[provider]
    this.write(data)
    return this.status()
  }

  /** Main-process only. Never expose through IPC. */
  async get(provider: SecretProvider): Promise<string | null> {
    const enc = this.read()[provider]
    if (!enc) return null
    try {
      const { result, shouldReEncrypt } = await this.cipher.decryptStringAsync(Buffer.from(enc, 'base64'))
      if (shouldReEncrypt) await this.set(provider, result)
      return result
    } catch {
      return null
    }
  }
}
