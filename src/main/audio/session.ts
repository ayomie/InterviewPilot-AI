/**
 * Main-process audio session. Receives validated 16 kHz Int16 PCM frames from the
 * renderer, tracks per-source statistics and fans frames out to sinks
 * (the Deepgram streamer in Phase 3). Holds no audio in memory or on disk except
 * while an explicit, time-limited diagnostic recording is running.
 */
import { randomUUID } from 'node:crypto'
import { bytesToInt16, int16Levels } from '@shared/audio'
import {
  PCM_SAMPLE_RATE,
  type AudioFrame,
  type AudioSessionStats,
  type AudioSource,
  type SourceStats
} from '@shared/ipc'

export interface AudioSink {
  onStart?(sessionId: string, sources: AudioSource[]): void
  onFrame(source: AudioSource, pcm: Int16Array): void
  onStop?(sessionId: string): void
}

const emptyStats = (): SourceStats => ({
  frames: 0,
  bytes: 0,
  seconds: 0,
  rms: 0,
  peak: 0,
  lastFrameAt: null,
  droppedInvalid: 0
})

export class AudioSession {
  private sessionId: string | null = null
  private startedAt: number | null = null
  private enabled = new Set<AudioSource>()
  private stats: Record<AudioSource, SourceStats> = { system: emptyStats(), mic: emptyStats() }
  private readonly sinks = new Set<AudioSink>()
  private diag: {
    until: number
    chunks: Record<AudioSource, Int16Array[]>
    resolve: (r: Record<AudioSource, Int16Array>) => void
  } | null = null

  constructor(private readonly now: () => number = Date.now) {}

  addSink(sink: AudioSink): () => void {
    this.sinks.add(sink)
    return () => this.sinks.delete(sink)
  }

  start(sources: AudioSource[]): AudioSessionStats {
    if (this.sessionId) this.stop()
    this.sessionId = randomUUID()
    this.startedAt = this.now()
    this.enabled = new Set(sources)
    this.stats = { system: emptyStats(), mic: emptyStats() }
    for (const s of this.sinks) s.onStart?.(this.sessionId, sources)
    return this.getStats()
  }

  stop(): AudioSessionStats {
    if (this.sessionId) for (const s of this.sinks) s.onStop?.(this.sessionId)
    this.finishDiagnostic()
    this.sessionId = null
    this.enabled.clear()
    return this.getStats()
  }

  /** Returns false if the frame was ignored (no session or source not enabled). */
  ingest(frame: AudioFrame): boolean {
    if (!this.sessionId || !this.enabled.has(frame.source)) return false
    const pcm = bytesToInt16(frame.pcm)
    const st = this.stats[frame.source]
    const { rms, peak } = int16Levels(pcm)
    st.frames++
    st.bytes += frame.pcm.byteLength
    st.seconds = st.bytes / 2 / PCM_SAMPLE_RATE
    st.rms = rms
    st.peak = peak
    st.lastFrameAt = this.now()
    for (const s of this.sinks) s.onFrame(frame.source, pcm)
    if (this.diag) {
      this.diag.chunks[frame.source].push(pcm.slice())
      if (this.now() >= this.diag.until) this.finishDiagnostic()
    }
    return true
  }

  noteInvalid(source: AudioSource | undefined): void {
    if (source) this.stats[source].droppedInvalid++
  }

  /** Buffer the next `seconds` of audio for an explicit, user-initiated test recording. */
  recordDiagnostic(seconds: number): Promise<Record<AudioSource, Int16Array>> {
    if (!this.sessionId) return Promise.reject(new Error('Start audio capture first.'))
    if (this.diag) return Promise.reject(new Error('A diagnostic recording is already running.'))
    return new Promise((resolve) => {
      this.diag = { until: this.now() + seconds * 1000, chunks: { system: [], mic: [] }, resolve }
      // Safety net in case frames stop arriving.
      setTimeout(() => this.finishDiagnostic(), seconds * 1000 + 1500).unref?.()
    })
  }

  private finishDiagnostic(): void {
    const d = this.diag
    if (!d) return
    this.diag = null
    const join = (parts: Int16Array[]) => {
      const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0))
      let o = 0
      for (const p of parts) {
        out.set(p, o)
        o += p.length
      }
      return out
    }
    d.resolve({ system: join(d.chunks.system), mic: join(d.chunks.mic) })
  }

  getStats(): AudioSessionStats {
    return {
      active: this.sessionId !== null,
      sessionId: this.sessionId,
      startedAt: this.startedAt,
      sources: { system: { ...this.stats.system }, mic: { ...this.stats.mic } },
      diagnostic: {
        recording: this.diag !== null,
        secondsLeft: this.diag ? Math.max(0, (this.diag.until - this.now()) / 1000) : 0
      }
    }
  }
}
