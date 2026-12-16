/** Transcript types shared by main and renderer. No runtime dependencies. */
import type { AudioSource } from './ipc'

export type Speaker = 'interviewer' | 'me'
export const speakerFor = (source: AudioSource): Speaker => (source === 'system' ? 'interviewer' : 'me')

export type TranscriptionModel = 'flux-general-en' | 'nova-3'

export interface TranscriptWord {
  word: string
  start: number // seconds from interview start
  end: number
  confidence: number
}

/**
 * One conversational turn as it evolves. `turnKey` is stable for the life of a
 * turn (across interim updates) and unique within an interview session.
 */
export interface TranscriptEvent {
  turnKey: string
  source: AudioSource
  speaker: Speaker
  /** interim: still speaking; eager: likely finished (may resume); final: turn complete. */
  status: 'interim' | 'eager' | 'resumed' | 'final'
  text: string
  startMs: number
  endMs: number
  /** ms from sending the last audio of the turn to receiving its final transcript. */
  latencyMs?: number | null
  /** Set on final events once stored. */
  segmentId?: number
  question?: QuestionAnalysis
}

export interface QuestionAnalysis {
  isQuestion: boolean
  /** 0..1 heuristic confidence. */
  confidence: number
  /** The question parts, for multi-part questions. */
  parts: string[]
  isFollowUp: boolean
  category: QuestionCategory
}

export type QuestionCategory =
  | 'behavioural'
  | 'technical'
  | 'motivational'
  | 'situational'
  | 'experience'
  | 'closing'
  | 'general'

export type ConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'paused' | 'closed' | 'error'

export interface TranscriptionStatus {
  source: AudioSource
  state: ConnectionState
  model: TranscriptionModel
  error?: string
  reconnectAttempts: number
  audioSecondsSent: number
  /** ms between the end of speech and receipt of the final transcript, last turn. */
  lastFinalLatencyMs: number | null
}
