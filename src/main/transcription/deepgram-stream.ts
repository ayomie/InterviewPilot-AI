/**
 * One live Deepgram connection for one audio source, with buffering, keep-alive,
 * automatic reconnection and graceful shutdown. The API key stays in main.
 */
import WebSocket from 'ws'
import { PCM_SAMPLE_RATE } from '@shared/audio'
import type { AudioSource } from '@shared/ipc'
import type { ConnectionState, TranscriptionModel } from '@shared/transcript'
import {
  authHeaders,
  buildStreamUrl,
  CONTROL,
  NovaTurnAssembler,
  parseFluxMessage,
  type ParsedMessage,
  type StreamOptions
} from './deepgram-protocol'

/** Minimal surface of `ws` we rely on, so tests can inject a fake. */
export interface SocketLike {
  readonly readyState: number
  send(data: string | Buffer): void
  ping(): void
  close(code?: number, reason?: string): void
  terminate(): void
  on(event: 'open', fn: () => void): this
  on(event: 'message', fn: (data: Buffer | string, isBinary: boolean) => void): this
  on(event: 'close', fn: (code: number, reason: Buffer) => void): this
  on(event: 'error', fn: (err: Error) => void): this
  on(event: 'unexpected-response', fn: (req: unknown, res: { statusCode?: number }) => void): this
}
export type SocketFactory = (url: string, headers: Record<string, string>) => SocketLike

export const defaultSocketFactory: SocketFactory = (url, headers) =>
  new WebSocket(url, { headers, handshakeTimeout: 10000 }) as unknown as SocketLike

export interface StreamTurn {
  /** Unique within the stream's lifetime (connection generation + Deepgram turn index). */
  turnKey: string
  status: 'interim' | 'eager' | 'resumed' | 'final'
  text: string
  /** Seconds on the stream's cumulative audio timeline. */
  start: number
  end: number
  /** For finals: ms between sending the audio at `end` and receiving this message. */
  latencyMs: number | null
}

export interface StreamCallbacks {
  onTurn(turn: StreamTurn): void
  onState(state: ConnectionState, error?: string): void
}

const OPEN = 1
const MAX_BUFFER_SECONDS = 15
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000, 10000]
const MAX_RECONNECTS = 8

export class DeepgramStream {
  private socket: SocketLike | null = null
  private generation = 0
  private state: ConnectionState = 'idle'
  private stopping = false
  private paused = false
  private pending: Buffer[] = []
  private pendingBytes = 0
  private nova = new NovaTurnAssembler()
  private keepAlive: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  /** Audio seconds delivered before the current connection opened. */
  private connOffset = 0
  /** Cumulative seconds actually sent to Deepgram (usage). */
  audioSecondsSent = 0
  reconnectAttempts = 0
  /** (cumulative audio second, wall ms) checkpoints for latency measurement. */
  private sentMarks: [number, number][] = []
  private lastInterim: StreamTurn | null = null
  private closeWaiters: (() => void)[] = []

  constructor(
    readonly source: AudioSource,
    readonly options: StreamOptions,
    private readonly apiKey: string,
    private readonly cb: StreamCallbacks,
    private readonly factory: SocketFactory = defaultSocketFactory,
    private readonly now: () => number = Date.now
  ) {}

  get model(): TranscriptionModel {
    return this.options.model
  }
  get currentState(): ConnectionState {
    return this.state
  }

  start(): void {
    this.stopping = false
    this.connect()
  }

  private setState(s: ConnectionState, err?: string) {
    this.state = s
    this.cb.onState(s, err)
  }

