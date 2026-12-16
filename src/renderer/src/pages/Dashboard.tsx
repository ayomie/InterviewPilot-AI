import { invoke } from '../api'
import { Icon, type IconName } from '../components/icons'
import { Badge, Button, Card, Empty, formatDate, PageHeader, relativeTime, Ring, Spinner } from '../components/ui'
import { plural } from '../components/ui'
import { navigate, useLoad } from '../lib/store'

export default function Dashboard() {
  const { data: s } = useLoad(() => invoke('stats:dashboard'))
  const { data: jobs } = useLoad(() => invoke('jobs:list'))
  if (!s) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>

  const k = s.kb.byKind
  const checks: { label: string; ok: boolean; go: () => void }[] = [
    { label: 'CV uploaded', ok: s.documents > 0, go: () => navigate('cv') },
    { label: 'Experience verified', ok: (k['employment'] ?? 0) + (k['education'] ?? 0) > 0, go: () => navigate('experience') },
    { label: 'Projects verified', ok: (k['project'] ?? 0) > 0, go: () => navigate('projects') },
    { label: 'STAR examples or prepared answers', ok: (k['star_example'] ?? 0) + (k['prepared_answer'] ?? 0) > 0, go: () => navigate('knowledge') },
    { label: 'Skills verified', ok: (k['skill'] ?? 0) > 0, go: () => navigate('experience', { tab: 'skill' }) },
    { label: 'Job profile configured', ok: !!s.activeJob, go: () => navigate('jobs') },
    { label: 'API keys saved', ok: s.keys.deepgram && s.keys.anthropic, go: () => navigate('settings', { tab: 'keys' }) }
  ]
  const done = checks.filter((c) => c.ok).length
  const upcoming = (jobs ?? []).filter((j) => j.interviewDate && new Date(j.interviewDate).getTime() >= Date.now() - 86400000).sort((a, b) => a.interviewDate.localeCompare(b.interviewDate))

  const kbCards: { icon: IconName; label: string; n: number; unit: string; go: () => void }[] = [
    { icon: 'briefcase', label: 'Experience', n: (k['employment'] ?? 0) + (k['leadership'] ?? 0), unit: 'roles', go: () => navigate('experience') },
    { icon: 'layers', label: 'Projects', n: k['project'] ?? 0, unit: 'projects', go: () => navigate('projects') },
    { icon: 'user', label: 'Skills', n: k['skill'] ?? 0, unit: 'skills', go: () => navigate('experience', { tab: 'skill' }) }
  ]

  return (
    <>
      <PageHeader
        title="Welcome to InterviewPilot AI"
        subtitle="Your personalised AI interview preparation and live interview assistant."
        actions={<Button size="lg" icon="play" onClick={() => navigate('setup')}>Start Live Interview</Button>}
      />
      <div className="grid grid-cols-2 gap-6">
        <Card title="Interview Readiness" icon="bars">
          <div className="flex items-center gap-8">
            <Ring value={(done / checks.length) * 100} sub="Ready" />
            <ul className="flex-1 space-y-2.5">
              {checks.map((c) => (
                <li key={c.label}>
                  <button onClick={c.go} className="flex w-full items-center gap-3 text-left text-sm hover:text-accent">
                    <span className={`grid size-5 place-items-center rounded-full ${c.ok ? 'bg-success text-app' : 'border border-line text-muted'}`}>
                      {c.ok ? <Icon name="check" size={13} strokeWidth={3} /> : null}
                    </span>
                    <span className={c.ok ? '' : 'text-muted'}>{c.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-4 text-xs text-muted">Readiness counts the setup steps you have completed. It is not a prediction of interview performance.</p>
        </Card>

        <Card
          title="Knowledge Base"
          icon="layers"
          actions={s.kb.pending > 0 ? <Badge tone="warning">{s.kb.pending} to review</Badge> : <Badge tone="success" icon="check">Up to date</Badge>}
        >
          <div className="grid grid-cols-3 divide-x divide-line">
            {kbCards.map((c) => (
              <button key={c.label} onClick={c.go} className="flex flex-col items-center gap-2 py-4 hover:text-accent">
                <Icon name={c.icon} size={30} className="text-accent" />
                <span className="font-semibold">{c.label}</span>
                <span className="text-muted">
                  {c.n} {c.unit}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Counts include verified items only. {s.kb.verified} verified, {s.kb.pending} awaiting your review.</p>
        </Card>

        <Card title="Upcoming Interviews" icon="calendar" actions={<button className="text-sm text-accent" onClick={() => navigate('jobs')}>View all →</button>}>
          <div className="space-y-3">
            {upcoming.slice(0, 1).map((j) => (
              <button key={j.id} onClick={() => navigate('setup', { jobId: j.id })} className="flex w-full items-center gap-4 rounded-xl border border-line bg-elevated/50 p-4 text-left hover:border-accent/50">
                <span className="grid size-11 place-items-center rounded-xl bg-primary/20 text-accent"><Icon name="calendar" /></span>
                <span className="flex-1">
                  <span className="block font-semibold">{j.title}</span>
                  <span className="text-sm text-muted">
                    {j.company} · {formatDate(j.interviewDate)}
                  </span>
                </span>
                <Icon name="chevronRight" className="text-muted" />
              </button>
            ))}
            {upcoming.length === 0 && <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">No interview dates set. Add one to a job profile to see it here.</p>}
            {[
              { title: 'Mock Interview – Technical', sub: 'Practise technical questions for your target role', focus: 'technical' },
              { title: 'Mock Interview – Behavioural', sub: 'Practise STAR and competency questions', focus: 'behavioural' }
            ].map((m) => (
              <button key={m.title} onClick={() => navigate('mock', { focus: m.focus })} className="flex w-full items-center gap-4 rounded-xl border border-line bg-elevated/50 p-4 text-left hover:border-accent/50">
                <span className="grid size-11 place-items-center rounded-full bg-primary/20 text-accent"><Icon name="play" /></span>
                <span className="flex-1">
                  <span className="block font-semibold">{m.title}</span>
                  <span className="text-sm text-muted">{m.sub}</span>
                </span>
                <Icon name="chevronRight" className="text-muted" />
              </button>
            ))}
          </div>
        </Card>

        <Card title="Recent Activity" icon="history" actions={<button className="text-sm text-accent" onClick={() => navigate('history')}>View all →</button>}>
          {s.recent.length === 0 ? (
            <Empty icon="history" title="No interviews yet">Your live and mock interview sessions will appear here.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {s.recent.map((r) => (
                <li key={r['id'] as number}>
                  <button onClick={() => navigate('history', { id: r['id'] as number })} className="flex w-full items-center gap-4 py-3 text-left hover:text-accent">
                    <span className="grid size-10 place-items-center rounded-lg bg-primary/20 text-accent">
                      <Icon name={r['kind'] === 'mock' ? 'play' : 'radio'} />
                    </span>
                    <span className="flex-1">
                      <span className="block font-medium">{(r['title'] as string) || (r['kind'] === 'mock' ? 'Mock interview' : 'Live interview')}</span>
                      <span className="text-sm text-muted">
                        {plural(r['question_count'] as number, 'question')} · {plural(r['answer_count'] as number, 'answer')}
                      </span>
                    </span>
                    <span className="text-sm text-muted">{relativeTime(r['started_at'] as string)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className="mt-6 flex items-center gap-6 rounded-2xl border border-line bg-card px-6 py-5">
        <Icon name="sparkles" size={32} className="text-accent" />
        <div className="flex-1">
          <div className="text-lg font-semibold">Ready to prepare?</div>
          <div className="text-sm text-muted">Run a mock interview, update your profile or start a live interview.</div>
        </div>
        <Button variant="secondary" icon="file" onClick={() => navigate('cv')}>Update CV</Button>
        <Button variant="secondary" icon="play" onClick={() => navigate('mock')}>Run Mock Interview</Button>
        <Button icon="radio" onClick={() => navigate('setup')}>Start Live Interview</Button>
      </section>
    </>
  )
}
