/**
 * Offline CV section parser. Proposes *pending* knowledge items from the CV text
 * by splitting on common headings. Every proposal copies the CV text verbatim;
 * nothing is inferred or embellished. The user reviews and approves each one.
 */
import type { KbItemInput, KbKind } from '@shared/kb'

type SectionKind = KbKind | 'skills' | 'ignore'

const HEADINGS: [RegExp, SectionKind][] = [
  [/^(work |professional |employment |career |relevant )?(experience|history|employment)( history)?$/i, 'employment'],
  [/^(education|academic (background|qualifications)|qualifications and education|education and qualifications)$/i, 'education'],
  [/^(certifications?|qualifications|licen[cs]es?( and certifications?)?|training|courses)$/i, 'qualification'],
  [/^(technical |key |core )?(skills|competencies|technologies|tech stack|tools)( and (tools|technologies|competencies))?$/i, 'skills'],
  [/^(projects?|personal projects|selected projects|key projects|portfolio)$/i, 'project'],
  [/^(achievements?|awards?|accomplishments|honou?rs)( and awards?)?$/i, 'achievement'],
  [/^(leadership|leadership experience|volunteering|volunteer experience|extracurricular( activities)?|activities)$/i, 'leadership'],
  [/^(profile|summary|personal statement|about me|professional summary|objective|references|interests|hobbies)$/i, 'ignore']
]

function headingKind(line: string): SectionKind | null {
  const t = line.replace(/[:•|]+$/g, '').trim()
  if (!t || t.length > 45 || t.split(' ').length > 5) return null
  for (const [re, kind] of HEADINGS) if (re.test(t)) return kind
  return null
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?\\s+\\d{4}'
const POINT = `(?:${MONTH}|\\d{1,2}/\\d{4}|\\d{4})`
export const DATE_RANGE = new RegExp(`(${POINT})\\s*(?:-|–|—|to)\\s*(${POINT}|present|current|now|date)`, 'i')

/** Split a section into entries: a new entry starts at a blank line or at a line with its own date range. */
function splitEntries(lines: string[]): string[][] {
  const entries: string[][] = []
  let cur: string[] = []
  const hasDate = (ls: string[]) => ls.some((l) => DATE_RANGE.test(l))
  for (const l of lines) {
    if (!l) {
      if (cur.length) entries.push(cur)
      cur = []
      continue
    }
    if (DATE_RANGE.test(l) && hasDate(cur) && cur.length >= 2) {
      // Keep a title line that sits directly above its date line with the new entry.
      const last = cur[cur.length - 1]!
      const carry = !DATE_RANGE.test(last) && !/^[-•*–]/.test(last) && last.length < 90 ? [cur.pop()!] : []
      if (cur.length) entries.push(cur)
      cur = carry
    }
    cur.push(l)
  }
  if (cur.length) entries.push(cur)
  return entries
}

export function proposeItemsFromCv(text: string): KbItemInput[] {
  const sections: { kind: KbKind | 'skills'; lines: string[] }[] = []
  let current: { kind: SectionKind; lines: string[] } | null = null
  const flush = () => {
    if (current && current.kind !== 'ignore') sections.push({ kind: current.kind, lines: current.lines })
  }
  for (const raw of text.split('\n')) {
    const k = headingKind(raw)
    if (k) {
      flush()
      current = { kind: k, lines: [] }
    } else if (current) current.lines.push(raw)
  }
  flush()

  const out: KbItemInput[] = []
  for (const sec of sections) {
    if (sec.kind === 'skills') {
      const names = sec.lines
        .join('\n')
        .split(/[,;•|·\n]/)
        .map((s) => s.replace(/^[-*–\s]+/, '').replace(/^[A-Za-z &/]{2,30}:\s*/, '').trim())
        .filter((s) => s.length >= 2 && s.length <= 40 && s.split(' ').length <= 4)
      for (const n of [...new Set(names)].slice(0, 60)) out.push({ kind: 'skill', title: n, body: '' })
      continue
    }
    for (const entry of splitEntries(sec.lines)) {
      const joined = entry.join('\n').trim()
      if (joined.length < 4) continue
      const dates = joined.match(DATE_RANGE)
      const first = entry[0]!
      const title = first.replace(DATE_RANGE, '').replace(/[|,–-]\s*$/, '').trim() || first
      out.push({
        kind: sec.kind,
        title: title.slice(0, 300),
        startDate: dates?.[1] ?? '',
        endDate: dates?.[2] ?? '',
        body: entry.slice(1).join('\n').slice(0, 20000)
      })
    }
  }
  return out.slice(0, 120)
}
