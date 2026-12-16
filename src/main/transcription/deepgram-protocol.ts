/**
 * Pure Deepgram protocol helpers (no sockets), unit-tested with fixtures.
 * Verified against developers.deepgram.com on 2026-12-16:
 *  - Flux:   wss://api.deepgram.com/v2/listen?model=flux-general-en  (TurnInfo events)
 *  - Nova-3: wss://api.deepgram.com/v1/listen?model=nova-3          (Results / UtteranceEnd)
 * Auth: header "Authorization: Token <key>".
 */
import type { TranscriptionModel } from '@shared/transcript'

export const DEEPGRAM_HOST = 'api.deepgram.com'

export interface StreamOptions {
  model: TranscriptionModel
  sampleRate: number
  /** Flux only: 0.5..1.0, default 0.7. */
  eotThreshold?: number
  /** Flux only: 0.3..0.9. Enables EagerEndOfTurn / TurnResumed. */
  eagerEotThreshold?: number
  /** Flux only: 500..60000 ms. */
  eotTimeoutMs?: number
  /** Nova-3: ms of silence that ends an utterance (>= 1000). */
  utteranceEndMs?: number
  keyterms?: string[]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function buildStreamUrl(o: StreamOptions): string {
  const p = new URLSearchParams()
  p.set('model', o.model)
  p.set('encoding', 'linear16')
  p.set('sample_rate', String(o.sampleRate))
  if (o.model === 'flux-general-en') {
    if (o.eotThreshold !== undefined) p.set('eot_threshold', String(clamp(o.eotThreshold, 0.5, 1)))
    if (o.eagerEotThreshold !== undefined) p.set('eager_eot_threshold', String(clamp(o.eagerEotThreshold, 0.3, 0.9)))
    if (o.eotTimeoutMs !== undefined) p.set('eot_timeout_ms', String(Math.round(clamp(o.eotTimeoutMs, 500, 60000))))
  } else {
    p.set('interim_results', 'true')
    p.set('smart_format', 'true')
    p.set('punctuate', 'true')
    p.set('vad_events', 'true')
    p.set('endpointing', '300')
    p.set('utterance_end_ms', String(Math.max(1000, o.utteranceEndMs ?? 1200)))
  }
  for (const k of (o.keyterms ?? []).slice(0, 50)) {
    const t = k.trim()
    if (t) p.append('keyterm', t)
  }
  const path = o.model === 'flux-general-en' ? '/v2/listen' : '/v1/listen'
  return `wss://${DEEPGRAM_HOST}${path}?${p.toString()}`
}

export const authHeaders = (apiKey: string) => ({ Authorization: `Token ${apiKey}` })

/** Client control messages (text frames). */
export const CONTROL = {
  fluxForceEndTurn: JSON.stringify({ type: 'ForceEndTurn' }),
  closeStream: JSON.stringify({ type: 'CloseStream' }),
  novaKeepAlive: JSON.stringify({ type: 'KeepAlive' }),
  novaFinalize: JSON.stringify({ type: 'Finalize' })
}

export type ParsedMessage =
  | { kind: 'connected'; requestId: string }
  | {
      kind: 'turn'
      turnIndex: number
      status: 'interim' | 'eager' | 'resumed' | 'final'
      text: string
      /** Seconds relative to this connection's first audio. */
      start: number
      end: number
    }
  | { kind: 'warning'; code: string; description: string }
  | { kind: 'error'; code: string; description: string }
  | { kind: 'ignore' }

const num = (v: unknown, d = 0) => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : d
}

/** Flux /v2/listen messages. Stateless. */
export function parseFluxMessage(raw: string): ParsedMessage {
  let m: Record<string, unknown>
  try {
    m = JSON.parse(raw)
  } catch {
    return { kind: 'ignore' }
  }
  switch (m['type']) {
    case 'Connected':
      return { kind: 'connected', requestId: String(m['request_id'] ?? '') }
    case 'TurnInfo': {
      const words = Array.isArray(m['words']) ? (m['words'] as Record<string, unknown>[]) : []
      const first = words[0]
      const last = words[words.length - 1]
      const event = m['event']
      const status =
        event === 'EndOfTurn' ? 'final' : event === 'EagerEndOfTurn' ? 'eager' : event === 'TurnResumed' ? 'resumed' : 'interim'
      return {
        kind: 'turn',
        turnIndex: num(m['turn_index']),
        status,
        text: String(m['transcript'] ?? '').trim(),
        start: first && first['start'] !== undefined ? num(first['start']) : num(m['audio_window_start']),
        end: last && last['end'] !== undefined ? num(last['end']) : num(m['audio_window_end'])
      }
    }
    case 'Warning':
      return { kind: 'warning', code: String(m['code'] ?? ''), description: String(m['description'] ?? '') }
    case 'Error':
      return { kind: 'error', code: String(m['code'] ?? 'ERROR'), description: String(m['description'] ?? '') }
    default:
      return { kind: 'ignore' }
  }
}

/**
 * Nova-3 /v1/listen assembles is_final fragments into utterances. A turn is final
 * when Deepgram reports speech_final or an UtteranceEnd arrives.
 */
export class NovaTurnAssembler {
  private turnIndex = 0
  private committed: string[] = []
  private start: number | null = null
  private end = 0

  parse(raw: string): ParsedMessage[] {
    let m: Record<string, unknown>
    try {
      m = JSON.parse(raw)
    } catch {
      return []
    }
    if (m['type'] === 'Metadata') return [{ kind: 'connected', requestId: String(m['request_id'] ?? '') }]
    if (m['type'] === 'Error')
      return [{ kind: 'error', code: String(m['variant'] ?? m['code'] ?? 'ERROR'), description: String(m['description'] ?? m['message'] ?? '') }]
    if (m['type'] === 'UtteranceEnd') return this.flush()
    if (m['type'] !== 'Results') return []
    const channel = m['channel'] as { alternatives?: { transcript?: string }[] } | undefined
    const text = String(channel?.alternatives?.[0]?.transcript ?? '').trim()
    const segStart = num(m['start'])
    const segEnd = segStart + num(m['duration'])
    if (!text) return m['speech_final'] ? this.flush() : []
    if (this.start === null) this.start = segStart
    this.end = Math.max(this.end, segEnd)
    if (m['is_final']) {
      this.committed.push(text)
      if (m['speech_final']) return this.flush()
      return [this.event('interim', this.committed.join(' '))]
    }
    return [this.event('interim', [...this.committed, text].join(' '))]
  }

  private event(status: 'interim' | 'final', text: string): ParsedMessage {
    return { kind: 'turn', turnIndex: this.turnIndex, status, text, start: this.start ?? 0, end: this.end }
  }

  /** Emit the current utterance as final (also used when closing the stream). */
  flush(): ParsedMessage[] {
    if (this.committed.length === 0) {
      this.start = null
      return []
    }
    const ev = this.event('final', this.committed.join(' '))
    this.turnIndex++
    this.committed = []
    this.start = null
    return [ev]
  }
}

/** Validate a key with a lightweight authenticated GET. */
export async function validateDeepgramKey(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const res = await fetchImpl(`https://${DEEPGRAM_HOST}/v1/projects`, {
      headers: authHeaders(apiKey),
      signal: AbortSignal.timeout(10000)
    })
    if (res.ok) return { ok: true }
    if (res.status === 401 || res.status === 403) return { ok: false, reason: 'Deepgram rejected the API key.' }
    return { ok: false, reason: `Deepgram returned HTTP ${res.status}.` }
  } catch (e) {
    return { ok: false, reason: `Could not reach Deepgram: ${(e as Error).message}` }
  }
}
