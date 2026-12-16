/** Interview sessions, transcript segments, consent and usage persistence. */
import type { DatabaseSync } from 'node:sqlite'
import type { QuestionAnalysis, Speaker } from '@shared/transcript'

export interface InterviewRow {
  id: number
  kind: 'live' | 'mock'
  job_profile_id: number | null
  title: string | null
  started_at: string
  ended_at: string | null
  status: string
  transcription_model: string | null
  summary_json: string | null
}

export interface SegmentRow {
  id: number
  session_id: number
  speaker: Speaker
  text: string
  start_ms: number | null
  end_ms: number | null
  is_question: number
  turn_key: string | null
  source: string | null
  latency_ms: number | null
  question_json: string | null
  created_at: string
}

export interface UsageTotals {
  provider: string
  model: string
  unit: string
  quantity: number
}

export class InterviewRepo {
  constructor(private readonly db: DatabaseSync) {}

  create(input: { kind: 'live' | 'mock'; jobProfileId: number | null; title: string | null; model: string | null }): number {
    const r = this.db
      .prepare("INSERT INTO interview_sessions (kind, job_profile_id, title, status, transcription_model) VALUES (?, ?, ?, 'active', ?)")
      .run(input.kind, input.jobProfileId, input.title, input.model)
    return Number(r.lastInsertRowid)
  }

  setStatus(id: number, status: 'active' | 'paused' | 'ended'): void {
    if (status === 'ended') this.db.prepare("UPDATE interview_sessions SET status = 'ended', ended_at = datetime('now') WHERE id = ?").run(id)
    else this.db.prepare('UPDATE interview_sessions SET status = ? WHERE id = ?').run(status, id)
  }

  setSummary(id: number, summary: unknown): void {
    this.db.prepare('UPDATE interview_sessions SET summary_json = ? WHERE id = ?').run(JSON.stringify(summary), id)
  }

  /** Mark sessions left 'active' by a crash as ended. */
  closeDangling(): void {
    this.db.prepare("UPDATE interview_sessions SET status = 'ended', ended_at = COALESCE(ended_at, datetime('now')) WHERE status != 'ended'").run()
  }

  logConsent(sessionId: number, participants: boolean, employer: boolean, statement: string): void {
    this.db
      .prepare('INSERT INTO consent_log (session_id, participants_consented, employer_permitted, statement) VALUES (?, ?, ?, ?)')
      .run(sessionId, participants ? 1 : 0, employer ? 1 : 0, statement)
  }

  /** Idempotent per (session, turn_key): returns the existing id on duplicates. */
  setSpeaker(segmentId: number, speaker: Speaker): void {
    this.db.prepare('UPDATE transcript_segments SET speaker = ? WHERE id = ?').run(speaker, segmentId)
  }

