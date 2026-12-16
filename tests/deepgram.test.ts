import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildStreamUrl, NovaTurnAssembler, parseFluxMessage, validateDeepgramKey } from '../src/main/transcription/deepgram-protocol'
import { DeepgramStream, type StreamTurn } from '../src/main/transcription/deepgram-stream'
import { fakeFactory, turnInfo } from './fake-socket'

describe('buildStreamUrl', () => {
  it('Flux uses /v2/listen with flux params only', () => {
    const u = new URL(buildStreamUrl({ model: 'flux-general-en', sampleRate: 16000, eotThreshold: 0.8, eagerEotThreshold: 0.5, eotTimeoutMs: 5000, keyterms: ['Pandas', 'Power BI', ' '] }))
    expect(u.origin + u.pathname).toBe('wss://api.deepgram.com/v2/listen')
    expect(u.searchParams.get('model')).toBe('flux-general-en')
    expect(u.searchParams.get('encoding')).toBe('linear16')
    expect(u.searchParams.get('sample_rate')).toBe('16000')
    expect(u.searchParams.get('eot_threshold')).toBe('0.8')
    expect(u.searchParams.get('eager_eot_threshold')).toBe('0.5')
    expect(u.searchParams.getAll('keyterm')).toEqual(['Pandas', 'Power BI'])
    expect(u.searchParams.has('interim_results')).toBe(false)
  })
  it('clamps out-of-range Flux thresholds', () => {
    const u = new URL(buildStreamUrl({ model: 'flux-general-en', sampleRate: 16000, eotThreshold: 2, eagerEotThreshold: 0.1, eotTimeoutMs: 10 }))
    expect(u.searchParams.get('eot_threshold')).toBe('1')
    expect(u.searchParams.get('eager_eot_threshold')).toBe('0.3')
    expect(u.searchParams.get('eot_timeout_ms')).toBe('500')
  })
  it('Nova-3 uses /v1/listen with interim results and utterance end', () => {
    const u = new URL(buildStreamUrl({ model: 'nova-3', sampleRate: 16000 }))
    expect(u.pathname).toBe('/v1/listen')
    expect(u.searchParams.get('interim_results')).toBe('true')
    expect(u.searchParams.get('utterance_end_ms')).toBe('1200')
    expect(u.searchParams.has('eot_threshold')).toBe(false)
  })
})

describe('parseFluxMessage', () => {
  it('maps TurnInfo events to statuses and word timings', () => {
    expect(parseFluxMessage(JSON.stringify(turnInfo('Update', 0, 'hello there', 1, 2)))).toMatchObject({ kind: 'turn', status: 'interim', text: 'hello there', start: 1, turnIndex: 0 })
    expect(parseFluxMessage(JSON.stringify(turnInfo('EagerEndOfTurn', 0, 'hi')))).toMatchObject({ status: 'eager' })
    expect(parseFluxMessage(JSON.stringify(turnInfo('TurnResumed', 0, 'hi')))).toMatchObject({ status: 'resumed' })
    expect(parseFluxMessage(JSON.stringify(turnInfo('EndOfTurn', 3, 'done now')))).toMatchObject({ status: 'final', turnIndex: 3 })
  })
  it('parses string-typed numbers, errors and junk', () => {
    expect(parseFluxMessage(JSON.stringify({ ...turnInfo('Update', 0, ''), audio_window_start: '1.5', audio_window_end: '2' }))).toMatchObject({ start: 1.5, end: 2 })
    expect(parseFluxMessage('{"type":"Error","sequence_id":1,"code":"INACTIVE_CLIENT","description":"x"}')).toEqual({ kind: 'error', code: 'INACTIVE_CLIENT', description: 'x' })
    expect(parseFluxMessage('{"type":"Connected","request_id":"abc","sequence_id":0}')).toEqual({ kind: 'connected', requestId: 'abc' })
    expect(parseFluxMessage('not json')).toEqual({ kind: 'ignore' })
  })
})

describe('NovaTurnAssembler', () => {
  const results = (transcript: string, isFinal: boolean, speechFinal: boolean, start: number) =>
    JSON.stringify({ type: 'Results', is_final: isFinal, speech_final: speechFinal, start, duration: 1, channel: { alternatives: [{ transcript }] } })
  it('assembles finals into one utterance and closes on speech_final', () => {
    const a = new NovaTurnAssembler()
    expect(a.parse(results('tell me', false, false, 0))[0]).toMatchObject({ status: 'interim', text: 'tell me' })
    a.parse(results('tell me about', true, false, 0))
    expect(a.parse(results('your role', false, false, 1))[0]).toMatchObject({ status: 'interim', text: 'tell me about your role' })
    const out = a.parse(results('your role?', true, true, 1))
    expect(out[0]).toMatchObject({ status: 'final', text: 'tell me about your role?', start: 0, end: 2, turnIndex: 0 })
    expect(a.parse(results('next', true, true, 3))[0]).toMatchObject({ turnIndex: 1 })
  })
  it('closes on UtteranceEnd and ignores empty finals', () => {
    const a = new NovaTurnAssembler()
    a.parse(results('hello', true, false, 0))
    expect(a.parse('{"type":"UtteranceEnd","channel":[0],"last_word_end":1}')[0]).toMatchObject({ status: 'final', text: 'hello' })
    expect(a.parse('{"type":"UtteranceEnd"}')).toEqual([])
  })
})

