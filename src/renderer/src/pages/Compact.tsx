/**
 * Compact Focus window (#compact). Mirrors the running session: audio capture and
 * answer generation stay in the main window, so nothing here starts a second capture
 * or a duplicate request.
 */
import { useEffect, useState } from 'react'
import { IS_WIN } from '../lib/platform'
import { cx } from '../components/ui'
import type { AudioSessionStats } from '@shared/ipc'
import { invoke } from '../api'
import { AnswerCard } from '../components/AnswerPanel'
import { Icon, Logo } from '../components/icons'
import { formatDuration, IconButton, LevelBars, StatusDot, Toggle } from '../components/ui'
import { AssistIndicator, FontControls, Slider } from '../components/FocusLayout'
import { Toasts } from '../components/Shell'
import { pauseInterview, resumeInterview, seedFromActiveSession, useInterview } from '../hooks/useInterview'
import { updateSetting, useSettings } from '../lib/store'
import { useTicker } from './LiveInterview'

export default function Compact() {
  const iv = useInterview()
  const now = useTicker()
  const s = useSettings()
  const [stats, setStats] = useState<AudioSessionStats | null>(null)
  const [showLook, setShowLook] = useState(false)
  useEffect(() => {
    void seedFromActiveSession()
    document.title = 'InterviewPilot AI · Focus'
  }, [])
  useEffect(() => {
    const id = setInterval(async () => setStats(await invoke('audio:getStats')), 250)
    return () => clearInterval(id)
  }, [])
  const active = iv.state.status === 'active'
  const paused = iv.state.status === 'paused'
  const answer = iv.answers.at(-1)
  const lastQ = [...iv.turns].reverse().find((t) => t.speaker === 'interviewer' && t.question?.isQuestion) ?? [...iv.turns].reverse().find((t) => t.speaker === 'interviewer')
  const question = answer && (!lastQ || answer.question === lastQ.text || lastQ.status !== 'final') ? answer.question : lastQ?.text
  const elapsed = iv.state.startedAt ? now - iv.state.startedAt : 0
  const font = s?.['ui.compactFont'] ?? 16

  return (
    <div className="flex h-screen flex-col gap-2.5 p-3">
      <div className={cx('drag flex items-center gap-2', IS_WIN ? 'pl-1' : 'pl-16')}>
        <Logo size={20} />
        <AssistIndicator status={iv.state.status} />
        <div className="no-drag ml-auto flex items-center gap-1.5">
          <IconButton icon="sliders" label="Appearance" onClick={() => setShowLook((v) => !v)} />
          <IconButton icon="monitor" label="Open the full app" onClick={() => updateSetting('ui.viewMode', 'standard')} />
          {IS_WIN && <IconButton icon="chevronDown" label="Minimise" onClick={() => invoke('window:focusControl', { action: 'minimize' })} />}
          {IS_WIN && <IconButton icon="x" label="Close and return to the full app" onClick={() => invoke('window:focusControl', { action: 'close' })} />}
        </div>
      </div>

      {showLook && s && (
        <div className="no-drag space-y-3 rounded-xl border border-line bg-[#151e2c] p-3" style={{ textShadow: 'none' }}>
          <Slider label="Window opacity" value={s['ui.windowOpacity']} min={0.4} max={1} onChange={(v) => updateSetting('ui.windowOpacity', v)} />
          <Slider label="Panel background" value={s['ui.panelOpacity']} min={0.2} max={1} onChange={(v) => updateSetting('ui.panelOpacity', v)} />
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-muted"><Icon name="pin" size={14} />Always on top</span>
            <Toggle checked={s['ui.compactOnTop']} onChange={(v) => updateSetting('ui.compactOnTop', v)} />
          </div>
          <label className="flex items-center justify-between text-sm text-muted">
            Bullet-point answers
            <input type="checkbox" checked={s['ui.coachBullets']} onChange={(e) => updateSetting('ui.coachBullets', e.target.checked)} className="accent-[#00d86f]" />
          </label>
        </div>
      )}

      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-card px-3 py-2">
        <Icon name="mic" size={15} className="text-accent" />
        <LevelBars rms={stats?.sources.mic?.rms} bars={8} />
        <Icon name="speaker" size={15} className="ml-1 text-accent" />
        <LevelBars rms={stats?.sources.system?.rms} bars={8} />
        <span className="ml-auto flex items-center gap-2 font-mono text-sm"><StatusDot tone={active ? 'success' : paused ? 'warning' : 'muted'} />{formatDuration(elapsed)}</span>
        {active && <IconButton icon="pause" label="Pause" onClick={pauseInterview} />}
        {paused && <IconButton icon="play" label="Resume" onClick={resumeInterview} />}
        {(active || paused) && (
          <IconButton
            icon="stop"
            label="Stop interview"
            tone="danger"
            onClick={async () => {
              await invoke('interview:stop')
              await updateSetting('ui.viewMode', 'standard')
            }}
          />
        )}
      </div>

      <section className="rounded-xl border border-line bg-card p-3">
        <div className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Current question</div>
        <p className="border-l-2 border-accent pl-3 leading-relaxed font-medium" style={{ fontSize: font }} data-selectable>
          {question ?? <span className="text-muted">{active ? 'Waiting for the interviewer…' : 'No interview running. Start one in the full app.'}</span>}
        </p>
      </section>

      <section className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line bg-card p-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <Icon name="sparkles" size={16} className="text-accent" />Coaching
          <span className="ml-auto"><FontControls value={font} onChange={(v) => updateSetting('ui.compactFont', v)} /></span>
        </div>
        {answer ? <AnswerCard a={answer} compact fontSize={font} showModes={false} /> : <p className="text-sm text-muted">Suggestions appear here when a question is detected.</p>}
      </section>
      <Toasts />
    </div>
  )
}
