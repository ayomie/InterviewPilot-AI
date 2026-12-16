import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SecretStore, type Cipher } from '../src/main/secrets'

// Reversible fake cipher so tests can prove plaintext never reaches disk.
const fake = (available = true): Cipher => ({
  isAsyncEncryptionAvailable: async () => available,
  encryptStringAsync: async (s) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 0x5a)),
  decryptStringAsync: async (b) => ({ result: Buffer.from([...b].map((x) => x ^ 0x5a)).toString(), shouldReEncrypt: false })
})

const tmpFile = () => join(mkdtempSync(join(tmpdir(), 'ip-secrets-')), 'secrets.json')

describe('SecretStore', () => {
  it('round-trips without writing plaintext', async () => {
    const file = tmpFile()
    const store = new SecretStore(file, fake())
    const key = 'dg_live_SUPERSECRET123'
    expect((await store.set('deepgram', key)).configured).toEqual({ deepgram: true, anthropic: false })
    expect(readFileSync(file, 'utf8')).not.toContain('SUPERSECRET')
    expect(await store.get('deepgram')).toBe(key)
    expect(await new SecretStore(file, fake()).get('deepgram')).toBe(key)
  })
  it('status and clear never return the value', async () => {
    const store = new SecretStore(tmpFile(), fake())
    const s = await store.set('anthropic', 'sk-ant-abcdefgh')
    expect(JSON.stringify(s)).not.toContain('sk-ant')
    expect((await store.clear('anthropic')).configured.anthropic).toBe(false)
    expect(await store.get('anthropic')).toBeNull()
  })
  it('refuses to save when encryption is unavailable', async () => {
    const store = new SecretStore(tmpFile(), fake(false))
    await expect(store.set('deepgram', 'abcdefgh123')).rejects.toThrow(/unavailable/)
    expect(await store.status()).toEqual({ encryptionAvailable: false, configured: { deepgram: false, anthropic: false } })
  })
})
