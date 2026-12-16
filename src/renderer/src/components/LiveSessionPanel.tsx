import { useEffect, useState } from 'react'
import type { Settings } from '@shared/ipc'
import { invoke } from '../api'
import { pauseInterview, resumeInterview, startInterview, stopInterview, useInterview } from '../hooks/useInterview'
import { Button, Card, Notice } from './ui'

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Phase 3 functional panel: consent, controls, live transcript. */
export default function LiveSessionPanel() {
  const iv = useInterview()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [consent, setConsent] = useState({ participants: false, employer: false })
  useEffect(() => {
    void invoke('settings:getAll').then(setSettings)
  }, [])
  const running = iv.state.status !== 'idle'
  return (
    <Card title="Live session">
      {!running && (
        <div className="mb-3 space-y-1 text-sm">
          <label className="flex gap-2"><input type="checkbox" checked={consent.participants} onChange={(e) => setConsent({ ...consent, participants: e.target.checked })} />All participants consent to transcription and AI processing (Deepgram, Anthropic).</label>
          <label className="flex gap-2"><input type="checkbox" checked={consent.employer} onChange={(e) => setConsent({ ...consent, employer: e.target.checked })} />The interviewer or employer permits live AI assistance.</label>
        </div>
      )}
      <div className="mb-3 flex gap-2">
        {!running && <Button disabled={!settings || iv.starting || !consent.participants || !consent.employer} onClick={() => settings && startInterview({ kind: 'live', jobProfileId: null, title: null, consent }, settings)}>{iv.starting ? 'Starting…' : 'Start session'}</Button>}
        {iv.state.status === 'active' && <Button variant="secondary" onClick={pauseInterview}>Pause</Button>}
        {iv.state.status === 'paused' && <Button variant="secondary" onClick={resumeInterview}>Resume</Button>}
        {running && <Button variant="danger" onClick={stopInterview}>Stop</Button>}
      </div>
      {iv.error && <Notice tone="error">{iv.error}</Notice>}
      <div className="mb-2 flex gap-4 text-xs text-slate-400">
        {Object.values(iv.statuses).map((s) => (
          <span key={s.source} data-testid={`status-${s.source}`}>
            {s.source === 'system' ? 'Interviewer' : 'Me'}: {s.state} ({s.model}) · {s.audioSecondsSent.toFixed(0)} s sent
            {s.lastFinalLatencyMs !== null && ` · ${s.lastFinalLatencyMs} ms`}
            {s.error && ` · ${s.error}`}
          </span>
        ))}
      </div>
      <div className="max-h-96 space-y-2 overflow-y-auto" data-testid="transcript">
        {iv.turns.map((t) => (
          <div key={t.turnKey} className={`rounded-md px-3 py-2 text-sm ${t.speaker === 'interviewer' ? 'bg-slate-800' : 'bg-emerald-950/60'}`}>
            <div className="mb-1 text-xs text-slate-400">
              {t.speaker === 'interviewer' ? 'Interviewer' : 'Me'} · {fmt(t.startMs)} · {t.status}
              {t.question?.isQuestion && ` · question (${t.question.category}${t.question.isFollowUp ? ', follow-up' : ''}${t.question.parts.length > 1 ? `, ${t.question.parts.length} parts` : ''})`}
            </div>
            <div className={t.status === 'final' ? '' : 'text-slate-300 italic'}>{t.text}</div>
          </div>
        ))}
      </div>
    </Card>
  )
}
