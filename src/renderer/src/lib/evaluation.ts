/** Typed view of the stored post-interview evaluation, and derived scores. */
export interface QuestionEval {
  question: string
  candidateAnswered: boolean
  feedback: string
  clarity: number
  relevance: number
  structure: number
  evidence: number
}
export interface Evaluation {
  overview: string
  strengths: string[]
  improvements: string[]
  nextSteps: string[]
  questions: QuestionEval[]
  generatedAt: string
  latency?: { transcriptionMs: number | null; firstTokenMs: number | null; totalMs: number | null; n: number }
}

export const CATEGORIES = [
  { key: 'clarity', label: 'Clarity & Communication', icon: 'chat' },
  { key: 'relevance', label: 'Relevance to the Question', icon: 'target' },
  { key: 'structure', label: 'Structure (e.g. STAR)', icon: 'star' },
  { key: 'evidence', label: 'Use of Evidence & Impact', icon: 'layers' }
] as const

export function parseEvaluation(json: unknown): Evaluation | null {
  if (!json) return null
  try {
    const v = typeof json === 'string' ? JSON.parse(json) : json
    return v && Array.isArray(v.questions) ? (v as Evaluation) : null
  } catch {
    return null
  }
}

/** Percentages from 1–5 ratings, over answered questions only. null if nothing was answered. */
export function scores(e: Evaluation): { overall: number | null; byCategory: Record<(typeof CATEGORIES)[number]['key'], number | null>; answered: number } {
  const answered = e.questions.filter((q) => q.candidateAnswered)
  const pct = (k: (typeof CATEGORIES)[number]['key']) => (answered.length ? Math.round((answered.reduce((s, q) => s + q[k], 0) / answered.length / 5) * 100) : null)
  const byCategory = { clarity: pct('clarity'), relevance: pct('relevance'), structure: pct('structure'), evidence: pct('evidence') }
  const vals = Object.values(byCategory).filter((v): v is number => v !== null)
  return { overall: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null, byCategory, answered: answered.length }
}

export function questionScore(q: QuestionEval): number | null {
  return q.candidateAnswered ? Math.round(((q.clarity + q.relevance + q.structure + q.evidence) / 20) * 100) : null
}