describe('validateDeepgramKey', () => {
  it('maps responses', async () => {
    const f = (status: number) => (async () => new Response('{}', { status })) as unknown as typeof fetch
    expect(await validateDeepgramKey('k', f(200))).toEqual({ ok: true })
    expect(await validateDeepgramKey('k', f(401))).toMatchObject({ ok: false, reason: expect.stringMatching(/rejected/) })
    const boom = (async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch
    expect(await validateDeepgramKey('k', boom)).toMatchObject({ ok: false, reason: expect.stringMatching(/offline/) })
  })
})

describe('DeepgramStream', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const pcm = (ms: number) => new Int16Array((16000 * ms) / 1000).fill(100)
  const setup = (model: 'flux-general-en' | 'nova-3' = 'flux-general-en') => {
    const { sockets, factory } = fakeFactory()
    const turns: StreamTurn[] = []
    const states: string[] = []
    const s = new DeepgramStream('system', { model, sampleRate: 16000 }, 'secret-key', { onTurn: (t) => turns.push(t), onState: (st, err) => states.push(err ? `${st}:${err}` : st) }, factory)
    return { s, sockets, turns, states }
  }

  it('sends the key in the Authorization header and audio as binary', () => {
    const { s, sockets } = setup()
    s.start()
    expect(sockets[0]!.headers).toEqual({ Authorization: 'Token secret-key' })
    sockets[0]!.open()
    s.sendAudio(pcm(100))
    expect(sockets[0]!.audioBytes).toBe(3200)
    expect(s.audioSecondsSent).toBeCloseTo(0.1)
  })

  it('buffers audio before open and flushes it in order', () => {
    const { s, sockets } = setup()
    s.start()
    s.sendAudio(pcm(100))
    s.sendAudio(pcm(100))
    expect(sockets[0]!.audioBytes).toBe(0)
    sockets[0]!.open()
    expect(sockets[0]!.audioBytes).toBe(6400)
  })

  it('emits interim and final turns with a cumulative timeline across reconnects', () => {
    const { s, sockets, turns, states } = setup()
    s.start()
    sockets[0]!.open()
    s.sendAudio(pcm(1000))
    sockets[0]!.message(turnInfo('Update', 0, 'what is', 0.2, 0.6))
    sockets[0]!.message(turnInfo('EndOfTurn', 0, 'what is pandas', 0.2, 0.9))
    expect(turns.map((t) => t.status)).toEqual(['interim', 'final'])
    expect(turns[1]!.latencyMs).not.toBeNull()
    // network drop mid-turn: the dangling interim is kept as final
    sockets[0]!.message(turnInfo('Update', 1, 'and why', 0.95, 1))
    sockets[0]!.serverClose(1006)
    expect(turns.at(-1)).toMatchObject({ status: 'final', text: 'and why' })
    expect(states).toContain('reconnecting:connection closed (1006)')
    s.sendAudio(pcm(500)) // buffered while reconnecting
    vi.advanceTimersByTime(600)
    expect(sockets.length).toBe(2)
    sockets[1]!.open()
    expect(sockets[1]!.audioBytes).toBe(16000)
    sockets[1]!.message(turnInfo('EndOfTurn', 0, 'tell me more', 0.1, 0.4))
    const last = turns.at(-1)!
    expect(last.turnKey).not.toBe(turns[1]!.turnKey) // new generation, distinct key
    expect(last.start).toBeCloseTo(1.1) // 1.0 s delivered before reconnect + 0.1
  })

  it('does not retry on authentication failure', () => {
    const { s, sockets, states } = setup()
    s.start()
    sockets[0]!.reject(401)
    vi.advanceTimersByTime(20000)
    expect(sockets.length).toBe(1)
    expect(states.at(-1)).toMatch(/^error:Deepgram rejected the API key/)
  })

  it('gives up after repeated failures', () => {
    const { s, sockets, states } = setup()
    s.start()
    for (let i = 0; i < 20; i++) {
      sockets.at(-1)!.serverClose(1006)
      vi.advanceTimersByTime(11000)
    }
    expect(sockets.length).toBe(9)
    expect(states.at(-1)).toMatch(/^error:Lost connection/)
  })

  it('Flux keep-alive uses pings, never KeepAlive JSON', () => {
    const { s, sockets } = setup()
    s.start()
    sockets[0]!.open()
    s.pause()
    vi.advanceTimersByTime(31000)
    expect(sockets[0]!.pings).toBe(2)
    expect(sockets[0]!.sent.some((d) => typeof d === 'string' && d.includes('KeepAlive'))).toBe(false)
  })

  it('Nova keep-alive sends KeepAlive JSON while paused', () => {
    const { s, sockets } = setup('nova-3')
    s.start()
    sockets[0]!.open()
    s.pause()
    vi.advanceTimersByTime(8100)
    expect(sockets[0]!.sent.filter((d) => d === '{"type":"KeepAlive"}').length).toBe(2)
  })

  it('pause drops audio; resume sends again', () => {
    const { s, sockets } = setup()
    s.start()
    sockets[0]!.open()
    s.pause()
    s.sendAudio(pcm(100))
    expect(sockets[0]!.audioBytes).toBe(0)
    s.resume()
    s.sendAudio(pcm(100))
    expect(sockets[0]!.audioBytes).toBe(3200)
  })

  it('stop ends the turn, sends CloseStream and resolves when closed', async () => {
    const { s, sockets, states } = setup()
    s.start()
    sockets[0]!.open()
    const p = s.stop()
    expect(sockets[0]!.sent).toEqual(['{"type":"ForceEndTurn"}', '{"type":"CloseStream"}'])
    await vi.runAllTimersAsync()
    await p
    expect(states.at(-1)).toBe('closed')
    vi.advanceTimersByTime(20000)
    expect(sockets.length).toBe(1) // no reconnect after stop
  })
})
