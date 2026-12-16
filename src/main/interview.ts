/**
 * Orchestrates a live or mock interview: database session, consent record,
 * audio session, Deepgram transcription and (via hooks) the AI answer engine.
 */
import type { AudioSource } from '@shared/ipc'
import type { InterviewState } from '@shared/events'
import type { TranscriptEvent, TranscriptionModel, TranscriptionStatus } from '@shared/transcript'
import type { AudioSession } from './audio/session'
import type { InterviewRepo } from './db/interviews'
import { TranscriptionService } from './transcription/service'
import { analyseQuestion } from '@shared/questions'
import type { SocketFactory } from './transcription/deepgram-stream'

export interface InterviewHooks {
  broadcast(event: import('@shared/events').AppEvent): void
  /** Called for each stored interviewer final turn and eager turn. */
  onInterviewerTurn?(ev: TranscriptEvent, sessionId: number): void
  /**
   * True when text heard on the system channel is the candidate reading a suggested
   * answer (e.g. their voice comes back through the meeting audio).
   */
  isCandidateSpeech?(text: string, sessionId: number): boolean
  onEnded?(sessionId: number): void
}

export interface StartInput {
  kind: 'live' | 'mock'
  jobProfileId: number | null
  title: string | null
  sources: AudioSource[]
  consent: { participants: boolean; employer: boolean }
  model: TranscriptionModel
  apiKey: string
  keyterms: string[]
  eotThreshold: number
}

export const CONSENT_STATEMENT =
  'I confirm that all participants have consented to this conversation being transcribed and processed by AI services (Deepgram, Anthropic), and that the interviewer or employer permits the use of live AI assistance.'

export class InterviewManager {
  private sessionId: number | null = null
  private kind: 'live' | 'mock' = 'live'
  private status: InterviewState['status'] = 'idle'
  private startedAt: number | null = null
  private sources: AudioSource[] = []
  private readonly transcription: TranscriptionService
  private statuses = new Map<AudioSource, TranscriptionStatus>()

  constructor(
    private readonly audio: AudioSession,
    private readonly repo: InterviewRepo,
    private readonly hooks: InterviewHooks,
    socketFactory?: SocketFactory
  ) {
    this.transcription = new TranscriptionService(
      {
        onEvent: (ev) => this.onTranscript(ev),
        onStatus: (st) => {
          this.statuses.set(st.source, st)
          this.hooks.broadcast({ type: 'transcription-status', payload: st })
        }
      },
      socketFactory
    )
    audio.addSink(this.transcription)
  }

  get activeSessionId(): number | null {
    return this.sessionId
  }

  state(): InterviewState {
    return {
      status: this.status,
      sessionId: this.sessionId,
      kind: this.kind,
      startedAt: this.startedAt,
      sources: this.sources,
      transcription: [...this.statuses.values()]
    }
  }

  start(input: StartInput): InterviewState {
    if (this.sessionId !== null) throw new Error('An interview is already running. Stop it first.')
    if (input.kind === 'live' && !(input.consent.participants && input.consent.employer)) {
      throw new Error('Live assistance needs participant consent and employer permission.')
    }
    const id = this.repo.create({ kind: input.kind, jobProfileId: input.jobProfileId, title: input.title, model: input.model })
    this.repo.logConsent(id, input.consent.participants, input.consent.employer, CONSENT_STATEMENT)
    this.sessionId = id
    this.lastCandidateEndMs = -Infinity
    this.kind = input.kind
    this.sources = input.sources
    this.startedAt = Date.now()
    this.statuses.clear()
    this.audio.start(input.sources)
    this.transcription.begin({
      sources: input.sources,
      model: input.model,
      apiKey: input.apiKey,
      keyterms: input.keyterms,
      eotThreshold: input.eotThreshold
    })
    this.status = 'active'
    this.emitState()
    return this.state()
  }

  pause(): InterviewState {
    if (this.status !== 'active' || this.sessionId === null) return this.state()
    this.transcription.pause()
    this.repo.setStatus(this.sessionId, 'paused')
    this.status = 'paused'
    this.emitState()
    return this.state()
  }

