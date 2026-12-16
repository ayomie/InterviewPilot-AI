/**
 * Local SQLite storage using Node's built-in node:sqlite (no native addon).
 * Migrations are append-only: never edit a shipped migration, add a new one.
 */
import { DatabaseSync } from 'node:sqlite'
import { DEFAULT_SETTINGS, SettingsSchema, type SettingKey, type Settings } from '@shared/ipc'

export const MIGRATIONS: string[] = [
  /* 1: initial schema */ `
  CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    full_name TEXT, headline TEXT, summary TEXT, location TEXT,
    skills_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE cv_documents (
    id INTEGER PRIMARY KEY,
    file_name TEXT NOT NULL, mime_type TEXT NOT NULL,
    extracted_text TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE experiences (
    id INTEGER PRIMARY KEY,
    company TEXT NOT NULL, title TEXT NOT NULL,
    start_date TEXT, end_date TEXT, location TEXT,
    description TEXT NOT NULL DEFAULT '',
    achievements_json TEXT NOT NULL DEFAULT '[]',
    technologies_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE projects (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL, role TEXT,
    description TEXT NOT NULL DEFAULT '',
    outcomes_json TEXT NOT NULL DEFAULT '[]',
    technologies_json TEXT NOT NULL DEFAULT '[]',
    url TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE job_profiles (
    id INTEGER PRIMARY KEY,
    company TEXT NOT NULL, title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE interview_sessions (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('live', 'mock')),
    job_profile_id INTEGER REFERENCES job_profiles(id) ON DELETE SET NULL,
    title TEXT,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    ended_at TEXT
  );
  CREATE TABLE transcript_segments (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
    speaker TEXT NOT NULL CHECK (speaker IN ('interviewer', 'me')),
    text TEXT NOT NULL,
    start_ms INTEGER, end_ms INTEGER,
    is_question INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_segments_session ON transcript_segments(session_id);
  CREATE TABLE answers (
    id INTEGER PRIMARY KEY,
    session_id INTEGER REFERENCES interview_sessions(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('talking_points', 'detailed', 'star', 'technical')),
    answer TEXT NOT NULL,
    model TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE consent_log (
    id INTEGER PRIMARY KEY,
    session_id INTEGER REFERENCES interview_sessions(id) ON DELETE SET NULL,
    participants_consented INTEGER NOT NULL,
    employer_permitted INTEGER NOT NULL,
    statement TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
  );
  `,
  /* 2: transcription + AI bookkeeping */ `
  ALTER TABLE interview_sessions ADD COLUMN status TEXT NOT NULL DEFAULT 'ended';
  ALTER TABLE interview_sessions ADD COLUMN transcription_model TEXT;
  ALTER TABLE interview_sessions ADD COLUMN summary_json TEXT;
  ALTER TABLE transcript_segments ADD COLUMN turn_key TEXT;
  ALTER TABLE transcript_segments ADD COLUMN source TEXT;
  ALTER TABLE transcript_segments ADD COLUMN latency_ms INTEGER;
  ALTER TABLE transcript_segments ADD COLUMN question_json TEXT;
  CREATE UNIQUE INDEX idx_segments_turn ON transcript_segments(session_id, turn_key);
  DROP TABLE answers;
  CREATE TABLE answers (
    id INTEGER PRIMARY KEY,
    session_id INTEGER REFERENCES interview_sessions(id) ON DELETE CASCADE,
    segment_id INTEGER REFERENCES transcript_segments(id) ON DELETE SET NULL,
    question TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('talking_points', 'concise', 'detailed', 'star', 'technical', 'scenario')),
    category TEXT,
    answer TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'complete' CHECK (status IN ('streaming', 'complete', 'cancelled', 'error')),
    model TEXT,
    input_tokens INTEGER, output_tokens INTEGER,
    first_token_ms INTEGER, total_ms INTEGER,
    evidence_json TEXT,
    error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_answers_session ON answers(session_id);
  CREATE TABLE usage_log (
    id INTEGER PRIMARY KEY,
    session_id INTEGER REFERENCES interview_sessions(id) ON DELETE SET NULL,
    provider TEXT NOT NULL CHECK (provider IN ('deepgram', 'anthropic')),
    model TEXT NOT NULL,
    quantity REAL NOT NULL,
    unit TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
  /* 3: knowledge base */ `
  DROP TABLE cv_documents;
  DROP TABLE experiences;
  DROP TABLE projects;
  CREATE TABLE documents (
    id INTEGER PRIMARY KEY,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('cv', 'job_description', 'person_spec', 'evidence', 'other')),
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    extracted_text TEXT NOT NULL,
    is_primary INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX idx_documents_sha ON documents(sha256);
  CREATE TABLE kb_items (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    organisation TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    start_date TEXT NOT NULL DEFAULT '',
    end_date TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    star_json TEXT,
    tags_json TEXT NOT NULL DEFAULT '[]',
    experience_type TEXT NOT NULL DEFAULT 'unspecified' CHECK (experience_type IN ('practical', 'theoretical', 'unspecified')),
    profiles_json TEXT NOT NULL DEFAULT '["general"]',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
    needs_details INTEGER NOT NULL DEFAULT 0,
    source_document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
    job_profile_id INTEGER REFERENCES job_profiles(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_kb_status ON kb_items(status, kind);
  CREATE VIRTUAL TABLE kb_fts USING fts5(
    title, organisation, role, body, tags,
    content = 'kb_items', content_rowid = 'id', tokenize = 'porter unicode61'
  );
  CREATE TRIGGER kb_ai AFTER INSERT ON kb_items BEGIN
    INSERT INTO kb_fts(rowid, title, organisation, role, body, tags)
    VALUES (new.id, new.title, new.organisation, new.role, new.body || ' ' || COALESCE(new.star_json, ''), new.tags_json);
  END;
  CREATE TRIGGER kb_ad AFTER DELETE ON kb_items BEGIN
    INSERT INTO kb_fts(kb_fts, rowid, title, organisation, role, body, tags)
    VALUES ('delete', old.id, old.title, old.organisation, old.role, old.body || ' ' || COALESCE(old.star_json, ''), old.tags_json);
  END;
  CREATE TRIGGER kb_au AFTER UPDATE ON kb_items BEGIN
    INSERT INTO kb_fts(kb_fts, rowid, title, organisation, role, body, tags)
    VALUES ('delete', old.id, old.title, old.organisation, old.role, old.body || ' ' || COALESCE(old.star_json, ''), old.tags_json);
    INSERT INTO kb_fts(rowid, title, organisation, role, body, tags)
    VALUES (new.id, new.title, new.organisation, new.role, new.body || ' ' || COALESCE(new.star_json, ''), new.tags_json);
  END;
  ALTER TABLE job_profiles ADD COLUMN sector TEXT NOT NULL DEFAULT 'technology';
  ALTER TABLE job_profiles ADD COLUMN person_spec TEXT NOT NULL DEFAULT '';
  ALTER TABLE job_profiles ADD COLUMN employer_research TEXT NOT NULL DEFAULT '';
  ALTER TABLE job_profiles ADD COLUMN interview_date TEXT NOT NULL DEFAULT '';
  ALTER TABLE job_profiles ADD COLUMN stage TEXT NOT NULL DEFAULT '';
  `,
  /* 4: project/role details, job metadata */ `
  ALTER TABLE kb_items ADD COLUMN extra_json TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE job_profiles ADD COLUMN location TEXT NOT NULL DEFAULT '';
  ALTER TABLE job_profiles ADD COLUMN band TEXT NOT NULL DEFAULT '';
  ALTER TABLE job_profiles ADD COLUMN deadline TEXT NOT NULL DEFAULT '';
  ALTER TABLE job_profiles ADD COLUMN status TEXT NOT NULL DEFAULT 'preparing';
  DROP TRIGGER kb_ai;
  DROP TRIGGER kb_ad;
  DROP TRIGGER kb_au;
  CREATE TRIGGER kb_ai AFTER INSERT ON kb_items BEGIN
    INSERT INTO kb_fts(rowid, title, organisation, role, body, tags)
    VALUES (new.id, new.title, new.organisation, new.role, new.body || ' ' || COALESCE(new.star_json, '') || ' ' || new.extra_json, new.tags_json);
  END;
  CREATE TRIGGER kb_ad AFTER DELETE ON kb_items BEGIN
    INSERT INTO kb_fts(kb_fts, rowid, title, organisation, role, body, tags)
    VALUES ('delete', old.id, old.title, old.organisation, old.role, old.body || ' ' || COALESCE(old.star_json, '') || ' ' || old.extra_json, old.tags_json);
  END;
  CREATE TRIGGER kb_au AFTER UPDATE ON kb_items BEGIN
    INSERT INTO kb_fts(kb_fts, rowid, title, organisation, role, body, tags)
    VALUES ('delete', old.id, old.title, old.organisation, old.role, old.body || ' ' || COALESCE(old.star_json, '') || ' ' || old.extra_json, old.tags_json);
    INSERT INTO kb_fts(rowid, title, organisation, role, body, tags)
    VALUES (new.id, new.title, new.organisation, new.role, new.body || ' ' || COALESCE(new.star_json, '') || ' ' || new.extra_json, new.tags_json);
  END;
  INSERT INTO kb_fts(kb_fts) VALUES ('delete-all');
  INSERT INTO kb_fts(rowid, title, organisation, role, body, tags)
    SELECT id, title, organisation, role, body || ' ' || COALESCE(star_json, '') || ' ' || extra_json, tags_json FROM kb_items;
  `
]

export class AppDatabase {
  readonly db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    this.migrate()
  }

  get schemaVersion(): number {
    const row = this.db.prepare('PRAGMA user_version').get() as { user_version: number }
    return row.user_version
  }

  private migrate(): void {
    let version = this.schemaVersion
    while (version < MIGRATIONS.length) {
      const sql = MIGRATIONS[version]!
      this.db.exec('BEGIN')
      try {
        this.db.exec(sql)
        this.db.exec(`PRAGMA user_version = ${version + 1}`)
        this.db.exec('COMMIT')
      } catch (e) {
        this.db.exec('ROLLBACK')
        throw e
      }
      version++
    }
  }

  getSettings(): Settings {
    const rows = this.db.prepare('SELECT key, value_json FROM settings').all() as {
      key: string
      value_json: string
    }[]
    const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS }
    for (const r of rows) {
      if (r.key in SettingsSchema.shape) {
        try {
          merged[r.key] = JSON.parse(r.value_json)
        } catch {
          /* ignore corrupt value, default wins */
        }
      }
    }
    const parsed = SettingsSchema.safeParse(merged)
    return parsed.success ? parsed.data : { ...DEFAULT_SETTINGS }
  }

  setSetting<K extends SettingKey>(key: K, value: Settings[K]): Settings {
    SettingsSchema.shape[key].parse(value)
    this.db
      .prepare(
        'INSERT INTO settings (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json'
      )
      .run(key, JSON.stringify(value))
    return this.getSettings()
  }

  tableNames(): string[] {
    return (
      this.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
        .all() as { name: string }[]
    ).map((r) => r.name)
  }

  close(): void {
    this.db.close()
  }
}
