import { useEffect, useState } from 'react'
import { PROFILE_LABELS, PROFILES, type JobProfile, type JobProfileInput } from '@shared/kb'
import { errorMessage, invoke } from '../api'
import { Icon } from '../components/icons'
import { Badge, Button, Card, ConfirmDialog, cx, Empty, Field, Input, Modal, PageHeader, Ring, SearchBox, Select, Spinner, Tabs, TextArea, formatDate } from '../components/ui'
import { act, navigate, toast, updateSetting, useLoad } from '../lib/store'

const STATUS: Record<JobProfile['status'], { label: string; tone: 'neutral' | 'warning' | 'accent' | 'success' | 'info' | 'danger' }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  preparing: { label: 'Preparing', tone: 'warning' },
  applied: { label: 'Applied', tone: 'info' },
  interviewing: { label: 'Interviewing', tone: 'accent' },
  offer: { label: 'Offer', tone: 'success' },
  closed: { label: 'Closed', tone: 'danger' }
}

const blank: Required<JobProfileInput> = { company: '', title: '', sector: 'technology', description: '', personSpec: '', employerResearch: '', notes: '', interviewDate: '', stage: '', location: '', band: '', deadline: '', status: 'preparing' }

function JobEditor({ open, job, onClose, onSaved }: { open: boolean; job: JobProfile | null; onClose: () => void; onSaved: (j: JobProfile) => void }) {
  const [d, setD] = useState(blank)
  const [researching, setResearching] = useState(false)
  const [sources, setSources] = useState<string[]>([])
  useEffect(() => {
    if (open) setD(job ? { ...blank, ...job } : blank)
  }, [open, job])
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }))
  async function load(field: 'description' | 'personSpec') {
    try {
      const r = await invoke('jobs:readDocument')
      if ('cancelled' in r) return
      set(field, r.text)
      toast(`Loaded text from ${r.fileName}`)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={job ? 'Edit job profile' : 'Add job profile'}
      width="max-w-3xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!d.company.trim() || !d.title.trim()} onClick={async () => { const r = await act(() => invoke('jobs:save', { id: job?.id ?? null, data: d }), 'Job profile saved'); if (r) { onSaved(r.value); onClose() } }}>Save</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Job title"><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field>
          <Field label="Employer"><Input value={d.company} onChange={(e) => set('company', e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-4 gap-4">
          <Field label="Interview profile">
            <Select value={d.sector} onChange={(e) => set('sector', e.target.value as typeof d.sector)}>{PROFILES.map((p) => <option key={p} value={p}>{PROFILE_LABELS[p]}</option>)}</Select>
          </Field>
          <Field label="Location"><Input value={d.location} onChange={(e) => set('location', e.target.value)} /></Field>
          <Field label="Band or grade"><Input value={d.band} onChange={(e) => set('band', e.target.value)} /></Field>
          <Field label="Status">
            <Select value={d.status} onChange={(e) => set('status', e.target.value as typeof d.status)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Field label="Application deadline"><Input type="date" value={d.deadline} onChange={(e) => set('deadline', e.target.value)} /></Field>
          <Field label="Interview date"><Input type="date" value={d.interviewDate} onChange={(e) => set('interviewDate', e.target.value)} /></Field>
          <Field label="Stage"><Input value={d.stage} onChange={(e) => set('stage', e.target.value)} placeholder="e.g. First interview" /></Field>
        </div>
        <Field label="Job description">
          <TextArea rows={6} value={d.description} onChange={(e) => set('description', e.target.value)} placeholder="Paste the job description, or load it from a file" />
        </Field>
        <Button size="sm" variant="secondary" icon="upload" onClick={() => load('description')}>Load job description from PDF, DOCX or TXT</Button>
        <Field label="Person specification (essential and desirable criteria)">
          <TextArea rows={4} value={d.personSpec} onChange={(e) => set('personSpec', e.target.value)} />
        </Field>
        <Button size="sm" variant="secondary" icon="upload" onClick={() => load('personSpec')}>Load person specification from file</Button>
        <Field label="Employer research notes" hint="Used for questions such as &quot;Why do you want to work here?&quot;. Review what is found before saving.">
          <TextArea rows={8} value={d.employerResearch} onChange={(e) => set('employerResearch', e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant="secondary"
            icon="sparkles"
            loading={researching}
            disabled={!d.company.trim()}
            onClick={async () => {
              setResearching(true)
              const r = await act(() => invoke('jobs:researchEmployer', { company: d.company, title: d.title, sector: d.sector }))
              setResearching(false)
              if (!r) return
              set('employerResearch', d.employerResearch.trim() ? `${d.employerResearch.trim()}\n\n${r.value.text}` : r.value.text)
              setSources(r.value.sources)
            }}
          >
            {researching ? 'Researching the employer online…' : 'Research employer online'}
          </Button>
          <span className="text-xs text-muted">Claude searches the public web for {d.company || 'the employer'} (about 30–60 s; uses your Anthropic credit, including web search fees). Only the employer and role names are sent.</span>
        </div>
        {sources.length > 0 && (
          <div className="text-xs text-muted" data-selectable>
            Sources: {sources.map((u) => <span key={u} className="mr-2 break-all">{u}</span>)}
          </div>
        )}
      </div>
    </Modal>
  )
}

function bullets(text: string): string[] {
  return text.split('\n').map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim()).filter((l) => l.length > 3)
}

export default function JobProfiles() {
  const { data, reload } = useLoad(() => invoke('jobs:list'))
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<number | null>(null)
  const [tab, setTab] = useState<'details' | 'match' | 'notes' | 'plan'>('details')
  const [editing, setEditing] = useState<{ job: JobProfile | null } | null>(null)
  const [del, setDel] = useState(false)
  const [notes, setNotes] = useState('')
  const [plan, setPlan] = useState<{ question: string; category: string }[] | null>(null)
  const [planBusy, setPlanBusy] = useState(false)
  const jobs = (data ?? []).filter((j) => !q || `${j.title} ${j.company}`.toLowerCase().includes(q.toLowerCase()))
  const job = jobs.find((j) => j.id === sel) ?? jobs[0] ?? null
  const match = useLoad(() => (job ? invoke('jobs:match', { id: job.id }) : Promise.resolve(null)), [job?.id, job?.updatedAt])
  useEffect(() => {
    setNotes(job?.notes ?? '')
    setPlan(null)
  }, [job?.id, job?.notes])

  if (!data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  return (
    <>
      <PageHeader title="Job Profiles" subtitle="Manage job descriptions, check how your verified evidence covers them, and prepare targeted answers." actions={<Button size="lg" icon="plus" onClick={() => setEditing({ job: null })}>Add Job Profile</Button>} />
      {data.length === 0 ? (
        <Empty icon="target" title="No job profiles yet" action={<Button icon="plus" onClick={() => setEditing({ job: null })}>Add a job profile</Button>}>
          Add the job description and person specification so answers can be tailored to the role.
        </Empty>
      ) : (
        <div className="grid grid-cols-[400px_1fr] gap-6">
          <div className="space-y-4">
            <SearchBox value={q} onChange={setQ} placeholder="Search job profiles…" />
            <div className="text-sm text-muted">{data.length} job profile{data.length === 1 ? '' : 's'}</div>
            <ul className="space-y-3">
              {jobs.map((j) => (
                <li key={j.id}>
                  <button onClick={() => setSel(j.id)} className={cx('w-full rounded-2xl border p-4 text-left', job?.id === j.id ? 'border-accent bg-primary/10' : 'border-line bg-card hover:border-accent/40')}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold">{j.title}</div>
                        <div className="text-sm text-muted">{j.company}</div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <Badge tone={STATUS[j.status].tone}>{STATUS[j.status].label}</Badge>
                        {j.isActive && <Badge tone="success" icon="check">Target</Badge>}
                      </div>
                    </div>
                    <div className="mt-2 flex gap-4 text-xs text-muted">
                      {j.location && <span className="flex items-center gap-1"><Icon name="target" size={13} />{j.location}</span>}
                      {j.band && <span className="flex items-center gap-1"><Icon name="briefcase" size={13} />{j.band}</span>}
                      {(j.interviewDate || j.deadline) && <span className="ml-auto">{formatDate(j.interviewDate || j.deadline)}</span>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {job && (
            <Card className="self-start">
              <div className="flex items-start gap-5 pb-4">
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-ink text-xl font-bold text-app">{job.company.slice(0, 3).toUpperCase()}</span>
                <div className="flex-1">
                  <h2 className="text-2xl font-bold">{job.title}</h2>
                  <div className="text-muted">{job.company}</div>
                  <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted">
                    <span>{PROFILE_LABELS[job.sector]} profile</span>
                    {job.location && <span>{job.location}</span>}
                    {job.band && <span>{job.band}</span>}
                    {job.deadline && <span>Deadline: {formatDate(job.deadline)}</span>}
                    {job.interviewDate && <span>Interview: {formatDate(job.interviewDate)}</span>}
                  </div>
                </div>
                <div className="flex gap-2">
                  {!job.isActive && <Button size="sm" variant="subtle" onClick={async () => (await act(() => invoke('jobs:setActive', { id: job.id }), 'Set as target role')) && reload()}>Set as target</Button>}
                  <Button size="sm" variant="secondary" icon="edit" onClick={() => setEditing({ job })}>Edit</Button>
                  <Button size="sm" variant="ghost" icon="trash" onClick={() => setDel(true)}>Delete</Button>
                </div>
              </div>
              <Tabs className="mb-5" value={tab} onChange={setTab} tabs={[{ id: 'details', label: 'Job Details', icon: 'file' }, { id: 'match', label: 'Evidence Match', icon: 'bars' }, { id: 'notes', label: 'Prep Notes', icon: 'edit' }, { id: 'plan', label: 'Interview Plan', icon: 'calendar' }]} />
              {tab === 'details' && (
                <div className="space-y-5">
                  {!job.description && !job.personSpec && <p className="text-sm text-muted">No job description yet. Click Edit to paste it or load it from a file.</p>}
                  {job.description && (
                    <section>
                      <h3 className="mb-2 text-lg font-semibold">Job Description</h3>
                      <p className="max-h-80 overflow-y-auto text-sm leading-relaxed whitespace-pre-line text-ink/85" data-selectable>{job.description}</p>
                    </section>
                  )}
                  {job.personSpec && (
                    <section>
                      <h3 className="mb-2 text-lg font-semibold">Person Specification</h3>
                      <ul className="space-y-1.5 text-sm">{bullets(job.personSpec).slice(0, 30).map((b, i) => <li key={i} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />{b}</li>)}</ul>
                    </section>
                  )}
                  {job.employerResearch && (
                    <section>
                      <h3 className="mb-2 text-lg font-semibold">Employer Research</h3>
                      <p className="text-sm whitespace-pre-line text-ink/85">{job.employerResearch}</p>
                    </section>
                  )}
                </div>
              )}
              {tab === 'match' && (
                <div>
                  {!match.data ? (
                    <Spinner />
                  ) : match.data.coveragePct === null ? (
                    <p className="text-sm text-muted">No recognisable requirement keywords in this job text yet. Add the job description and person specification.</p>
                  ) : (
                    <div className="grid grid-cols-[auto_1fr] gap-8">
                      <div className="flex flex-col items-center gap-2">
                        <Ring value={match.data.coveragePct} sub="covered" />
                        <p className="max-w-44 text-center text-xs text-muted">{match.data.covered.length} of {match.data.keywords.length} requirement keywords have verified evidence. This is a coverage check, not a score.</p>
                      </div>
                      <div className="space-y-5">
                        <section>
                          <h3 className="mb-2 flex items-center gap-2 font-semibold"><Icon name="star" className="text-accent" />Covered by your evidence</h3>
                          <ul className="space-y-1.5 text-sm">
                            {match.data.covered.map((c) => <li key={c.keyword} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-success" /><span><b className="capitalize">{c.keyword}</b> <span className="text-muted">— {c.items.join(', ')}</span></span></li>)}
                            {match.data.covered.length === 0 && <li className="text-muted">None yet. Verify skills and experience that match this role.</li>}
                          </ul>
                        </section>
                        <section>
                          <h3 className="mb-2 flex items-center gap-2 font-semibold"><Icon name="alert" className="text-warning" />Development gaps (no verified evidence)</h3>
                          <ul className="flex flex-wrap gap-2">{match.data.gaps.map((g) => <li key={g} className="rounded-full border border-warning/40 px-3 py-1 text-sm text-amber-200 capitalize">{g}</li>)}</ul>
                          {match.data.gaps.length > 0 && <p className="mt-2 text-xs text-muted">If you do have experience with these, add and verify it. If not, the AI will acknowledge the gap honestly in answers.</p>}
                        </section>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {tab === 'notes' && (
                <div className="space-y-3">
                  <TextArea rows={10} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What to emphasise, questions to ask them, examples to prepare…" />
                  <Button disabled={notes === job.notes} onClick={async () => (await act(() => invoke('jobs:save', { id: job.id, data: { ...job, notes } }), 'Notes saved')) && reload()}>Save notes</Button>
                </div>
              )}
              {tab === 'plan' && (
                <div className="space-y-4">
                  <p className="text-sm text-muted">Generate likely interview questions for this role with Claude, then practise them in a mock interview. This sets the role as your target.</p>
                  <Button
                    icon="sparkles"
                    loading={planBusy}
                    onClick={async () => {
                      setPlanBusy(true)
                      await act(() => invoke('jobs:setActive', { id: job.id }))
                      const r = await act(() => invoke('ai:mockQuestions', { count: 10, focus: 'a realistic mix for this role' }))
                      setPlanBusy(false)
                      if (r) setPlan(r.value)
                      void reload()
                    }}
                  >
                    Generate likely questions
                  </Button>
                  {plan && (
                    <ol className="space-y-2">
                      {plan.map((p, i) => (
                        <li key={i} className="flex gap-3 rounded-xl border border-line bg-elevated/40 px-4 py-3 text-sm">
                          <span className="font-semibold text-accent">{i + 1}</span>
                          <span className="flex-1">{p.question}</span>
                          <Badge tone="info">{p.category}</Badge>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
              <div className="mt-6 flex justify-end gap-3 border-t border-line pt-5">
                <Button variant="secondary" icon="play" onClick={async () => { await invoke('jobs:setActive', { id: job.id }); await updateSetting('ai.activeProfile', job.sector); navigate('mock') }}>Practise (mock)</Button>
                <Button icon="play" onClick={() => navigate('setup', { jobId: job.id })}>Prepare for Interview</Button>
              </div>
            </Card>
          )}
        </div>
      )}
      <JobEditor open={!!editing} job={editing?.job ?? null} onClose={() => setEditing(null)} onSaved={(j) => { setSel(j.id); void reload() }} />
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete job profile?" message={`"${job?.title}" at ${job?.company} will be deleted. Past interview sessions are kept.`} onConfirm={async () => job && (await act(() => invoke('jobs:delete', { id: job.id }), 'Deleted')) && reload()} />
    </>
  )
}