  addSegment(s: {
    sessionId: number
    speaker: Speaker
    source: string
    turnKey: string
    text: string
    startMs: number
    endMs: number
    latencyMs: number | null
    question: QuestionAnalysis | undefined
  }): number {
    const existing = this.db
      .prepare('SELECT id FROM transcript_segments WHERE session_id = ? AND turn_key = ?')
      .get(s.sessionId, s.turnKey) as { id: number } | undefined
    if (existing) return existing.id
    const r = this.db
      .prepare(
        `INSERT INTO transcript_segments (session_id, speaker, source, turn_key, text, start_ms, end_ms, latency_ms, is_question, question_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        s.sessionId,
        s.speaker,
        s.source,
        s.turnKey,
        s.text,
        s.startMs,
        s.endMs,
        s.latencyMs,
        s.question?.isQuestion ? 1 : 0,
        s.question ? JSON.stringify(s.question) : null
      )
    return Number(r.lastInsertRowid)
  }

  createAnswer(a: { sessionId: number | null; segmentId: number | null; question: string; mode: string; category: string; model: string }): number {
    const r = this.db
      .prepare("INSERT INTO answers (session_id, segment_id, question, mode, category, model, status) VALUES (?, ?, ?, ?, ?, ?, 'streaming')")
      .run(a.sessionId, a.segmentId, a.question, a.mode, a.category, a.model)
    return Number(r.lastInsertRowid)
  }

  finishAnswer(
    id: number,
    f: { status: 'complete' | 'cancelled' | 'error'; answer: string; inputTokens?: number; outputTokens?: number; firstTokenMs?: number; totalMs?: number; evidence?: unknown; error?: string; segmentId?: number | null; question?: string }
  ): void {
    this.db
      .prepare(
        `UPDATE answers SET status=?, answer=?, input_tokens=?, output_tokens=?, first_token_ms=?, total_ms=?, evidence_json=?, error=?,
         segment_id=COALESCE(?, segment_id), question=COALESCE(?, question) WHERE id=?`
      )
      .run(
        f.status,
        f.answer,
        f.inputTokens ?? null,
        f.outputTokens ?? null,
        f.firstTokenMs ?? null,
        f.totalMs ?? null,
        f.evidence ? JSON.stringify(f.evidence) : null,
        f.error ?? null,
        f.segmentId ?? null,
        f.question ?? null,
        id
      )
  }

  answers(sessionId: number): Record<string, unknown>[] {
    return this.db.prepare('SELECT * FROM answers WHERE session_id = ? ORDER BY id').all(sessionId) as Record<string, unknown>[]
  }

  latencyStats(sessionId?: number): { transcriptionMs: number | null; firstTokenMs: number | null; totalMs: number | null; n: number } {
    const where = sessionId ? 'WHERE session_id = ?' : ''
    const args = sessionId ? [sessionId] : []
    const t = this.db.prepare(`SELECT AVG(latency_ms) AS v FROM transcript_segments ${where ? where + ' AND' : 'WHERE'} latency_ms IS NOT NULL`).get(...args) as { v: number | null }
    const a = this.db
      .prepare(`SELECT AVG(first_token_ms) AS f, AVG(total_ms) AS t, COUNT(*) AS n FROM answers ${where ? where + " AND" : 'WHERE'} status = 'complete'`)
      .get(...args) as { f: number | null; t: number | null; n: number }
    const r = (v: number | null) => (v === null ? null : Math.round(v))
    return { transcriptionMs: r(t.v), firstTokenMs: r(a.f), totalMs: r(a.t), n: a.n }
  }

  get(id: number): InterviewRow | undefined {
    return this.db.prepare('SELECT * FROM interview_sessions WHERE id = ?').get(id) as InterviewRow | undefined
  }

  list(limit = 200): (InterviewRow & { segment_count: number; question_count: number; answer_count: number })[] {
    return this.db
      .prepare(
        `SELECT s.*,
           (SELECT COUNT(*) FROM transcript_segments t WHERE t.session_id = s.id) AS segment_count,
           (SELECT COUNT(*) FROM transcript_segments t WHERE t.session_id = s.id AND t.is_question = 1) AS question_count,
           (SELECT COUNT(*) FROM answers a WHERE a.session_id = s.id) AS answer_count
         FROM interview_sessions s ORDER BY s.id DESC LIMIT ?`
      )
      .all(limit) as never
  }

  segments(sessionId: number): SegmentRow[] {
    return this.db
      .prepare('SELECT * FROM transcript_segments WHERE session_id = ? ORDER BY COALESCE(start_ms, 0), id')
      .all(sessionId) as unknown as SegmentRow[]
  }

  delete(id: number): void {
    this.db.prepare('DELETE FROM interview_sessions WHERE id = ?').run(id)
  }

  deleteAll(): void {
    this.db.exec('DELETE FROM answers; DELETE FROM transcript_segments; DELETE FROM consent_log; DELETE FROM interview_sessions; DELETE FROM usage_log;')
  }

  /** Delete transcripts of ended sessions older than `days`. */
  purgeOlderThan(days: number): number {
    const r = this.db
      .prepare("DELETE FROM interview_sessions WHERE status = 'ended' AND started_at < datetime('now', ?)")
      .run(`-${Math.floor(days)} days`)
    return Number(r.changes)
  }

  logUsage(u: { sessionId: number | null; provider: 'deepgram' | 'anthropic'; model: string; quantity: number; unit: string; detail?: string }): void {
    if (u.quantity <= 0) return
    this.db
      .prepare('INSERT INTO usage_log (session_id, provider, model, quantity, unit, detail) VALUES (?, ?, ?, ?, ?, ?)')
      .run(u.sessionId, u.provider, u.model, u.quantity, u.unit, u.detail ?? null)
  }

  usageTotals(sinceDays = 30): UsageTotals[] {
    return this.db
      .prepare(
        `SELECT provider, model, unit, SUM(quantity) AS quantity FROM usage_log
         WHERE created_at >= datetime('now', ?) GROUP BY provider, model, unit ORDER BY provider, model`
      )
      .all(`-${Math.floor(sinceDays)} days`) as unknown as UsageTotals[]
  }
}
