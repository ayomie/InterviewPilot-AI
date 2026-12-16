import { describe, expect, it, vi } from 'vitest'
import { TranscriptionService } from '../src/main/transcription/service'
import type { TranscriptEvent } from '@shared/transcript'
import { fakeFactory, turnInfo } from './fake-socket'

function setup() {
  const { sockets, factory } = fakeFactory()
  const events: TranscriptEvent[] = []
  const svc = new TranscriptionService({ onEvent: (e) => events.push(e), onStatus: () => {} }, factory)
  svc.begin({ sources: ['system', 'mic'], model: 'flux-general-en', apiKey: 'k' })
  sockets.forEach((s) => s.open())
  const [sys, mic] = sockets
  return { svc, sys: sys!, mic: mic!, events }
}

describe('TranscriptionService', () => {
  it('labels speakers and analyses interviewer questions', () => {
    const { sys, mic, events } = setup()
    expect(sys.url).toContain('eager_eot_threshold=0.5') // eager only for interviewer
    expect(mic.url).not.toContain('eager_eot_threshold')
    sys.message(turnInfo('EndOfTurn', 0, 'What is your experience with SQL?'))
    mic.message(turnInfo('EndOfTurn', 0, 'I have used SQL daily', 2, 3))
    expect(events.map((e) => [e.speaker, e.status])).toEqual([['interviewer', 'final'], ['me', 'final']])
    expect(events[0]!.question?.isQuestion).toBe(true)
    expect(events[1]!.question).toBeUndefined()
  })

  it('emits each final once and drops replays and mic echo', () => {
    const { sys, mic, events } = setup()
    sys.message(turnInfo('EndOfTurn', 0, 'Tell me about Brightlane please'))
    sys.message(turnInfo('EndOfTurn', 0, 'Tell me about Brightlane please')) // duplicate final
    mic.message(turnInfo('EndOfTurn', 0, 'tell me about bright lane please')) // speaker bleed into mic
    const finals = events.filter((e) => e.status === 'final')
    expect(finals.filter((e) => e.text).length).toBe(1)
    expect(finals.at(-1)).toMatchObject({ speaker: 'me', text: '' }) // UI removal signal
  })

  it('drops mic pickup of a mock question the app read aloud, keeps the real answer', () => {
    const { svc, mic, events } = setup()
    svc.noteSpokenPrompt('Could you tell me about your professional background?')
    mic.message(turnInfo('EndOfTurn', 0, 'could you tell me about your professional background', 0, 3))
    mic.message(turnInfo('EndOfTurn', 1, 'I studied computer science and then data science.', 4, 8))
    const texts = events.filter((e) => e.status === 'final' && e.text).map((e) => e.text)
    expect(texts).toEqual(['I studied computer science and then data science.'])
  })

  it('marks follow-ups relative to the previous interviewer question', () => {
    const { sys, events } = setup()
    sys.message(turnInfo('EndOfTurn', 0, 'Tell me about a project you led.', 0, 2))
    sys.message(turnInfo('EndOfTurn', 1, 'And what was the outcome?', 10, 11))
    expect(events.at(-1)!.question).toMatchObject({ isQuestion: true, isFollowUp: true })
  })

  it('end closes every connection and reports usage', async () => {
    vi.useFakeTimers()
    const { svc, sys } = setup()
    svc.onFrame('system', new Int16Array(16000))
    const p = svc.end()
    await vi.runAllTimersAsync()
    const usage = await p
    expect(usage.system).toBeCloseTo(1)
    expect(sys.sent).toContain('{"type":"CloseStream"}')
    expect(svc.active).toBe(false)
    vi.useRealTimers()
  })
})
