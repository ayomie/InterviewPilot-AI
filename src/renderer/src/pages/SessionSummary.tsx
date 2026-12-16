import { useEffect, useRef, useState } from 'react'
import { invoke } from '../api'
import { ScoreCards, StrengthsCards } from '../components/EvaluationView'
import { Icon } from '../components/icons'
import { Button, Card, Empty, formatDate, Notice, PageHeader, Spinner } from '../components/ui'
import { plural } from '../components/ui'
import { parseEvaluation } from '../lib/evaluation'
import { navigate, useLoad, useRoute } from '../lib/store'
import { errorMessage } from '../api'
import { durationOf } from './History'

export default function SessionSummary() {
  const route = useRoute()
  const id = route.params?.['id'] as number | undefined
  const { data, reload } = useLoad(() => (id ? invoke('history:get', { id }) : Promise.resolve(null)), [id])
  const keys = useLoad(() => invoke('secrets:status'))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const started = useRef(false)
  const ev = data ? parseEvaluation(data.session['summary_json']) : null

  // Generate the evaluation automatically once, when there is a transcript and a key.
  useEffect(() => {
    if (!id || !data || ev || started.current || !keys.data?.configured.anthropic || data.segments.length === 0) return
    started.current = true
    setBusy(true)
    invoke('ai:evaluate', { sessionId: id })
      .then(() => reload())
      .catch((e) => setErr(errorMessage(e)))
      .finally(() => setBusy(false))
  }, [id, data, ev, keys.data, reload])

  if (!id) return <Empty icon="history" title="No session selected" action={<Button onClick={() => navigate('history')}>Open history</Button>} />
  if (!data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  const r = data.session
  return (
    <>
      <PageHeader crumbs={[{ label: 'Interview History', onClick: () => navigate('history', { id }) }, { label: 'Session Summary' }]} title="Session Summary" subtitle="Review your interview performance, key insights and improvement areas." />
      <section className="mb-6 flex items-center gap-6 rounded-2xl border border-accent/30 bg-primary/10 px-6 py-5">
        <span className="grid size-14 place-items-center rounded-full bg-success text-app"><Icon name="check" size={30} strokeWidth={3} /></span>
        <div className="flex-1">
          <div className="text-2xl font-bold">Interview Completed</div>
          <div className="text-muted">{(r['title'] as string) || (r['kind'] === 'mock' ? 'Mock interview' : 'Live interview')}</div>
        </div>
        <div className="flex items-center gap-3 border-l border-line pl-6"><Icon name="calendar" size={26} className="text-accent" /><div><div className="text-sm text-muted">Date</div><div className="font-semibold">{formatDate(r['started_at'] as string)}</div></div></div>
        <div className="flex items-center gap-3 pl-6"><Icon name="clock" size={26} className="text-accent" /><div><div className="text-sm text-muted">Duration</div><div className="font-semibold">{durationOf(r)}</div></div></div>
        <div className="flex items-center gap-3 pl-6"><Icon name="chat" size={26} className="text-accent" /><div><div className="text-sm text-muted">Transcript</div><div className="font-semibold">{plural(data.segments.length, 'turn')} · {plural(data.answers.filter((a) => a['status'] === 'complete').length, 'answer')}</div></div></div>
      </section>
      {err && <div className="mb-4"><Notice tone="error">{err}</Notice></div>}
      {ev ? (
        <div className="space-y-6">
          <ScoreCards e={ev} />
          <StrengthsCards e={ev} />
        </div>
      ) : busy ? (
        <Card><div className="flex items-center gap-3 py-8 text-muted"><Spinner size={22} />Analysing your interview with Claude…</div></Card>
      ) : (
        <Empty icon="sparkles" title={data.segments.length === 0 ? 'No transcript was captured' : 'Analysis not generated'}>
          {data.segments.length === 0 ? 'Nothing was transcribed in this session, so there is nothing to analyse.' : !keys.data?.configured.anthropic ? 'Add your Anthropic API key in Settings to generate feedback.' : 'Open the session in history to try again.'}
        </Empty>
      )}
      <div className="mt-6 flex gap-3">
        <Button variant="outline" icon="play" onClick={() => navigate('history', { id })}>Review Interview</Button>
        <Button variant="secondary" icon="file" onClick={() => navigate('history', { id })}>View Transcript</Button>
        <div className="flex-1" />
        <Button size="lg" icon="home" onClick={() => navigate('dashboard')}>Return to Dashboard</Button>
      </div>
    </>
  )
}
