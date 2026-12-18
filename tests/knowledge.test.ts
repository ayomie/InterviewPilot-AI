import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AppDatabase } from '../src/main/db'
import { ftsQuery, KnowledgeRepo } from '../src/main/kb/repo'
const STARTER_ITEMS = [
  { kind: 'experience' as const, title: 'Brightlane', profiles: ['technology' as const] },
  { kind: 'skill' as const, title: 'Python', profiles: ['technology' as const] }
]
import { proposeItemsFromCv } from '../src/main/kb/cv-parse'
import { cleanText, detectType, extractText, DocumentError } from '../src/main/kb/extract'

function repo() {
  const db = new AppDatabase(join(mkdtempSync(join(tmpdir(), 'ip-kb-')), 'test.db'))
  return { db, kb: new KnowledgeRepo(db.db) }
}

describe('KnowledgeRepo', () => {
  it('only retrieves verified items, ranked by relevance and profile', () => {
    const { kb } = repo()
    const py = kb.createItem({ kind: 'skill', title: 'Python', body: 'Pandas and NumPy for data cleaning', experienceType: 'practical', profiles: ['technology'] })
    const care = kb.createItem({ kind: 'employment', title: 'Care assistant', organisation: 'Example Care Home', body: 'Supported residents with daily living', profiles: ['healthcare'] })
    kb.createItem({ kind: 'skill', title: 'Python scripting (unverified)', body: 'python', profiles: ['technology'] })
    kb.setStatus(py.id, 'verified')
    kb.setStatus(care.id, 'verified')

    const r = kb.retrieve('Tell me about your experience with Python and Pandas', { profile: 'technology', category: 'technical' })
    expect(r.map((e) => e.id)).toContain(py.id)
    expect(r.every((e) => e.title !== 'Python scripting (unverified)')).toBe(true)
    expect(r[0]!.id).toBe(py.id)

    const h = kb.retrieve('How have you supported residents in a care setting?', { profile: 'healthcare', category: 'experience' })
    expect(h[0]!.id).toBe(care.id)
  })

  it('falls back to STAR material for behavioural questions with little word overlap', () => {
    const { kb } = repo()
    const s = kb.createItem({
      kind: 'star_example',
      title: 'Handling a missed deadline',
      star: { situation: 'Project slipped', task: 'Recover plan', action: 'Re-planned sprint', result: 'Delivered a week later' }
    })
    kb.setStatus(s.id, 'verified')
    const r = kb.retrieve('Describe a challenge you overcame', { profile: 'general', category: 'behavioural' })
    expect(r.map((e) => e.id)).toContain(s.id)
    expect(r[0]!.text).toContain('Action: Re-planned sprint')
  })

  it('answers "tell me about yourself" from roles, projects and education, not only skills', () => {
    const { kb } = repo()
    const ids = [
      kb.createItem({ kind: 'employment', title: 'AI Application Developer', organisation: 'Northwind Health Ltd', body: 'Developed web applications' }),
      kb.createItem({ kind: 'employment', title: 'Data Analyst', organisation: 'Acme Analytics', body: 'Built dashboards' }),
      kb.createItem({ kind: 'education', title: 'MSc Data Science' }),
      kb.createItem({ kind: 'skill', title: 'Python' }),
      kb.createItem({ kind: 'skill', title: 'SQL' })
    ].map((i) => (kb.setStatus(i.id, 'verified'), i.id))
    for (const q of ['Tell us about yourself.', 'Can you walk me through your CV?', 'What is your professional background?']) {
      const r = kb.retrieve(q, { profile: 'technology', category: 'general' })
      expect(r.map((e) => e.id)).toEqual(expect.arrayContaining(ids.slice(0, 3)))
      expect(r[0]!.kind).toBe('employment')
    }
  })

  it('editing a verified item sends it back for review', () => {
    const { kb } = repo()
    const i = kb.createItem({ kind: 'skill', title: 'SQL' })
    kb.setStatus(i.id, 'verified')
    const edited = kb.updateItem(i.id, { kind: 'skill', title: 'SQL (PostgreSQL)' })
    expect(edited.status).toBe('pending')
    const r = kb.retrieve('SQL', { profile: 'general', category: 'technical' })
    expect(r).toHaveLength(0)
  })

  it('starter items cannot be verified until the user adds details', () => {
    const { kb } = repo()
    expect(kb.seedStarterItems(STARTER_ITEMS)).toBe(STARTER_ITEMS.length)
    expect(kb.seedStarterItems(STARTER_ITEMS)).toBe(0) // idempotent
    const cloud = kb.listItems({ search: 'Brightlane' })[0]!
    expect(cloud.needsDetails).toBe(true)
    expect(cloud.body).toBe('') // no invented details
    expect(() => kb.setStatus(cloud.id, 'verified')).toThrow()
    const filled = kb.updateItem(cloud.id, { kind: 'employment', title: 'Brightlane', role: 'Role as stated by user', body: 'User-supplied description' })
    expect(filled.needsDetails).toBe(false)
    expect(kb.setStatus(cloud.id, 'verified').status).toBe('verified')
  })

  it('builds safe FTS queries and ignores filler words', () => {
    expect(ftsQuery('Tell me about your "experience" with C++ OR DROP')).toBe('"experience"* OR "c++"* OR "drop"*')
    expect(ftsQuery('what is the')).toBeNull()
  })

  it('rejects duplicate documents and tracks the primary CV', () => {
    const { kb } = repo()
    const a = kb.addDocument({ fileName: 'a.pdf', mimeType: 'application/pdf', kind: 'cv', sizeBytes: 10, sha256: 'x', text: 'hello world text' })
    expect(a.isPrimary).toBe(true)
    expect(() => kb.addDocument({ fileName: 'b.pdf', mimeType: 'application/pdf', kind: 'cv', sizeBytes: 10, sha256: 'x', text: 'again' })).toThrow()
    const b = kb.addDocument({ fileName: 'b.pdf', mimeType: 'application/pdf', kind: 'cv', sizeBytes: 10, sha256: 'y', text: 'second cv text' })
    expect(b.isPrimary).toBe(true) // newest upload becomes active
    expect(kb.listDocuments().find((d) => d.id === a.id)!.isPrimary).toBe(false)
    kb.setPrimaryDocument(a.id)
    expect(kb.listDocuments().find((d) => d.id === a.id)!.isPrimary).toBe(true)
    expect(kb.listDocuments().find((d) => d.id === b.id)!.isPrimary).toBe(false)
  })

  it('job profiles: first one becomes active', () => {
    const { kb } = repo()
    const j = kb.saveJobProfile(null, { company: 'Acme', title: 'Data Analyst', description: 'SQL and Tableau' })
    expect(kb.activeJobProfile()?.id).toBe(j.id)
    const k = kb.saveJobProfile(null, { company: 'NHS Trust', title: 'Health Data Analyst', sector: 'healthcare' })
    kb.setActiveJobProfile(k.id)
    expect(kb.activeJobProfile()?.company).toBe('NHS Trust')
  })
})

