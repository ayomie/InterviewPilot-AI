/**
 * Knowledge base persistence and retrieval. Only *verified* items are ever
 * retrieved for the AI; retrieval uses SQLite FTS5 (BM25) so the AI receives a
 * small relevant subset, never the whole database.
 */
import type { DatabaseSync } from 'node:sqlite'
import {
  JobProfileInput,
  KbItemInput,
  type DocKind,
  type JobMatch,
  type JobProfile,
  type KbDocument,
  type KbItem,
  type KbItemData,
  type KbKind,
  type KbStatus,
  type ProfileKey,
  type RetrievedEvidence
} from '@shared/kb'
import type { QuestionCategory } from '@shared/transcript'

interface ItemRow {
  id: number
  kind: string
  title: string
  organisation: string
  role: string
  start_date: string
  end_date: string
  body: string
  star_json: string | null
  tags_json: string
  experience_type: string
  profiles_json: string
  status: string
  needs_details: number
  source_document_id: number | null
  job_profile_id: number | null
  extra_json: string
  created_at: string
  updated_at: string
}

const parse = <T>(s: string | null, d: T): T => {
  if (!s) return d
  try {
    return JSON.parse(s) as T
  } catch {
    return d
  }
}

function toItem(r: ItemRow): KbItem {
  return {
    id: r.id,
    kind: r.kind as KbKind,
    title: r.title,
    organisation: r.organisation,
    role: r.role,
    startDate: r.start_date,
    endDate: r.end_date,
    body: r.body,
    star: parse(r.star_json, null),
    tags: parse(r.tags_json, []),
    experienceType: r.experience_type as KbItem['experienceType'],
    profiles: parse(r.profiles_json, ['general']),
    status: r.status as KbStatus,
    needsDetails: r.needs_details === 1,
    sourceDocumentId: r.source_document_id,
    jobProfileId: r.job_profile_id,
    extra: { responsibilities: [], outcomes: [], links: [], category: '', question: '', ...parse(r.extra_json, {}) },
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

const STOPWORDS = new Set(
  'a an and are as at be been but by can could did do does for from had has have how i if in into is it its me my of on or our so tell than that the their them then there these they this to us was we were what when where which who why will with would you your yourself about give example time please walk through describe explain talk bit little more just like okay ok well'.split(
    ' '
  )
)

/** Build a safe FTS5 MATCH expression from free text (quoted prefix terms OR'd). */
export function ftsQuery(text: string): string | null {
  const terms = [
    ...new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9+#.\s-]/g, ' ')
        .split(/\s+/)
        .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
        .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    )
  ].slice(0, 24)
  if (terms.length === 0) return null
  return terms.map((t) => `"${t.replace(/"/g, '')}"*`).join(' OR ')
}

/** Common requirement terms looked for in job descriptions (lower case). */
const COMMON_REQUIREMENTS = [
  'python', 'sql', 'pandas', 'numpy', 'tableau', 'power bi', 'excel', 'machine learning', 'deep learning', 'statistics',
  'data analysis', 'data visualisation', 'data visualization', 'data science', 'ai', 'llm', 'nlp', 'cloud', 'aws', 'azure',
  'google cloud', 'gcp', 'firebase', 'javascript', 'typescript', 'react', 'node', 'java', 'c#', 'git', 'docker', 'kubernetes',
  'api', 'testing', 'agile', 'scrum', 'stakeholder', 'communication', 'leadership', 'teamwork', 'problem solving',
  'ux', 'user research', 'figma', 'accessibility', 'safeguarding', 'patient care', 'care plans', 'gdpr', 'data protection',
  'project management', 'mentoring', 'customer service', 'reporting', 'dashboards', 'etl', 'data quality', 'governance'
]

const CATEGORY_KIND_BOOST: Partial<Record<QuestionCategory, KbKind[]>> = {
  behavioural: ['star_example', 'achievement', 'employment', 'leadership', 'project'],
  situational: ['star_example', 'employment', 'leadership'],
  technical: ['skill', 'project', 'employment', 'qualification'],
  experience: ['employment', 'education', 'project', 'qualification'],
  motivational: ['employer_research', 'prepared_answer', 'achievement'],
  closing: ['employer_research', 'prepared_answer']
}

/** Kinds used when the question has few matching words (e.g. "Tell me about yourself"). */
const GENERAL_FALLBACK: KbKind[] = ['employment', 'project', 'achievement', 'education', 'leadership']
const OVERVIEW_KINDS: KbKind[] = ['employment', 'education', 'project', 'leadership', 'qualification', 'achievement']

/** "Tell me about yourself", "walk me through your CV", "your background" and similar. */
export function isOverviewQuestion(q: string): boolean {
  return /\b(about yourself|introduce yourself|your (professional |career |work )?(background|history|journey|career|experience so far)|walk (me|us) through (your )?(cv|resume|résumé|background|career|experience)|who are you|describe yourself|your cv)\b/i.test(q)
}

export class KnowledgeRepo {
  constructor(private readonly db: DatabaseSync) {}

  /* ---------------- items ---------------- */

  listItems(filter: { kinds?: KbKind[]; status?: KbStatus; search?: string; profile?: ProfileKey } = {}): KbItem[] {
    const where: string[] = []
    const args: (string | number)[] = []
    if (filter.kinds?.length) {
      where.push(`kind IN (${filter.kinds.map(() => '?').join(',')})`)
      args.push(...filter.kinds)
    }
    if (filter.status) {
      where.push('status = ?')
      args.push(filter.status)
    }
    if (filter.profile) {
      where.push('profiles_json LIKE ?')
      args.push(`%"${filter.profile}"%`)
    }
    const q = filter.search ? ftsQuery(filter.search) : null
    if (filter.search && q) {
      where.push('id IN (SELECT rowid FROM kb_fts WHERE kb_fts MATCH ?)')
      args.push(q)
    }
    const sql = `SELECT * FROM kb_items ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY status = 'verified', kind, start_date DESC, id DESC`
    return (this.db.prepare(sql).all(...args) as unknown as ItemRow[]).map(toItem)
  }

  getItem(id: number): KbItem | null {
    const r = this.db.prepare('SELECT * FROM kb_items WHERE id = ?').get(id) as ItemRow | undefined
    return r ? toItem(r) : null
  }

  createItem(input: KbItemInput, opts: { status?: KbStatus; sourceDocumentId?: number | null; needsDetails?: boolean } = {}): KbItem {
    const d = KbItemInput.parse(input)
    const r = this.db
      .prepare(
        `INSERT INTO kb_items (kind, title, organisation, role, start_date, end_date, body, star_json, tags_json, experience_type, profiles_json, status, needs_details, source_document_id, job_profile_id, extra_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.kind,
        d.title,
        d.organisation,
        d.role,
        d.startDate,
        d.endDate,
        d.body,
        d.star ? JSON.stringify(d.star) : null,
        JSON.stringify(d.tags),
        d.experienceType,
        JSON.stringify(d.profiles.length ? d.profiles : ['general']),
        opts.status ?? 'pending',
        opts.needsDetails ? 1 : 0,
        opts.sourceDocumentId ?? null,
        d.jobProfileId,
        JSON.stringify(d.extra)
      )
    return this.getItem(Number(r.lastInsertRowid))!
  }

  /** Editing an item returns it to 'pending' unless the caller verifies in the same step. */
  updateItem(id: number, input: KbItemInput, keepStatus = false): KbItem {
    const d: KbItemData = KbItemInput.parse(input)
    const existing = this.getItem(id)
    if (!existing) throw new Error('Item not found')
    this.db
      .prepare(
        `UPDATE kb_items SET kind=?, title=?, organisation=?, role=?, start_date=?, end_date=?, body=?, star_json=?, tags_json=?, experience_type=?, profiles_json=?, job_profile_id=?, extra_json=?,
         status=?, needs_details=0, updated_at=datetime('now') WHERE id=?`
      )
      .run(
        d.kind,
        d.title,
        d.organisation,
        d.role,
        d.startDate,
        d.endDate,
        d.body,
        d.star ? JSON.stringify(d.star) : null,
        JSON.stringify(d.tags),
        d.experienceType,
        JSON.stringify(d.profiles.length ? d.profiles : ['general']),
        d.jobProfileId,
        JSON.stringify(d.extra),
        keepStatus ? existing.status : 'pending',
        id
      )
    return this.getItem(id)!
  }

  setStatus(id: number, status: KbStatus): KbItem {
    const item = this.getItem(id)
    if (!item) throw new Error('Item not found')
    if (status === 'verified') {
      if (item.kind === 'experience') throw new Error('Choose what kind of item this is before verifying it.')
      if (item.needsDetails) throw new Error('Add your own details to this starter item before verifying it.')
    }
    this.db.prepare("UPDATE kb_items SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id)
    return this.getItem(id)!
  }

  deleteItem(id: number): void {
    this.db.prepare('DELETE FROM kb_items WHERE id = ?').run(id)
  }

  counts(): Record<KbStatus, number> & { byKind: Record<string, number> } {
    const rows = this.db.prepare('SELECT status, kind, COUNT(*) AS n FROM kb_items GROUP BY status, kind').all() as {
      status: KbStatus
      kind: string
      n: number
    }[]
    const out = { pending: 0, verified: 0, rejected: 0, byKind: {} as Record<string, number> }
    for (const r of rows) {
      out[r.status] += r.n
      if (r.status === 'verified') out.byKind[r.kind] = (out.byKind[r.kind] ?? 0) + r.n
    }
    return out
  }

  /**
   * Starter items for the user's known background. They carry names only, are
   * marked `needs_details`, and cannot be verified until the user adds their
   * own details, so nothing here is ever presented to the AI as fact.
   */
  seedStarterItems(seed: { kind: KbKind; title: string; profiles: ProfileKey[]; tags?: string[] }[]): number {
    let n = 0
    const exists = this.db.prepare('SELECT 1 FROM kb_items WHERE lower(title) = lower(?) LIMIT 1')
    for (const s of seed) {
      if (exists.get(s.title)) continue
      this.createItem({ kind: s.kind, title: s.title, profiles: s.profiles, tags: s.tags ?? [] }, { status: 'pending', needsDetails: true })
      n++
    }
    return n
  }

  /* ---------------- retrieval ---------------- */

  retrieve(question: string, opts: { profile: ProfileKey; category: QuestionCategory; limit?: number; jobProfileId?: number | null }): RetrievedEvidence[] {
    const limit = opts.limit ?? 8
    const q = ftsQuery(question)
    let rows: (ItemRow & { rank: number })[] = []
    if (q) {
      rows = this.db
        .prepare(
          `SELECT k.*, bm25(kb_fts, 4.0, 2.0, 2.0, 1.0, 2.0) AS rank
           FROM kb_fts JOIN kb_items k ON k.id = kb_fts.rowid
           WHERE kb_fts MATCH ? AND k.status = 'verified'
             AND (k.job_profile_id IS NULL OR k.job_profile_id = ?)
           ORDER BY rank LIMIT 40`
        )
        .all(q, opts.jobProfileId ?? -1) as never
    }
    const overview = isOverviewQuestion(question)
    const boostKinds = overview ? OVERVIEW_KINDS : (CATEGORY_KIND_BOOST[opts.category] ?? [])
    // Questions with weak word overlap (behavioural, "tell me about yourself") still need the
    // person's roles, projects and education, or the answer wrongly claims there is no evidence.
    const nonSkill = rows.filter((r) => r.kind !== 'skill').length
    if (overview || nonSkill < 3) {
      const kinds = boostKinds.length ? boostKinds : GENERAL_FALLBACK
      const extra = this.db
        .prepare(
          `SELECT k.*, 0 AS rank FROM kb_items k WHERE k.status = 'verified' AND k.kind IN (${kinds.map(() => '?').join(',')})
           AND (k.job_profile_id IS NULL OR k.job_profile_id = ?)
           ORDER BY CASE k.kind ${kinds.map((_, i) => `WHEN ? THEN ${i}`).join(' ')} ELSE 99 END, k.end_date = '' DESC, k.end_date DESC, k.updated_at DESC
           LIMIT ${overview ? limit : 6}`
        )
        .all(...kinds, opts.jobProfileId ?? -1, ...kinds) as never as (ItemRow & { rank: number })[]
      for (const e of extra) if (!rows.some((r) => r.id === e.id)) rows.push({ ...e, rank: overview ? -2 : 1 })
    }
    const scored = rows.map((r) => {
      const item = toItem(r)
      let score = -r.rank // bm25: lower is better
      if (item.profiles.includes(opts.profile)) score += 3
      else if (item.profiles.includes('general')) score += 1
      if (boostKinds.includes(item.kind)) score += 1.5 - boostKinds.indexOf(item.kind) * 0.2
      if (item.experienceType === 'practical') score += 0.5
      return { item, score }
    })
    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, limit).map(({ item, score }) => ({
      id: item.id,
      kind: item.kind,
      title: item.title,
      organisation: item.organisation,
      role: item.role,
      dates: [item.startDate, item.endDate].filter(Boolean).join(' – '),
      experienceType: item.experienceType,
      text: renderItemText(item),
      score: Math.round(score * 100) / 100
    }))
  }

  /** Compact list of verified skills with practical/theoretical flags (always small). */
  verifiedSkills(): { name: string; experienceType: string }[] {
    return (
      this.db
        .prepare("SELECT title, experience_type FROM kb_items WHERE status = 'verified' AND kind = 'skill' ORDER BY title")
        .all() as { title: string; experience_type: string }[]
    ).map((r) => ({ name: r.title, experienceType: r.experience_type }))
  }

  /** Words for Deepgram keyterm prompting: organisations, skills, project names. */
  keyterms(): string[] {
    const rows = this.db
      .prepare(
        "SELECT DISTINCT title FROM kb_items WHERE status != 'rejected' AND kind IN ('skill','project','employment','experience') UNION SELECT DISTINCT organisation FROM kb_items WHERE organisation != '' AND status != 'rejected'"
      )
      .all() as { title: string }[]
    const job = this.activeJobProfile()
    const jobTerms = job ? [job.company, job.title] : []
    return [...new Set([...jobTerms, ...rows.map((r) => r.title)])].filter((t) => t.length >= 2 && t.length <= 40).slice(0, 50)
  }

  /* ---------------- documents ---------------- */

  addDocument(d: { fileName: string; mimeType: string; kind: DocKind; sizeBytes: number; sha256: string; text: string }): KbDocument {
    const dup = this.db.prepare('SELECT id FROM documents WHERE sha256 = ?').get(d.sha256) as { id: number } | undefined
    if (dup) throw new Error('This file has already been uploaded.')
    // The most recently uploaded CV becomes the active one.
    if (d.kind === 'cv') this.db.prepare("UPDATE documents SET is_primary = 0 WHERE kind = 'cv'").run()
    const r = this.db
      .prepare('INSERT INTO documents (file_name, mime_type, kind, size_bytes, sha256, extracted_text, is_primary) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(d.fileName, d.mimeType, d.kind, d.sizeBytes, d.sha256, d.text, d.kind === 'cv' ? 1 : 0)
    return this.getDocument(Number(r.lastInsertRowid))!
  }

  listDocuments(): KbDocument[] {
    return (
      this.db
        .prepare('SELECT id, file_name, mime_type, kind, size_bytes, sha256, length(extracted_text) AS text_length, is_primary, created_at FROM documents ORDER BY id DESC')
        .all() as Record<string, unknown>[]
    ).map(docFromRow)
  }

  getDocument(id: number): KbDocument | null {
    const r = this.db
      .prepare('SELECT id, file_name, mime_type, kind, size_bytes, sha256, length(extracted_text) AS text_length, is_primary, created_at FROM documents WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined
    return r ? docFromRow(r) : null
  }

  documentText(id: number): string {
    const r = this.db.prepare('SELECT extracted_text FROM documents WHERE id = ?').get(id) as { extracted_text: string } | undefined
    return r?.extracted_text ?? ''
  }

  setPrimaryDocument(id: number): void {
    this.db.exec('BEGIN')
    this.db.prepare("UPDATE documents SET is_primary = 0 WHERE kind = 'cv'").run()
    this.db.prepare('UPDATE documents SET is_primary = 1 WHERE id = ?').run(id)
    this.db.exec('COMMIT')
  }

  deleteDocument(id: number, alsoPendingItems: boolean): void {
    if (alsoPendingItems) this.db.prepare("DELETE FROM kb_items WHERE source_document_id = ? AND status = 'pending'").run(id)
    this.db.prepare('DELETE FROM documents WHERE id = ?').run(id)
  }

  /* ---------------- job profiles ---------------- */

  listJobProfiles(): JobProfile[] {
    return (this.db.prepare('SELECT * FROM job_profiles ORDER BY is_active DESC, updated_at DESC').all() as Record<string, unknown>[]).map(jobFromRow)
  }
  getJobProfile(id: number): JobProfile | null {
    const r = this.db.prepare('SELECT * FROM job_profiles WHERE id = ?').get(id) as Record<string, unknown> | undefined
    return r ? jobFromRow(r) : null
  }
  activeJobProfile(): JobProfile | null {
    const r = this.db.prepare('SELECT * FROM job_profiles WHERE is_active = 1 LIMIT 1').get() as Record<string, unknown> | undefined
    return r ? jobFromRow(r) : null
  }
  saveJobProfile(id: number | null, input: JobProfileInput): JobProfile {
    const d = JobProfileInput.parse(input)
    const vals = [d.company, d.title, d.sector, d.description, d.personSpec, d.employerResearch, d.notes, d.interviewDate, d.stage, d.location, d.band, d.deadline, d.status]
    if (id === null) {
      const r = this.db
        .prepare('INSERT INTO job_profiles (company, title, sector, description, person_spec, employer_research, notes, interview_date, stage, location, band, deadline, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(...vals)
      const newId = Number(r.lastInsertRowid)
      if (!this.activeJobProfile()) this.setActiveJobProfile(newId)
      return this.getJobProfile(newId)!
    }
    this.db
      .prepare("UPDATE job_profiles SET company=?, title=?, sector=?, description=?, person_spec=?, employer_research=?, notes=?, interview_date=?, stage=?, location=?, band=?, deadline=?, status=?, updated_at=datetime('now') WHERE id=?")
      .run(...vals, id)
    return this.getJobProfile(id)!
  }
  setActiveJobProfile(id: number | null): void {
    this.db.prepare('UPDATE job_profiles SET is_active = CASE WHEN id = ? THEN 1 ELSE 0 END').run(id ?? -1)
  }
  /**
   * Honest keyword coverage: which requirement terms in the job text have
   * verified evidence behind them. Not a prediction of interview success.
   */
  jobMatch(id: number): JobMatch {
    const job = this.getJobProfile(id)
    if (!job) throw new Error('Job profile not found')
    const text = `${job.title}\n${job.description}\n${job.personSpec}`.toLowerCase()
    const verified = this.listItems({ status: 'verified' })
    const vocab = new Map<string, string[]>()
    const add = (term: string, title: string) => {
      const t = term.trim().toLowerCase()
      if (t.length < 2 || t.length > 40) return
      vocab.set(t, [...new Set([...(vocab.get(t) ?? []), title])])
    }
    for (const it of verified) {
      if (it.kind === 'skill') add(it.title, it.title)
      for (const tag of it.tags) add(tag, it.title)
    }
    const known = [...COMMON_REQUIREMENTS, ...vocab.keys()]
    const keywords = [...new Set(known.filter((k) => new RegExp(`(^|[^a-z0-9+#])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9+#])`).test(text)))]
    const covered: JobMatch['covered'] = []
    const gaps: string[] = []
    for (const k of keywords) {
      const direct = vocab.get(k)
      const viaText = direct ?? verified.filter((it) => `${it.title} ${it.body} ${it.tags.join(' ')}`.toLowerCase().includes(k)).map((it) => it.title)
      if (viaText.length) covered.push({ keyword: k, items: viaText.slice(0, 4) })
      else gaps.push(k)
    }
    return { keywords, covered, gaps, coveragePct: keywords.length ? Math.round((covered.length / keywords.length) * 100) : null }
  }

  deleteJobProfile(id: number): void {
    this.db.prepare('DELETE FROM job_profiles WHERE id = ?').run(id)
  }

  exportAll(): unknown {
    return {
      items: this.listItems(),
      documents: this.listDocuments().map((d) => ({ ...d, text: this.documentText(d.id) })),
      jobProfiles: this.listJobProfiles()
    }
  }

  deleteAll(): void {
    this.db.exec('DELETE FROM kb_items; DELETE FROM documents; DELETE FROM job_profiles;')
  }
}

function docFromRow(r: Record<string, unknown>): KbDocument {
  return {
    id: r['id'] as number,
    fileName: r['file_name'] as string,
    mimeType: r['mime_type'] as string,
    kind: r['kind'] as DocKind,
    sizeBytes: r['size_bytes'] as number,
    sha256: r['sha256'] as string,
    textLength: r['text_length'] as number,
    isPrimary: r['is_primary'] === 1,
    createdAt: r['created_at'] as string
  }
}

function jobFromRow(r: Record<string, unknown>): JobProfile {
  return {
    id: r['id'] as number,
    company: r['company'] as string,
    title: r['title'] as string,
    sector: r['sector'] as JobProfile['sector'],
    description: r['description'] as string,
    personSpec: r['person_spec'] as string,
    employerResearch: r['employer_research'] as string,
    notes: r['notes'] as string,
    interviewDate: r['interview_date'] as string,
    stage: r['stage'] as string,
    location: r['location'] as string,
    band: r['band'] as string,
    deadline: r['deadline'] as string,
    status: r['status'] as JobProfile['status'],
    isActive: r['is_active'] === 1,
    createdAt: r['created_at'] as string,
    updatedAt: r['updated_at'] as string
  }
}

/** Plain-text rendering of one item for the AI context. */
export function renderItemText(i: KbItem): string {
  const lines: string[] = []
  const head = [i.title, i.role && `role: ${i.role}`, i.organisation && `at ${i.organisation}`].filter(Boolean).join(', ')
  lines.push(head)
  const dates = [i.startDate, i.endDate].filter(Boolean).join(' – ')
  if (dates) lines.push(`Dates: ${dates}`)
  if (i.body) lines.push(i.body)
  if (i.star) {
    const s = i.star
    if (s.situation) lines.push(`Situation: ${s.situation}`)
    if (s.task) lines.push(`Task: ${s.task}`)
    if (s.action) lines.push(`Action: ${s.action}`)
    if (s.result) lines.push(`Result: ${s.result}`)
  }
  if (i.extra.question) lines.push(`Prepared for the question: ${i.extra.question}`)
  if (i.extra.responsibilities.length) lines.push(`Responsibilities:\n- ${i.extra.responsibilities.join('\n- ')}`)
  if (i.extra.outcomes.length) lines.push(`Outcomes:\n- ${i.extra.outcomes.join('\n- ')}`)
  if (i.tags.length) lines.push(`${i.kind === 'project' ? 'Technologies' : 'Tags'}: ${i.tags.join(', ')}`)
  return lines.join('\n').slice(0, 2500)
}
