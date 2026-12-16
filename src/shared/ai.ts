/** AI answer types shared by main and renderer. */
import type { QuestionCategory } from './transcript'

export const ANSWER_MODES = ['talking_points', 'concise', 'detailed', 'star', 'technical', 'scenario'] as const
export type AnswerMode = (typeof ANSWER_MODES)[number]

export const ANSWER_MODE_LABELS: Record<AnswerMode, string> = {
  talking_points: 'Quick talking points',
  concise: 'Concise answer',
  detailed: 'Detailed answer',
  star: 'STAR answer',
  technical: 'Technical explanation',
  scenario: 'Scenario-based answer'
}

export interface EvidenceRef {
  id: number
  kind: string
  title: string
}

export interface AnswerEvent {
  answerId: string
  sessionId: number | null
  segmentId: number | null
  question: string
  mode: AnswerMode
  category: QuestionCategory
  isFollowUp: boolean
  status: 'started' | 'delta' | 'done' | 'error' | 'cancelled'
  /** Incremental text for 'delta'. */
  delta?: string
  /** Full text so far, on 'done'/'cancelled'/'error'. */
  text?: string
  model: string
  evidence?: EvidenceRef[]
  /** True when the knowledge base had no relevant verified evidence. */
  noEvidence?: boolean
  usage?: { inputTokens: number; outputTokens: number }
  firstTokenMs?: number
  totalMs?: number
  error?: string
  /** Answer started early on an "eager" end of turn. */
  speculative?: boolean
}