describe('CV parsing', () => {
  const cv = cleanText(`Jane Example
jane@example.com

Profile
Motivated graduate.

Experience
Junior Developer, Example Ltd
Jan 2022 - Present
- Built internal dashboards in Power BI
- Wrote SQL reports

Intern, Sample Co
Jun 2021 – Sep 2021
- Tested web applications

Education
MSc Data Science, Example University
2020 - 2021

Skills
Python, SQL, Pandas; Tableau
Cloud: Firebase, Google Cloud
`)

  it('proposes items copied verbatim from sections', () => {
    const items = proposeItemsFromCv(cv)
    const jobs = items.filter((i) => i.kind === 'employment')
    expect(jobs).toHaveLength(2)
    expect(jobs[0]!.title).toBe('Junior Developer, Example Ltd')
    expect(jobs[0]!.startDate).toBe('Jan 2022')
    expect(jobs[0]!.endDate).toBe('Present')
    expect(jobs[0]!.body).toContain('Power BI')
    expect(jobs[1]!.title).toBe('Intern, Sample Co')
    const edu = items.find((i) => i.kind === 'education')!
    expect(edu.title).toBe('MSc Data Science, Example University')
    const skills = items.filter((i) => i.kind === 'skill').map((i) => i.title)
    expect(skills).toEqual(expect.arrayContaining(['Python', 'SQL', 'Pandas', 'Tableau', 'Firebase', 'Google Cloud']))
    expect(items.some((i) => /Motivated graduate/.test(i.body ?? ''))).toBe(false)
  })
})

describe('document validation', () => {
  it('checks magic bytes and type', () => {
    expect(() => detectType('cv.pdf', new TextEncoder().encode('not a pdf'))).toThrow(DocumentError)
    expect(() => detectType('cv.doc', new Uint8Array([1, 2]))).toThrow(/docx/)
    expect(() => detectType('cv.exe', new Uint8Array([1, 2]))).toThrow(/Unsupported/)
    expect(() => detectType('cv.txt', new Uint8Array([65, 0, 66]))).toThrow(/binary/)
    expect(detectType('cv.txt', new TextEncoder().encode('hello'))).toBe('txt')
  })

  it('extracts plain text', async () => {
    const r = await extractText('cv.txt', new TextEncoder().encode('Experience\r\n\r\n\r\n\r\nDeveloper   at Example Ltd'))
    expect(r.text).toBe('Experience\n\nDeveloper at Example Ltd')
  })
})

describe('real document extraction', () => {
  const { readFileSync } = require('node:fs') as typeof import('node:fs')
  for (const f of ['sample-cv.docx', 'sample-cv.pdf']) {
    it(`extracts and parses ${f}`, async () => {
      const bytes = new Uint8Array(readFileSync(join(__dirname, 'fixtures', f)))
      const r = await extractText(f, bytes)
      expect(r.text).toContain('Junior Developer, Example Ltd')
      expect(r.text).toContain('Power BI')
      const items = proposeItemsFromCv(r.text)
      expect(items.find((i) => i.kind === 'employment')?.title).toBe('Junior Developer, Example Ltd')
      expect(items.filter((i) => i.kind === 'skill').map((i) => i.title)).toEqual(expect.arrayContaining(['Python', 'SQL']))
    })
  }
})
