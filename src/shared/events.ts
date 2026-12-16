/** Events pushed from main to the renderer over the single 'app:event' channel. */
import type { AudioSource } from './ipc'
import type { TranscriptEvent, TranscriptionStatus } from './transcript'
import type { AnswerEvent } from './ai'

export interface InterviewState {
  status: 'idle' | 'active' | 'paused' | 'stopping'
  sessionId: number | null
  kind: 'live' | 'mock'
  startedAt: number | null
  sources: AudioSource[]
  transcription: TranscriptionStatus[]
}

export type AppEvent =
  | { type: 'transcript'; payload: TranscriptEvent }
  | { type: 'settings'; payload: import('./ipc').Settings }
  | { type: 'speaker-changed'; payload: { segmentId: number; speaker: 'interviewer' | 'me' } }
  | { type: 'transcription-status'; payload: TranscriptionStatus }
  | { type: 'interview-state'; payload: InterviewState }
  | { type: 'answer'; payload: AnswerEvent }

export const APP_EVENT_CHANNEL = 'app:event'
