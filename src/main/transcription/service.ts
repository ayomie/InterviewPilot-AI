/**
 * Turns audio frames into transcript events: one Deepgram stream per source,
 * speaker labelling, duplicate/echo suppression and question analysis.
 */
import type { AudioSource } from '@shared/ipc'
import { analyseQuestion, containment, similarity } from '@shared/questions'
import {
  speakerFor,
  type TranscriptEvent,
  type TranscriptionModel,
  type TranscriptionStatus
} from '@shared/transcript'
import type { AudioSink } from '../audio/session'
import { DeepgramStream, defaultSocketFactory, type SocketFactory, type StreamTurn } from './deepgram-stream'
import type { StreamOptions } from './deepgram-protocol'
import { PCM_SAMPLE_RATE } from '@shared/audio'

export interface TranscriptionConfig {
  sources: AudioSource[]
  model: TranscriptionModel
  apiKey: string
  keyterms?: string[]
  eotThreshold?: number
  eotTimeoutMs?: number
}

export interface TranscriptionCallbacks {
  onEvent(ev: TranscriptEvent): void
  onStatus(st: TranscriptionStatus): void
}

interface RecentFinal {
  source: AudioSource
  text: string
  startMs: number
  endMs: number
  at: number
}

export class TranscriptionService implements AudioSink {
  private streams = new Map<AudioSource, DeepgramStream>()
  private finalsEmitted = new Set<string>()
  private recent: RecentFinal[] = []
  private lastQuestion: { text: string; endMs: number } | null = null
  private latency = new Map<AudioSource, number | null>()
  /** Mic finals wait briefly: the mic often finishes before the system channel, so echo can only be seen afterwards. */
  private heldMic = new Map<string, { ev: TranscriptEvent; timer: ReturnType<typeof setTimeout> }>()
  static MIC_HOLD_MS = 1500
  active = false

  constructor(
    private readonly cb: TranscriptionCallbacks,
    private readonly factory: SocketFactory = defaultSocketFactory,
    private readonly now: () => number = Date.now
  ) {}

  begin(cfg: TranscriptionConfig): void {
    if (this.active) throw new Error('Transcription already running')
    this.active = true
    this.finalsEmitted.clear()
    this.recent = []
    this.lastQuestion = null
    for (const source of cfg.sources) {
      const opts: StreamOptions = {
        model: cfg.model,
        sampleRate: PCM_SAMPLE_RATE,
        keyterms: cfg.keyterms,
        eotThreshold: cfg.eotThreshold ?? 0.7,
        eotTimeoutMs: cfg.eotTimeoutMs ?? 5000,
        // Early "probably finished" signal on the interviewer lets the AI start sooner.
        eagerEotThreshold: source === 'system' ? 0.5 : undefined
      }
      const stream: DeepgramStream = new DeepgramStream(
        source,
        opts,
        cfg.apiKey,
        {
          onTurn: (t) => this.onTurn(source, t),
          onState: (_state, err) => {
            this.lastError.set(source, err)
            this.emitStatus(stream, err)
          }
        },
        this.factory,
        this.now
      )
      this.streams.set(source, stream)
      this.latency.set(source, null)
      stream.start()
    }
  }

  onFrame(source: AudioSource, pcm: Int16Array): void {
    if (this.active) this.streams.get(source)?.sendAudio(pcm)
  }

  pause(): void {
    for (const s of this.streams.values()) s.pause()
  }
  resume(): void {
    for (const s of this.streams.values()) s.resume()
  }

  /** Close all connections; returns seconds of audio sent per source. */
  async end(): Promise<Record<AudioSource, number>> {
    const usage: Record<AudioSource, number> = { system: 0, mic: 0 }
    await Promise.all([...this.streams.values()].map((s) => s.stop()))
    for (const key of [...this.heldMic.keys()]) this.releaseMic(key)
    for (const [src, s] of this.streams) usage[src] = s.audioSecondsSent
    this.streams.clear()
    this.active = false
    return usage
  }

  statuses(): TranscriptionStatus[] {
    return [...this.streams.values()].map((s) => this.statusOf(s))
  }

  private statusOf(s: DeepgramStream): TranscriptionStatus {
    return {
      source: s.source,
      state: s.currentState,
      model: s.model,
      reconnectAttempts: s.reconnectAttempts,
      audioSecondsSent: s.audioSecondsSent,
      lastFinalLatencyMs: this.latency.get(s.source) ?? null
    }
  }

