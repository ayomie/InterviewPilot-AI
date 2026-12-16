import { useEffect, useRef, useState } from 'react'
import type { TranscriptEvent } from '@shared/transcript'
import { invoke } from '../api'
import { AnswerCard, AskBox } from '../components/AnswerPanel'
import { Icon } from '../components/icons'
import { Badge, Button, Card, cx, Empty, formatDuration, IconButton, LevelBars, Notice, StatusDot, Waveform } from '../components/ui'
import { plural } from '../components/ui'
import { clearInterviewError, pauseInterview, resumeInterview, sharedCapture, stopInterview, useInterview } from '../hooks/useInterview'
import { useAudioDevices } from '../hooks/useAudio'
import { navigate, updateSetting, useSettings } from '../lib/store'
import { CoachPanel, Collapsible, ViewModeBar } from '../components/FocusLayout'

export function useTicker(ms = 1000): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

export function useCaptureLevels() {
  const [lv, setLv] = useState({ ...sharedCapture.levels })
  useEffect(() => {
    const id = setInterval(() => setLv({ ...sharedCapture.levels }), 150)
    return () => clearInterval(id)
  }, [])
  return lv
}

function clock(ms: number, startedAt: number | null) {
  if (!startedAt) return ''
  return new Date(startedAt + ms).toLocaleTimeString('en-GB')
}

/** Speaker name; click to correct it when a turn was labelled wrongly. */
export function SpeakerLabel({ me, segmentId, onChange }: { me: boolean; segmentId?: number; onChange: (speaker: 'interviewer' | 'me') => void }) {
  const name = me ? 'Candidate' : 'Interviewer'
  if (!segmentId) return <span className="font-semibold">{name}</span>
  return (
    <button className={cx('rounded px-1 font-semibold hover:bg-elevated', me ? 'text-accent' : '')} title={`Labelled wrongly? Click to mark as ${me ? 'Interviewer' : 'Candidate'}`} onClick={() => onChange(me ? 'interviewer' : 'me')}>
      {name}
    </button>
  )
}

export function TranscriptList({ turns, startedAt, big = false }: { turns: TranscriptEvent[]; startedAt: number | null; big?: boolean }) {
  const end = useRef<HTMLDivElement>(null)
  const last = turns.at(-1)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [turns.length, last?.text])
  return (
    <div className="space-y-4" data-selectable>
      {turns.map((t) => {
        const me = t.speaker === 'me'
        return (
          <div key={t.turnKey}>
            <div className="mb-1.5 flex items-center gap-2 text-sm">
              <span className="grid size-7 place-items-center rounded-full bg-elevated text-muted"><Icon name="user" size={14} /></span>
              <SpeakerLabel me={me} segmentId={t.segmentId} onChange={(sp) => t.segmentId && invoke('interview:setSpeaker', { segmentId: t.segmentId, speaker: sp })} />
              <span className="text-muted">{clock(t.startMs, startedAt)}</span>
              {t.status !== 'final' && <span className="text-xs text-muted italic">speaking…</span>}
              {t.question?.isQuestion && t.status === 'final' && <Badge tone="accent">Question · {t.question.category}{t.question.isFollowUp ? ' · follow-up' : ''}</Badge>}
            </div>
            <div className={cx('rounded-xl border px-4 py-3 leading-relaxed', big ? 'text-[16px]' : 'text-[15px]', me ? 'border-accent/30 bg-primary/10' : 'border-line bg-elevated/50', t.status !== 'final' && 'opacity-75')}>{t.text}</div>
          </div>
        )
      })}
      <div ref={end} />
    </div>
  )
}

