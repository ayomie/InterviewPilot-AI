/** Streaming answer display with format switching, used by Live, Mock and Compact. */
import { useState } from 'react'
import { ANSWER_MODE_LABELS, type AnswerMode } from '@shared/ai'
import { invoke } from '../api'
import type { AnswerView } from '../hooks/useInterview'
import { act, toast } from '../lib/store'
import { Icon } from './icons'
import { Badge, Button, cx, IconButton, Markdown, Spinner } from './ui'

const QUICK_MODES: AnswerMode[] = ['concise', 'star', 'talking_points', 'technical', 'detailed', 'scenario']

export async function regenerate(a: Pick<AnswerView, 'question' | 'category' | 'isFollowUp' | 'segmentId'>, mode: AnswerMode) {
  await act(() => invoke('ai:ask', { question: a.question, mode, category: a.category, isFollowUp: a.isFollowUp, segmentId: a.segmentId }))
}

/** The spoken answer, with any "Gap:" note to the candidate shown separately and muted. */
function AnswerText({ text, compact, fontSize }: { text: string; compact: boolean; fontSize?: number }) {
  const i = text.search(/(^|\n)\s*\**Gap:?\**:?/)
  const answer = i >= 0 ? text.slice(0, i) : text
  const gap = i >= 0 ? text.slice(i).replace(/^\s*\**Gap:?\**:?\s*/, '') : ''
  return (
    <>
      {answer.trim() && (
        <div style={fontSize ? { fontSize } : undefined}>
          <Markdown text={answer} className={fontSize ? 'text-[length:inherit]' : compact ? 'text-[16px]' : ''} />
        </div>
      )}
      {gap && <p className="mt-3 border-t border-line pt-2 text-xs text-muted"><span className="font-semibold text-warning">Note for you:</span> {gap}</p>}
    </>
  )
}

export function AnswerCard({ a, compact = false, fontSize, showModes = true }: { a: AnswerView; compact?: boolean; fontSize?: number; showModes?: boolean }) {
  const streaming = a.status === 'started' || a.status === 'delta'
  const warning = a.status === 'done' && a.error
  return (
    <div className="space-y-3">
      <div className={cx('flex flex-wrap gap-1.5', !showModes && 'hidden')}>
        {QUICK_MODES.slice(0, compact ? 4 : 6).map((m) => (
          <button
            key={m}
            onClick={() => regenerate(a, m)}
            className={cx('rounded-lg border px-3 py-1.5 text-[13px] font-medium', a.mode === m ? 'border-accent bg-primary text-white' : 'border-line text-muted hover:text-ink')}
            title={a.mode === m ? 'Current format' : `Regenerate as ${ANSWER_MODE_LABELS[m]}`}
          >
            {ANSWER_MODE_LABELS[m]}
          </button>
        ))}
      </div>
      <div className="rounded-xl border border-accent/25 bg-gradient-to-br from-primary/15 to-transparent p-4">
        <div className="mb-2 flex items-start justify-between gap-3">
          <div className="text-xs text-muted">
            <span className="font-medium text-ink/90">Q: </span>
            {a.question}
          </div>
          <div className="flex shrink-0 gap-1.5">
            <IconButton icon="copy" label="Copy answer" onClick={async () => { await navigator.clipboard.writeText(a.text); toast('Answer copied') }} disabled={!a.text} />
            {streaming && <IconButton icon="stop" label="Stop generating" onClick={() => invoke('ai:cancel', { answerId: a.answerId })} />}
          </div>
        </div>
        {a.text ? <AnswerText text={a.text} compact={compact} fontSize={fontSize} /> : streaming ? <div className="flex items-center gap-2 text-sm text-muted"><Spinner />Drafting answer{a.speculative ? ' (interviewer may still be speaking)' : ''}…</div> : null}
        {streaming && a.text && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-accent align-middle" />}
        {a.status === 'error' && <p className="mt-2 text-sm text-danger">{a.error}</p>}
        {a.status === 'cancelled' && <p className="mt-2 text-xs text-muted">Stopped.</p>}
        {warning && <p className="mt-3 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-amber-100">{a.error}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {a.noEvidence ? (
          <Badge tone="warning" icon="alert">No verified evidence matched</Badge>
        ) : (
          a.evidence.slice(0, compact ? 4 : 8).map((e) => <span key={e.id} className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-accent">{e.title}</span>)
        )}
        <span className="ml-auto">
          {a.model.replace('claude-', '')}
          {a.firstTokenMs !== undefined && ` · first words ${(a.firstTokenMs / 1000).toFixed(1)} s`}
          {a.isFollowUp && ' · follow-up'}
        </span>
      </div>
    </div>
  )
}

export function AskBox({ placeholder = 'Type a question to get an answer…' }: { placeholder?: string }) {
  const [q, setQ] = useState('')
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault()
        if (q.trim().length < 3) return
        const r = await act(() => invoke('ai:ask', { question: q.trim() }))
        if (r) setQ('')
      }}
    >
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="flex-1 rounded-xl border border-line bg-panel px-3.5 py-2 text-sm focus:border-accent/70 focus:outline-none" />
      <Button size="sm" type="submit" icon="sparkles" disabled={q.trim().length < 3}>Ask</Button>
    </form>
  )
}

export function EvidenceIcon() {
  return <Icon name="layers" size={14} />
}