  private connect(): void {
    const gen = ++this.generation
    this.nova = new NovaTurnAssembler()
    this.setState(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting')
    let socket: SocketLike
    try {
      socket = this.factory(buildStreamUrl(this.options), authHeaders(this.apiKey))
    } catch (e) {
      this.fail(`Could not open Deepgram connection: ${(e as Error).message}`)
      return
    }
    this.socket = socket
    let authFailed = false

    socket.on('unexpected-response', (_req, res) => {
      const code = res?.statusCode ?? 0
      if (code === 401 || code === 403) {
        authFailed = true
        this.fail('Deepgram rejected the API key (HTTP ' + code + '). Check it in Settings.')
      } else if (code === 400) {
        authFailed = true
        this.fail('Deepgram rejected the stream configuration (HTTP 400).')
      }
      socket.terminate()
    })
    socket.on('open', () => {
      if (gen !== this.generation) return
      this.reconnectAttempts = 0
      this.connOffset = this.audioSecondsSent
      this.setState(this.paused ? 'paused' : 'open')
      this.startKeepAlive()
      this.flushPending()
    })
    socket.on('message', (data, isBinary) => {
      if (gen !== this.generation || isBinary) return
      const raw = data.toString()
      const msgs = this.model === 'flux-general-en' ? [parseFluxMessage(raw)] : this.nova.parse(raw)
      for (const m of msgs) this.handle(m, gen)
    })
    socket.on('error', (err) => {
      if (gen !== this.generation) return
      console.warn(`[deepgram:${this.source}] socket error`, err.message)
    })
    socket.on('close', (code) => {
      if (gen !== this.generation) return
      this.stopKeepAlive()
      this.socket = null
      this.emitDanglingInterimAsFinal()
      const waiters = this.closeWaiters
      this.closeWaiters = []
      waiters.forEach((w) => w())
      if (this.stopping) {
        if (this.state !== 'error') this.setState('closed')
        return
      }
      if (authFailed) return
      this.scheduleReconnect(`connection closed (${code})`)
    })
  }

  private handle(m: ParsedMessage, gen: number): void {
    switch (m.kind) {
      case 'turn': {
        if (!m.text && m.status !== 'final') return
        const turn: StreamTurn = {
          turnKey: `${this.source}-${gen}-${m.turnIndex}`,
          status: m.status,
          text: m.text,
          start: this.connOffset + m.start,
          end: this.connOffset + m.end,
          latencyMs: null
        }
        if (m.status === 'final') {
          this.lastInterim = null
          if (!turn.text) return
          turn.latencyMs = this.latencyFor(turn.end)
        } else this.lastInterim = turn
        this.cb.onTurn(turn)
        return
      }
      case 'error':
        console.warn(`[deepgram:${this.source}] ${m.code}: ${m.description}`)
        // Server closes the socket after an Error; reconnect logic handles it.
        return
      case 'warning':
        console.warn(`[deepgram:${this.source}] warning ${m.code}: ${m.description}`)
        return
      default:
        return
    }
  }

  private latencyFor(endSec: number): number | null {
    // Find when the audio containing `endSec` was handed to the socket.
    for (const [sec, wall] of this.sentMarks) if (sec >= endSec) return Math.max(0, this.now() - wall)
    return null
  }

  /** When a connection ends mid-turn, keep what was heard rather than dropping it. */
  private emitDanglingInterimAsFinal(): void {
    if (this.model === 'nova-3') {
      for (const m of this.nova.flush()) this.handle(m, this.generation)
    }
    const t = this.lastInterim
    this.lastInterim = null
    if (t && t.text) this.cb.onTurn({ ...t, status: 'final', latencyMs: null })
  }

  private scheduleReconnect(reason: string): void {
    if (this.reconnectAttempts >= MAX_RECONNECTS) {
      this.fail(`Lost connection to Deepgram after ${MAX_RECONNECTS} attempts (${reason}).`)
      return
    }
    const delay = BACKOFF_MS[Math.min(this.reconnectAttempts, BACKOFF_MS.length - 1)]!
    this.reconnectAttempts++
    this.setState('reconnecting', reason)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.stopping) this.connect()
    }, delay)
  }

  private fail(msg: string): void {
    this.stopKeepAlive()
    this.stopping = true
    this.setState('error', msg)
  }

  private startKeepAlive(): void {
    this.stopKeepAlive()
    // Flux: WebSocket pings (KeepAlive JSON is rejected on /v2/listen). Nova: KeepAlive JSON.
    this.keepAlive = setInterval(() => {
      const s = this.socket
      if (!s || s.readyState !== OPEN) return
      if (this.model === 'flux-general-en') s.ping()
      else if (this.paused) s.send(CONTROL.novaKeepAlive)
    }, this.model === 'flux-general-en' ? 15000 : 4000)
    this.keepAlive.unref?.()
  }

  private stopKeepAlive(): void {
    if (this.keepAlive) clearInterval(this.keepAlive)
    this.keepAlive = null
  }

  sendAudio(pcm: Int16Array): void {
    if (this.paused || this.stopping) return
    const buf = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)
    if (this.socket && this.socket.readyState === OPEN && this.pending.length === 0) this.transmit(buf)
    else this.enqueue(buf)
  }

  private transmit(buf: Buffer): void {
    this.socket!.send(buf)
    this.audioSecondsSent += buf.byteLength / 2 / PCM_SAMPLE_RATE
    this.sentMarks.push([this.audioSecondsSent, this.now()])
    if (this.sentMarks.length > 1200) this.sentMarks.splice(0, 600)
  }

  private enqueue(buf: Buffer): void {
    this.pending.push(Buffer.from(buf)) // copy: caller may reuse memory
    this.pendingBytes += buf.byteLength
    const max = MAX_BUFFER_SECONDS * PCM_SAMPLE_RATE * 2
    while (this.pendingBytes > max && this.pending.length) this.pendingBytes -= this.pending.shift()!.byteLength
  }

  private flushPending(): void {
    while (this.pending.length && this.socket && this.socket.readyState === OPEN) this.transmit(this.pending.shift()!)
    this.pendingBytes = 0
  }

  pause(): void {
    this.paused = true
    if (this.model === 'flux-general-en' && this.socket?.readyState === OPEN) this.socket.send(CONTROL.fluxForceEndTurn)
    if (this.model === 'nova-3' && this.socket?.readyState === OPEN) this.socket.send(CONTROL.novaFinalize)
    if (this.state === 'open') this.setState('paused')
  }

  resume(): void {
    this.paused = false
    if (this.state === 'paused') this.setState('open')
  }

  /** Finish the current turn, close gracefully, and resolve when closed (max ~3 s). */
  async stop(): Promise<void> {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    const s = this.socket
    this.stopping = true
    this.paused = true
    this.pending = []
    this.pendingBytes = 0
    if (!s || s.readyState !== OPEN) {
      this.stopKeepAlive()
      if (s) s.terminate()
      this.socket = null
      this.emitDanglingInterimAsFinal()
      if (this.state !== 'error') this.setState('closed')
      return
    }
    const closed = new Promise<void>((resolve) => this.closeWaiters.push(resolve))
    if (this.model === 'flux-general-en') s.send(CONTROL.fluxForceEndTurn)
    s.send(CONTROL.closeStream)
    const timer = setTimeout(() => s.terminate(), 3000)
    await closed
    clearTimeout(timer)
  }
}
