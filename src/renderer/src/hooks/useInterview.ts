/**
 * Live interview state for the renderer: owns audio capture for the session,
 * subscribes to transcript/answer events from main, and exposes controls.
 * Module-level store so every screen sees the same session.
 */
import { useSyncExternalStore } from 'react'
import type { AnswerEvent } from '@shared/ai'
import type { InterviewState } from '@shared/events'
import type { Settings } from '@shared/ipc'
import type { TranscriptEvent, TranscriptionStatus } from '@shared/transcript'
import { errorMessage, invoke, onAppEvent } from '../api'
import { AudioCapture } from '../audio/capture'

export interface AnswerView {
  answerId: string
  question: string
  mode: AnswerEvent['mode']
  category: AnswerEvent['category']
  isFollowUp: boolean
  text: string
  status: AnswerEvent['status']
  model: string
  evidence: NonNullable<AnswerEvent['evidence']>
  noEvidence: boolean
  firstTokenMs?: number
  totalMs?: number
  usage?: AnswerEvent['usage']
  error?: string
  segmentId: number | null
  speculative?: boolean
}

export interface InterviewStore {
  state: InterviewState
  turns: TranscriptEvent[]
  statuses: Record<string, TranscriptionStatus>
  answers: AnswerView[]
  error: string | null
  starting: boolean
}

const idle: InterviewState = { status: 'idle', sessionId: null, kind: 'live', startedAt: null, sources: [], transcription: [] }
let store: InterviewStore = { state: idle, turns: [], statuses: {}, answers: [], error: null, starting: false }
const listeners = new Set<() => void>()
const capture = new AudioCapture()
export const sharedCapture = capture

function set(patch: Partial<InterviewStore>) {
  store = { ...store, ...patch }
  listeners.forEach((l) => l())
}

function upsertTurn(ev: TranscriptEvent) {
  const turns = store.turns.slice()
  const i = turns.findIndex((t) => t.turnKey === ev.turnKey)
  if (ev.status === 'final' && !ev.text) {
    // Duplicate suppressed in main: remove the interim bubble.
    if (i >= 0) turns.splice(i, 1)
  } else if (i >= 0) turns[i] = ev
  else turns.push(ev)
  turns.sort((a, b) => a.startMs - b.startMs)
  set({ turns })
}

function upsertAnswer(ev: AnswerEvent) {
  const answers = store.answers.slice()
  let i = answers.findIndex((a) => a.answerId === ev.answerId)
  if (i < 0) {
    answers.push({
      answerId: ev.answerId,
      question: ev.question,
      mode: ev.mode,
      category: ev.category,
      isFollowUp: ev.isFollowUp,
      text: '',
      status: ev.status,
      model: ev.model,
      evidence: ev.evidence ?? [],
      noEvidence: !!ev.noEvidence,
      segmentId: ev.segmentId,
      speculative: ev.speculative
    })
    i = answers.length - 1
  }
  const a = { ...answers[i]! }
  if (ev.status === 'delta' && ev.delta) a.text += ev.delta
  if (ev.text !== undefined) a.text = ev.text
  if (ev.evidence) a.evidence = ev.evidence
  if (ev.noEvidence !== undefined) a.noEvidence = ev.noEvidence
  if (ev.status !== 'delta') a.status = ev.status
  else if (a.status === 'started') a.status = 'delta'
  a.firstTokenMs = ev.firstTokenMs ?? a.firstTokenMs
  a.totalMs = ev.totalMs ?? a.totalMs
  a.usage = ev.usage ?? a.usage
  a.error = ev.error ?? a.error
  a.speculative = ev.speculative ?? a.speculative
  answers[i] = a
  set({ answers })
}

let subscribed = false
function ensureSubscribed() {
  if (subscribed) return
  subscribed = true
  onAppEvent((e) => {
    switch (e.type) {
      case 'transcript':
        upsertTurn(e.payload)
        break
      case 'speaker-changed':
        set({ turns: store.turns.map((t) => (t.segmentId === e.payload.segmentId ? { ...t, speaker: e.payload.speaker } : t)) })
        break
      case 'transcription-status':
        set({ statuses: { ...store.statuses, [e.payload.source]: e.payload } })
        break
      case 'interview-state':
        set({ state: e.payload })
        if (e.payload.status === 'idle' && capture.running) void capture.stop()
        break
      case 'answer':
        upsertAnswer(e.payload)
        break
    }
  })
  void invoke('interview:state').then((state) => set({ state }))
  capture.onEnded = (src) =>
    set({ error: `The ${src === 'system' ? 'interviewer audio' : 'microphone'} stream stopped unexpectedly. Stop and restart the session.` })
}