export default function LiveInterview() {
  const iv = useInterview()
  const dev = useAudioDevices()
  const levels = useCaptureLevels()
  const now = useTicker()
  const [stopping, setStopping] = useState(false)
  const active = iv.state.status === 'active'
  const paused = iv.state.status === 'paused'
  const live = active || paused
  const answers = iv.answers
  const current = answers.at(-1)
  const sys = iv.statuses['system']
  const mic = iv.statuses['mic']
  const elapsed = iv.state.startedAt ? now - iv.state.startedAt : 0
  const settings = useSettings()
  const font = settings?.['ui.coachFont'] ?? 16
  const openArea = useRef<HTMLDivElement>(null)

  async function stop() {
    setStopping(true)
    const id = await stopInterview()
    setStopping(false)
    if (id) navigate('summary', { id })
  }

  const statusRow = (name: string, sub: string, icon: 'mic' | 'speaker', on: boolean, st: typeof sys) => (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-elevated/40 px-3 py-3">
      <span className="grid size-9 place-items-center rounded-lg bg-panel text-muted"><Icon name={icon} /></span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{name}</div>
        <div className="truncate text-xs text-muted">{st ? `${st.state}${st.reconnectAttempts ? ` · reconnects ${st.reconnectAttempts}` : ''}${st.lastFinalLatencyMs ? ` · ${st.lastFinalLatencyMs} ms` : ''}` : sub}</div>
        {st?.error && <div className="text-xs text-danger">{st.error}</div>}
      </div>
      {on ? <Icon name="checkCircle" className={st?.state === 'open' ? 'text-success' : 'text-warning'} /> : <span className="text-xs text-muted">Off</span>}
    </div>
  )

  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col gap-4">
      <div className="relative min-h-0 flex-1">
        <div className="flex h-full gap-4">
          <Collapsible collapsed={!!settings?.['ui.audioCollapsed']} onToggle={() => updateSetting('ui.audioCollapsed', !settings?.['ui.audioCollapsed'])} title="Audio & Permissions" icon="speaker" className="w-[260px] shrink-0">
            <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto">
              <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4 pr-10">
                <StatusDot tone={active ? 'danger' : paused ? 'warning' : 'muted'} />
                <div>
                  <div className="text-lg font-semibold">Live Interview</div>
                  <div className="text-sm text-muted">{active ? 'Listening and analysing in real time' : paused ? 'Paused: no audio is being sent' : 'Not running'}</div>
                </div>
              </div>
              <Card title="Audio & Permissions" bodyClass="space-y-3">
                {statusRow('System Audio', 'Meeting audio (Teams, Zoom, browser)', 'speaker', iv.state.sources.includes('system'), sys)}
                {statusRow('Microphone', 'Your voice', 'mic', iv.state.sources.includes('mic'), mic)}
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted">Microphone permission</span>
                  <span className={dev.perm?.microphone === 'granted' ? 'text-success' : 'text-warning'}>{dev.perm?.microphone ?? '…'}</span>
                </div>
                <div className="pt-1">
                  <div className="mb-2 text-sm font-semibold">Audio Levels</div>
                  <div className="flex items-center justify-between gap-3 text-sm"><span className="text-muted">System</span><LevelBars rms={levels.system?.rms} /></div>
                  <div className="mt-2 flex items-center justify-between gap-3 text-sm"><span className="text-muted">Mic (Candidate)</span><LevelBars rms={levels.mic?.rms} /></div>
                </div>
                <Button size="sm" variant="ghost" icon="sliders" onClick={() => navigate('audio')} disabled={live}>Audio configuration</Button>
              </Card>
              <div className="rounded-2xl border border-accent/30 bg-primary/10 p-4 text-sm">
                <div className="mb-1 flex items-center gap-2 font-semibold"><Icon name="shieldCheck" className="text-accent" />Privacy & Consent</div>
                <p className="text-ink/80">Audio is streamed to Deepgram for transcription and never saved. Questions and the relevant verified evidence are sent to Claude. Transcripts stay on this Mac.</p>
              </div>
            </div>
          </Collapsible>

          {/* Open area: in Transparent mode the meeting shows through here. */}
          <div ref={openArea} className="min-w-0 flex-1" />

          <Collapsible collapsed={!!settings?.['ui.transcriptCollapsed']} onToggle={() => updateSetting('ui.transcriptCollapsed', !settings?.['ui.transcriptCollapsed'])} title="Live Transcription" icon="file" className="w-[340px] shrink-0">
            <section className="flex h-full min-h-0 flex-col rounded-2xl border border-line bg-card">
              <div className="flex items-center justify-between gap-2 px-5 pt-4 pr-12">
                <div className="flex items-center gap-3">
                  <Icon name="file" size={22} className="text-accent" />
                  <div><div className="text-lg font-semibold">Live Transcription</div><div className="text-sm text-muted">Real-time conversation</div></div>
                </div>
                {live && <Badge tone={active ? 'success' : 'warning'}>{active ? 'Live' : 'Paused'} · {formatDuration(elapsed)}</Badge>}
              </div>
              <Waveform active={active && (levels.system?.peak ?? 0) > 0.003} className="mx-5 my-2" />
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
                {iv.turns.length === 0 ? (
                  <Empty icon="chat" title={live ? 'Waiting for speech…' : 'No interview running'} action={!live ? <Button icon="play" onClick={() => navigate('setup')}>Set up an interview</Button> : undefined}>
                    {live ? 'The transcript appears here as people speak.' : 'Start from Interview Setup, where you confirm consent and choose your audio.'}
                  </Empty>
                ) : (
                  <TranscriptList turns={iv.turns} startedAt={iv.state.startedAt} />
                )}
              </div>
              <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-sm">
                <StatusDot tone={active ? 'success' : 'muted'} />
                <span className="font-medium">{active ? 'Listening…' : paused ? 'Paused' : 'Idle'}</span>
                <span className="truncate text-muted">{active ? `Deepgram ${sys?.model ?? mic?.model ?? ''}` : ''}</span>
              </div>
            </section>
          </Collapsible>
        </div>

        <CoachPanel status={iv.state.status} title="AI Answer Suggestions" footer={<AskBox />} anchor={openArea}>
          {current ? (
            <AnswerCard a={current} fontSize={font} />
          ) : (
            <Empty icon="sparkles" title="No answer yet">When the interviewer asks a question, a draft answer streams in here. You can also type a question below. Drag this panel by its header to move it, or from the corner to resize it.</Empty>
          )}
          {answers.length > 1 && (
            <details className="mt-5 rounded-xl border border-line">
              <summary className="cursor-pointer px-4 py-2.5 text-sm text-muted">Earlier answers ({answers.length - 1})</summary>
              <div className="space-y-5 p-4">{answers.slice(0, -1).reverse().map((a) => <AnswerCard key={a.answerId} a={a} fontSize={font} />)}</div>
            </details>
          )}
        </CoachPanel>
      </div>

      {iv.error && (
        <Notice tone="error">
          {iv.error} <button className="ml-2 underline" onClick={clearInterviewError}>Dismiss</button>
        </Notice>
      )}

      <div className="flex items-center gap-4 rounded-2xl border border-line bg-card px-5 py-3">
        <span className="grid size-11 place-items-center rounded-xl bg-elevated text-accent"><Icon name="wave" size={22} /></span>
        <div className="flex-1">
          <div className="font-semibold">Live Session</div>
          <div className="text-sm text-muted">{live ? `${plural(iv.turns.filter((t) => t.question?.isQuestion && t.status === 'final').length, 'question')} detected · ${plural(answers.length, 'answer')}` : 'Ready when you are'}</div>
        </div>
        {!live ? (
          <Button size="lg" icon="play" onClick={() => navigate('setup')}>Start</Button>
        ) : (
          <>
            {active ? <Button size="lg" variant="secondary" icon="pause" onClick={pauseInterview}>Pause</Button> : <Button size="lg" icon="play" onClick={resumeInterview}>Resume</Button>}
            <Button size="lg" variant="danger" icon="stop" loading={stopping} onClick={stop}>Stop</Button>
          </>
        )}
        <div className="ml-4 flex items-center gap-2">
          <IconButton icon="settings" label="Interview setup" onClick={() => navigate('setup')} disabled={live} />
          <ViewModeBar />
        </div>
      </div>
    </div>
  )
}