  resume(): InterviewState {
    if (this.status !== 'paused' || this.sessionId === null) return this.state()
    this.transcription.resume()
    this.repo.setStatus(this.sessionId, 'active')
    this.status = 'active'
    this.emitState()
    return this.state()
  }

  async stop(): Promise<InterviewState & { endedSessionId: number | null }> {
    const id = this.sessionId
    if (id === null) return { ...this.state(), endedSessionId: null }
    this.status = 'stopping'
    this.emitState()
    const usage = await this.transcription.end()
    this.audio.stop()
    const model = [...this.statuses.values()][0]?.model ?? 'unknown'
    for (const src of ['system', 'mic'] as const) {
      this.repo.logUsage({ sessionId: id, provider: 'deepgram', model, quantity: usage[src], unit: 'audio_seconds', detail: src })
    }
    this.repo.setStatus(id, 'ended')
    this.sessionId = null
    this.status = 'idle'
    this.startedAt = null
    this.hooks.onEnded?.(id)
    this.emitState()
    return { ...this.state(), endedSessionId: id }
  }

  /** Mock interviews: store the AI interviewer's question as an interviewer turn. */
  addPrompt(text: string, index: number): number {
    const sessionId = this.sessionId
    if (sessionId === null) throw new Error('No interview is running.')
    const t = this.startedAt ? Date.now() - this.startedAt : 0
    const ev: TranscriptEvent = {
      turnKey: `prompt-${index}`,
      source: 'system',
      speaker: 'interviewer',
      status: 'final',
      text,
      startMs: t,
      endMs: t,
      question: analyseQuestion(text)
    }
    this.transcription.noteSpokenPrompt(text)
    ev.segmentId = this.repo.addSegment({ sessionId, speaker: 'interviewer', source: 'system', turnKey: ev.turnKey, text, startMs: t, endMs: t, latencyMs: null, question: ev.question })
    this.hooks.broadcast({ type: 'transcript', payload: ev })
    return ev.segmentId
  }

  /** End of the last system-channel turn relabelled as the candidate (stream ms). */
  private lastCandidateEndMs = -Infinity

  private onTranscript(ev: TranscriptEvent): void {
    const sessionId = this.sessionId
    if (sessionId === null) return
    // Short non-question fragments straight after the candidate's reading belong to them too.
    const continuesCandidate = ev.status !== 'interim' && !ev.question?.isQuestion && ev.startMs - this.lastCandidateEndMs < 4000
    if (ev.speaker === 'interviewer' && ev.text && (this.hooks.isCandidateSpeech?.(ev.text, sessionId) || (continuesCandidate && ev.status === 'final'))) {
      if (ev.status === 'final') this.lastCandidateEndMs = ev.endMs
      // Cancel any speculative answer for this turn, then relabel it as the candidate.
      if (ev.status === 'final') this.hooks.onInterviewerTurn?.({ ...ev, question: undefined }, sessionId)
      ev = { ...ev, speaker: 'me', question: undefined }
    }
    if (ev.status === 'final' && ev.text) {
      const latency = ev.latencyMs ?? null
      ev.segmentId = this.repo.addSegment({
        sessionId,
        speaker: ev.speaker,
        source: ev.source,
        turnKey: ev.turnKey,
        text: ev.text,
        startMs: ev.startMs,
        endMs: ev.endMs,
        latencyMs: latency,
        question: ev.question
      })
    }
    this.hooks.broadcast({ type: 'transcript', payload: ev })
    if (ev.speaker === 'interviewer' && (ev.status === 'final' || ev.status === 'eager' || ev.status === 'resumed')) {
      this.hooks.onInterviewerTurn?.(ev, sessionId)
    }
  }

  /** Correct a turn's speaker by hand. */
  setSpeaker(segmentId: number, speaker: 'interviewer' | 'me'): void {
    this.repo.setSpeaker(segmentId, speaker)
    this.hooks.broadcast({ type: 'speaker-changed', payload: { segmentId, speaker } })
  }

  private emitState(): void {
    this.hooks.broadcast({ type: 'interview-state', payload: this.state() })
  }
}
