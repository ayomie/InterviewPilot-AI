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
    vi.useFakeTimers()
    const { sys, mic, events } = setup()
    expect(sys.url).toContain('eager_eot_threshold=0.5') // eager only for interviewer
    expect(mic.url).not.toContain('eager_eot_threshold')
    sys.message(turnInfo('EndOfTurn', 0, 'What is your experience with SQL?'))
    mic.message(turnInfo('EndOfTurn', 0, 'I have used SQL daily', 2, 3))
    vi.advanceTimersByTime(TranscriptionService.MIC_HOLD_MS)
    vi.useRealTimers()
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

  it('drops mic echo that finishes before the interviewer channel', () => {
    vi.useFakeTimers()
    const { sys, mic, events } = setup()
    mic.message(turnInfo('EndOfTurn', 0, 'How would you handle a stakeholder who keeps changing requirements?', 0, 4))
    sys.message(turnInfo('EndOfTurn', 0, 'How would you handle a stakeholder who keeps changing the requirements?', 0, 4))
    vi.advanceTimersByTime(TranscriptionService.MIC_HOLD_MS)
    vi.useRealTimers()
    const finals = events.filter((e) => e.status === 'final' && e.text)
    expect(finals.map((e) => e.speaker)).toEqual(['interviewer'])
  })

  it('drops mic fragments of the interviewer question but keeps short replies', () => {
    vi.useFakeTimers()
    const { sys, mic, events } = setup()
    mic.message(turnInfo('EndOfTurn', 0, 'What does a p value tell you?', 0, 2))
    sys.message(turnInfo('EndOfTurn', 0, 'What does a p value tell you, and what are its limitations?', 0, 4))
    mic.message(turnInfo('EndOfTurn', 1, 'and what are its limitations?', 2, 4))
    mic.message(turnInfo('EndOfTurn', 2, 'Yes, what?', 5, 6))
    vi.advanceTimersByTime(TranscriptionService.MIC_HOLD_MS)
    vi.useRealTimers()
    const finals = events.filter((e) => e.status === 'final' && e.text)
    expect(finals.map((e) => [e.speaker, e.text])).toEqual([
      ['interviewer', 'What does a p value tell you, and what are its limitations?'],
      ['me', 'Yes, what?']
    ])
  })

  it('drops mic pickup of a mock question the app read aloud, keeps the real answer', () => {
    vi.useFakeTimers()
    const { svc, mic, events } = setup()
    svc.noteSpokenPrompt('Could you tell me about your professional background?')
    mic.message(turnInfo('EndOfTurn', 0, 'could you tell me about your professional background', 0, 3))
    mic.message(turnInfo('EndOfTurn', 1, 'I studied computer science and then data science.', 4, 8))
    vi.advanceTimersByTime(TranscriptionService.MIC_HOLD_MS)
    vi.useRealTimers()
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