  private lastError = new Map<AudioSource, string | undefined>()
  private emitStatus(s: DeepgramStream, error?: string): void {
    this.cb.onStatus({ ...this.statusOf(s), error: error ?? this.lastError.get(s.source) })
  }

  private onTurn(source: AudioSource, t: StreamTurn): void {
    const ev: TranscriptEvent = {
      turnKey: t.turnKey,
      source,
      speaker: speakerFor(source),
      status: t.status,
      text: t.text,
      startMs: Math.round(t.start * 1000),
      endMs: Math.round(t.end * 1000),
      latencyMs: t.latencyMs
    }
    if (t.status !== 'final') {
      if (this.finalsEmitted.has(t.turnKey)) return
      if (t.status === 'eager' && source === 'system') ev.question = this.analyse(t.text, ev.endMs, false)
      this.cb.onEvent(ev)
      return
    }
    // ---- final ----
    if (this.finalsEmitted.has(t.turnKey)) return // duplicate final for the same turn
    this.finalsEmitted.add(t.turnKey)
    if (this.isDuplicate(source, ev)) {
      // Tell the UI to drop the interim bubble without storing anything.
      this.cb.onEvent({ ...ev, text: '', status: 'final' })
      return
    }
    if (t.latencyMs !== null) this.latency.set(source, t.latencyMs)
    this.recent.push({ source, text: ev.text, startMs: ev.startMs, endMs: ev.endMs, at: this.now() })
    if (this.recent.length > 20) this.recent.shift()
    if (source === 'mic' && this.streams.has('system')) {
      this.heldMic.set(ev.turnKey, { ev, timer: setTimeout(() => this.releaseMic(ev.turnKey), TranscriptionService.MIC_HOLD_MS) })
      return
    }
    if (source === 'system') {
      ev.question = this.analyse(ev.text, ev.endMs, true)
      this.dropHeldEcho(ev.text)
    }
    this.cb.onEvent(ev)
    const st = this.streams.get(source)
    if (st) this.emitStatus(st)
  }

  private releaseMic(key: string): void {
    const held = this.heldMic.get(key)
    if (!held) return
    clearTimeout(held.timer)
    this.heldMic.delete(key)
    this.cb.onEvent(held.ev)
    const st = this.streams.get('mic')
    if (st) this.emitStatus(st)
  }

  /** A system final that matches a held mic final means the mic heard the speakers. */
  private dropHeldEcho(systemText: string): void {
    for (const [key, held] of this.heldMic) {
      if (similarity(held.ev.text, systemText) < 0.7 && containment(held.ev.text, systemText) < 0.9) continue
      clearTimeout(held.timer)
      this.heldMic.delete(key)
      this.recent = this.recent.filter((r) => !(r.source === 'mic' && r.text === held.ev.text))
      this.cb.onEvent({ ...held.ev, text: '', status: 'final' })
    }
  }

  /**
   * Text played through the speakers by the app itself (mock interview questions read
   * aloud). A mic turn that repeats it within 60 s is treated as echo, not the user's answer.
   */
  noteSpokenPrompt(text: string): void {
    this.recent.push({ source: 'system', text, startMs: 0, endMs: 0, at: this.now() + 50000 })
    if (this.recent.length > 20) this.recent.shift()
  }

  private analyse(text: string, endMs: number, commit: boolean) {
    const prev = this.lastQuestion
    const q = analyseQuestion(text, prev?.text, prev ? (endMs - prev.endMs) / 1000 : Infinity)
    if (commit && q.isQuestion) this.lastQuestion = { text, endMs }
    return q
  }

  /**
   * Same-source repeats (e.g. after a reconnect replays buffered audio) and mic
   * echo of the interviewer (laptop speakers bleeding into the mic) are dropped.
   */
  private isDuplicate(source: AudioSource, ev: TranscriptEvent): boolean {
    const nowMs = this.now()
    for (const r of this.recent) {
      if (nowMs - r.at > 10000) continue
      const sim = similarity(r.text, ev.text)
      if (r.source === source && sim >= 0.9 && Math.abs(r.startMs - ev.startMs) < 15000) return true
      if (source === 'mic' && r.source === 'system' && (sim >= 0.7 || containment(ev.text, r.text) >= 0.9)) return true
    }
    return false
  }
}
