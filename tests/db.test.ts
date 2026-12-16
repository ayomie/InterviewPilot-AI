import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppDatabase, MIGRATIONS } from '../src/main/db'
import { DEFAULT_SETTINGS } from '@shared/ipc'

const tmpDb = () => join(mkdtempSync(join(tmpdir(), 'ip-db-')), 'test.db')

describe('AppDatabase', () => {
  it('creates all tables and is idempotent on reopen', () => {
    const path = tmpDb()
    const a = new AppDatabase(path)
    expect(a.schemaVersion).toBe(MIGRATIONS.length)
    const tables = a.tableNames()
    for (const t of ['profile', 'documents', 'kb_items', 'kb_fts', 'usage_log', 'job_profiles', 'interview_sessions', 'transcript_segments', 'answers', 'consent_log', 'settings']) {
      expect(tables).toContain(t)
    }
    a.close()
    const b = new AppDatabase(path)
    expect(b.schemaVersion).toBe(MIGRATIONS.length)
    b.close()
  })

  it('settings default, persist and validate', () => {
    const path = tmpDb()
    const db = new AppDatabase(path)
    expect(db.getSettings()).toEqual(DEFAULT_SETTINGS)
    db.setSetting('audio.systemSource', 'device')
    db.setSetting('audio.systemDeviceId', 'abc')
    expect(() => db.setSetting('audio.micEnabled', 'nope' as never)).toThrow()
    db.close()
    const again = new AppDatabase(path)
    expect(again.getSettings()['audio.systemSource']).toBe('device')
    expect(again.getSettings()['audio.systemDeviceId']).toBe('abc')
    again.close()
  })

  it('enforces foreign keys', () => {
    const db = new AppDatabase(tmpDb())
    expect(() => db.db.prepare("INSERT INTO transcript_segments (session_id, speaker, text) VALUES (999, 'me', 'hi')").run()).toThrow()
    db.close()
  })
})