export interface StartOptions {
  kind: 'live' | 'mock'
  jobProfileId: number | null
  title: string | null
  consent: { participants: boolean; employer: boolean }
  /** Override sources (mock interviews use the mic only). */
  sources?: ('system' | 'mic')[]
}

export async function startInterview(opts: StartOptions, settings: Settings): Promise<boolean> {
  ensureSubscribed()
  set({ error: null, starting: true, turns: [], answers: [], statuses: {} })
  const useSystem = settings['audio.systemSource'] === 'native' || !!settings['audio.systemDeviceId']
  const sources = opts.sources ?? [...(useSystem ? ['system' as const] : []), ...(settings['audio.micEnabled'] ? ['mic' as const] : [])]
  if (sources.length === 0) {
    set({ starting: false, error: 'No audio source is enabled. Check Audio Configuration.' })
    return false
  }
  try {
    const state = await invoke('interview:start', { ...opts, sources })
    set({ state })
    await capture.start({
      system: !sources.includes('system')
        ? null
        : settings['audio.systemSource'] === 'native'
          ? { mode: 'native' }
          : { mode: 'device', deviceId: settings['audio.systemDeviceId']! },
      mic: sources.includes('mic') ? { deviceId: settings['audio.micDeviceId'] } : null
    })
    set({ starting: false })
    return true
  } catch (e) {
    await capture.stop()
    await invoke('interview:stop').catch(() => {})
    set({ starting: false, error: errorMessage(e) })
    return false
  }
}

export async function pauseInterview() {
  set({ state: await invoke('interview:pause') })
}
export async function resumeInterview() {
  set({ state: await invoke('interview:resume') })
}
export async function stopInterview(): Promise<number | null> {
  await capture.stop()
  const r = await invoke('interview:stop')
  set({ state: r })
  return r.endedSessionId
}
/** Load what has already happened in the running session (used by the compact window). */
export async function seedFromActiveSession(): Promise<void> {
  ensureSubscribed()
  const state = await invoke('interview:state')
  set({ state })
  if (!state.sessionId) return
  const h = await invoke('history:get', { id: state.sessionId })
  const turns: TranscriptEvent[] = h.segments.map((s) => ({
    turnKey: (s['turn_key'] as string) ?? `seg-${s['id']}`,
    source: (s['source'] as 'system' | 'mic') ?? 'system',
    speaker: s['speaker'] as 'interviewer' | 'me',
    status: 'final',
    text: s['text'] as string,
    startMs: (s['start_ms'] as number) ?? 0,
    endMs: (s['end_ms'] as number) ?? 0,
    segmentId: s['id'] as number,
    question: s['question_json'] ? JSON.parse(s['question_json'] as string) : undefined
  }))
  const answers: AnswerView[] = h.answers
    .filter((a) => a['status'] === 'complete')
    .map((a) => ({
      answerId: `db-${a['id']}`,
      question: a['question'] as string,
      mode: a['mode'] as AnswerView['mode'],
      category: (a['category'] as AnswerView['category']) ?? 'general',
      isFollowUp: false,
      text: (a['answer'] as string) ?? '',
      status: 'done',
      model: (a['model'] as string) ?? '',
      evidence: a['evidence_json'] ? (JSON.parse(a['evidence_json'] as string).refs ?? []) : [],
      noEvidence: false,
      segmentId: (a['segment_id'] as number) ?? null,
      firstTokenMs: (a['first_token_ms'] as number) ?? undefined
    }))
  const seen = new Set(store.turns.map((t) => t.turnKey))
  set({ turns: [...turns.filter((t) => !seen.has(t.turnKey)), ...store.turns].sort((a, b) => a.startMs - b.startMs), answers: [...answers, ...store.answers] })
}

export function clearInterviewError() {
  set({ error: null })
}

export function useInterview(): InterviewStore {
  ensureSubscribed()
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => store
  )
}
