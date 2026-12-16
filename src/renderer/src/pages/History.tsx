import { useEffect, useState } from 'react'
import { ANSWER_MODE_LABELS, type AnswerMode } from '@shared/ai'
import { invoke } from '../api'
import { QuestionReview, ScoreCards, StrengthsCards } from '../components/EvaluationView'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Chips, ConfirmDialog, cx, Empty, formatDate, formatDuration, Markdown, PageHeader, SearchBox, Spinner, Tabs } from '../components/ui'
import { plural } from '../components/ui'
import { parseEvaluation, scores } from '../lib/evaluation'
import { act, navigate, toast, useLoad, useRoute } from '../lib/store'

type Row = Record<string, unknown>
const n = (r: Row, k: string) => r[k] as number
const s = (r: Row, k: string) => r[k] as string

export function durationOf(r: Row): string {
  const st = new Date(s(r, 'started_at').replace(' ', 'T') + 'Z').getTime()
  const en = r['ended_at'] ? new Date(s(r, 'ended_at').replace(' ', 'T') + 'Z').getTime() : null
  return en ? formatDuration(en - st) : 'in progress'
}

export function SessionDetail({ id, onDeleted }: { id: number; onDeleted?: () => void }) {
  const { data, reload } = useLoad(() => invoke('history:get', { id }), [id])
  const [tab, setTab] = useState<'analysis' | 'qa' | 'transcript'>('analysis')
  const [evaluating, setEvaluating] = useState(false)
  const [del, setDel] = useState(false)
  if (!data) return <div className="grid h-60 place-items-center text-accent"><Spinner size={24} /></div>
  const r = data.session
  const ev = parseEvaluation(r['summary_json'])
  const answers = data.answers.filter((a) => a['status'] === 'complete')

  async function evaluate() {
    setEvaluating(true)
    await act(() => invoke('ai:evaluate', { sessionId: id }), 'Analysis ready')
    setEvaluating(false)
    void reload()
  }

  return (
    <Card className="self-start">
      <div className="flex items-start gap-4 border-b border-line pb-4">
        <span className="grid size-12 place-items-center rounded-xl bg-primary/20 text-accent"><Icon name={r['kind'] === 'mock' ? 'play' : 'radio'} size={22} /></span>
        <div className="flex-1">
          <h2 className="text-xl font-bold">{s(r, 'title') || (r['kind'] === 'mock' ? 'Mock interview' : 'Live interview')}</h2>
          <div className="text-sm text-muted">{r['kind'] === 'mock' ? 'Mock Interview' : 'Live Interview'} · {formatDate(s(r, 'started_at'), true)} · {durationOf(r)}</div>
        </div>
        <Button size="sm" variant="secondary" icon="file" onClick={() => setTab('transcript')}>View Transcript</Button>
        <Button size="sm" variant="secondary" icon="download" onClick={async () => { const x = await act(() => invoke('history:export', { id })); if (x && 'savedTo' in x.value) toast(`Exported to ${x.value.savedTo}`) }}>Export</Button>
        <Button size="sm" variant="ghost" icon="trash" onClick={() => setDel(true)}>Delete</Button>
      </div>
      <Tabs className="my-4" value={tab} onChange={setTab} tabs={[{ id: 'analysis', label: 'Analysis', icon: 'bars' }, { id: 'qa', label: 'Questions & Answers', icon: 'chat', count: answers.length }, { id: 'transcript', label: 'Full Transcript', icon: 'file', count: data.segments.length }]} />
      {tab === 'analysis' && (
        <div className="space-y-6">
          {ev ? (
            <>
              <ScoreCards e={ev} />
              <StrengthsCards e={ev} />
              <QuestionReview e={ev} />
              <div className="flex justify-end"><Button variant="ghost" size="sm" icon="refresh" loading={evaluating} onClick={evaluate}>Re-run analysis</Button></div>
            </>
          ) : (
            <Empty icon="sparkles" title="No analysis yet" action={<Button icon="sparkles" loading={evaluating} onClick={evaluate} disabled={data.segments.length === 0}>Analyse this interview</Button>}>
              {data.segments.length === 0 ? 'This session has no transcript to analyse.' : 'Claude reviews the transcript and gives feedback on what you actually said. This sends the transcript to Anthropic.'}
            </Empty>
          )}
          <Card title="Measured latency" icon="clock">
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div><div className="text-muted">Speech end → transcript</div><div className="text-xl font-semibold">{data.latency.transcriptionMs === null ? '–' : `${data.latency.transcriptionMs} ms`}</div></div>
              <div><div className="text-muted">Question → first answer words</div><div className="text-xl font-semibold">{data.latency.firstTokenMs === null ? '–' : `${data.latency.firstTokenMs} ms`}</div></div>
              <div><div className="text-muted">Full answer</div><div className="text-xl font-semibold">{data.latency.totalMs === null ? '–' : `${data.latency.totalMs} ms`}</div></div>
            </div>
          </Card>
        </div>
      )}
      {tab === 'qa' && (
        <div className="space-y-4">
          {answers.length === 0 && <Empty icon="chat" title="No answers in this session" />}
          {answers.map((a) => (
            <div key={n(a, 'id')} className="rounded-xl border border-line bg-elevated/40 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-semibold">{s(a, 'question')}</span>
                <Badge tone="info">{ANSWER_MODE_LABELS[s(a, 'mode') as AnswerMode] ?? s(a, 'mode')}</Badge>
                {a['category'] ? <Badge>{s(a, 'category')}</Badge> : null}
              </div>
              <Markdown text={s(a, 'answer') ?? ''} className="text-sm" />
              <div className="mt-2 text-xs text-muted">{s(a, 'model')} · first words {n(a, 'first_token_ms') ?? '–'} ms · {n(a, 'input_tokens') ?? 0} in / {n(a, 'output_tokens') ?? 0} out tokens</div>
            </div>
          ))}
        </div>
      )}
      {tab === 'transcript' && (
        <div className="space-y-3" data-selectable>
          {data.segments.length === 0 && <Empty icon="file" title="No transcript" />}
          {data.segments.map((g) => (
            <div key={n(g, 'id')} className={cx('rounded-xl border px-4 py-3 text-sm', g['speaker'] === 'me' ? 'border-accent/30 bg-primary/10' : 'border-line bg-elevated/40')}>
              <div className="mb-1 text-xs text-muted"><button className="font-semibold hover:text-ink" title="Labelled wrongly? Click to switch" onClick={async () => { await invoke('interview:setSpeaker', { segmentId: n(g, 'id'), speaker: g['speaker'] === 'me' ? 'interviewer' : 'me' }); void reload() }}>{g['speaker'] === 'me' ? 'Candidate' : 'Interviewer'}</button> · {formatDuration(n(g, 'start_ms') ?? 0)}{g['is_question'] ? ' · question' : ''}</div>
              {s(g, 'text')}
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete this interview?" message="The transcript, answers and analysis for this session will be permanently deleted." onConfirm={async () => (await act(() => invoke('history:delete', { id }), 'Interview deleted')) && onDeleted?.()} />
    </Card>
  )
}

export default function History() {
  const route = useRoute()
  const { data, reload } = useLoad(() => invoke('history:list'))
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<'all' | 'live' | 'mock'>('all')
  const [sel, setSel] = useState<number | null>((route.params?.['id'] as number) ?? null)
  useEffect(() => {
    if (route.params?.['id']) setSel(route.params['id'] as number)
  }, [route.params])
  if (!data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  const rows = data.filter((r) => (kind === 'all' || r['kind'] === kind) && (!q || `${s(r, 'title') ?? ''}`.toLowerCase().includes(q.toLowerCase())))
  const current = rows.find((r) => n(r, 'id') === sel) ?? rows[0]
  return (
    <>
      <PageHeader icon="bars" title="Interview History & Analysis" subtitle="Review past interviews, analyse your performance and identify areas to improve." />
      {data.length === 0 ? (
        <Empty icon="history" title="No interviews yet" action={<Button icon="play" onClick={() => navigate('mock')}>Try a mock interview</Button>}>Live and mock sessions are saved here with their transcripts and answers.</Empty>
      ) : (
        <div className="grid grid-cols-[380px_1fr] gap-6">
          <div className="space-y-4">
            <SearchBox value={q} onChange={setQ} placeholder="Search interviews…" />
            <Chips value={kind} onChange={setKind} options={[{ id: 'all', label: 'All' }, { id: 'live', label: 'Live' }, { id: 'mock', label: 'Mock' }]} />
            <div className="text-sm text-muted">{rows.length} interview session{rows.length === 1 ? '' : 's'}</div>
            <ul className="space-y-2">
              {rows.map((r) => {
                const ev = parseEvaluation(r['summary_json'])
                const sc = ev ? scores(ev).overall : null
                return (
                  <li key={n(r, 'id')}>
                    <button onClick={() => setSel(n(r, 'id'))} className={cx('flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left', current && n(current, 'id') === n(r, 'id') ? 'border-accent bg-primary/10' : 'border-line bg-card hover:border-accent/40')}>
                      <span className="grid size-10 place-items-center rounded-lg bg-primary/20 text-accent"><Icon name={r['kind'] === 'mock' ? 'play' : 'radio'} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{s(r, 'title') || (r['kind'] === 'mock' ? 'Mock interview' : 'Live interview')}</span>
                        <span className="text-xs text-muted">{r['kind'] === 'mock' ? 'Mock' : 'Live'} · {formatDate(s(r, 'started_at'), true)} · {plural(n(r, 'question_count'), 'question')}</span>
                      </span>
                      {sc !== null && <Badge tone={sc >= 75 ? 'success' : 'warning'}>{sc}%</Badge>}
                      <Icon name="chevronRight" className="text-muted" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
          {current && <SessionDetail key={n(current, 'id')} id={n(current, 'id')} onDeleted={() => { setSel(null); void reload() }} />}
        </div>
      )}
    </>
  )
}
