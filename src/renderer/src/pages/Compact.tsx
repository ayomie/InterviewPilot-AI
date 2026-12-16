/** Compact always-on-top window (#compact). Mirrors the running session; capture stays in the main window. */
import { useEffect, useState } from 'react'
import type { AudioSessionStats } from '@shared/ipc'
import { invoke } from '../api'
import { AnswerCard } from '../components/AnswerPanel'
import { Icon, Logo } from '../components/icons'
import { Badge, formatDuration, IconButton, LevelBars, StatusDot, Toggle } from '../components/ui'
import { Toasts } from '../components/Shell'
import { pauseInterview, resumeInterview, seedFromActiveSession, useInterview } from '../hooks/useInterview'
import { useTicker } from './LiveInterview'

export default function Compact() {
  const iv = useInterview()
  const now = useTicker()
  const [onTop, setOnTop] = useState(true)
  const [stats, setStats] = useState<AudioSessionStats | null>(null)
  useEffect(() => {
    void seedFromActiveSession()
    document.title = 'InterviewPilot AI · Compact'
  }, [])
  useEffect(() => {
    const id = setInterval(async () => setStats(await invoke('audio:getStats')), 250)
    return () => clearInterval(id)
  }, [])
  const active = iv.state.status === 'active'
  const paused = iv.state.status === 'paused'
  const lastQ = [...iv.turns].reverse().find((t) => t.speaker === 'interviewer')
  const answer = iv.answers.at(-1)
  const elapsed = iv.state.startedAt ? now - iv.state.startedAt : 0

  return (
    <div className="flex h-screen flex-col gap-3 bg-app p-3">
      <div className="drag flex items-center gap-2 pl-16">
        <Logo size={22} />
        <span className="text-sm font-bold whitespace-nowrap">InterviewPilot <span className="text-accent">AI</span></span>
        <Badge tone={active ? 'success' : paused ? 'warning' : 'neutral'}>{active ? 'Live Assistance' : paused ? 'Paused' : 'No session'}</Badge>
        <div className="no-drag ml-auto flex items-center gap-2 text-xs whitespace-nowrap text-muted">
          <Icon name="pin" size={14} />On top
          <Toggle checked={onTop} onChange={async (v) => { setOnTop(v); await invoke('window:setAlwaysOnTop', { on: v }) }} />
        </div>
      </div>
      <div className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2">
        <Icon name="mic" size={16} className="text-accent" />
        <LevelBars rms={stats?.sources.mic?.rms} bars={10} />
        <Icon name="speaker" size={16} className="ml-2 text-accent" />
        <LevelBars rms={stats?.sources.system?.rms} bars={10} />
        <span className="ml-auto flex items-center gap-2 font-mono text-sm"><StatusDot tone={active ? 'success' : 'muted'} />{formatDuration(elapsed)}</span>
        {active && <IconButton icon="pause" label="Pause" onClick={pauseInterview} />}
        {paused && <IconButton icon="play" label="Resume" onClick={resumeInterview} />}
        {(active || paused) && <IconButton icon="stop" label="Stop interview" tone="danger" onClick={() => invoke('interview:stop')} />}
      </div>
      <section className="rounded-xl border border-line bg-card p-3">
        <div className="mb-1.5 flex items-center justify-between text-sm font-semibold">
          <span className="flex items-center gap-2"><Icon name="chat" size={16} />Live Transcription</span>
          {active && <span className="text-xs text-accent">Listening…</span>}
        </div>
        <p className="border-l-2 border-accent pl-3 text-[15px] leading-relaxed" data-selectable>
          {lastQ ? <><span className="font-semibold text-accent">Interviewer: </span>{lastQ.text}</> : <span className="text-muted">Waiting for the interviewer…</span>}
        </p>
      </section>
      <section className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line bg-card p-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Icon name="sparkles" size={16} className="text-accent" />AI Answer Suggestion</div>
        {answer ? <AnswerCard a={answer} compact /> : <p className="text-sm text-muted">Answers appear here when a question is detected.</p>}
      </section>
      <Toasts />
    </div>
  )
}
