import { useEffect, useRef, useState } from 'react'
import { KB_KIND_LABELS, type KbItem, type KbKind, type RetrievedEvidence } from '@shared/kb'
import { invoke } from '../api'
import { Icon, type IconName } from '../components/icons'
import { ExperienceTypeTag, ItemActions, ItemEditor, StatusBadge } from '../components/ItemEditor'
import { Badge, Button, Card, Chips, cx, Empty, Input, PageHeader, Progress, relativeTime, Select, Spinner } from '../components/ui'
import { useLoad } from '../lib/store'

type Group = 'all' | 'skills' | 'competency' | 'star' | 'technical' | 'personal' | 'pending'
const GROUPS: Record<Exclude<Group, 'all' | 'pending'>, { label: string; kinds: KbKind[]; icon: IconName; sub: string }> = {
  skills: { label: 'Skills', kinds: ['skill'], icon: 'settings', sub: 'Core & technical skills' },
  competency: { label: 'Prepared Answers', kinds: ['prepared_answer'], icon: 'users', sub: 'Competency & motivation answers' },
  star: { label: 'STAR Examples', kinds: ['star_example'], icon: 'star', sub: 'Real experience stories' },
  technical: { label: 'Projects & Evidence', kinds: ['project', 'evidence', 'achievement'], icon: 'code', sub: 'Projects, achievements, evidence' },
  personal: { label: 'Background', kinds: ['employment', 'education', 'qualification', 'leadership', 'employer_research', 'experience'], icon: 'user', sub: 'Roles, education, research' }
}

export default function KnowledgeBase() {
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [group, setGroup] = useState<Group>('all')
  const [sort, setSort] = useState<'updated' | 'title'>('updated')
  const [editing, setEditing] = useState<{ item: KbItem | null; kind: KbKind } | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 200)
    return () => clearTimeout(t)
  }, [q])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const all = useLoad(() => invoke('kb:listItems', {}))
  const searched = useLoad(() => (debounced.trim().length > 1 ? invoke('kb:listItems', { search: debounced }) : Promise.resolve(null)), [debounced])
  const stats = useLoad(() => invoke('stats:dashboard'))
  const reload = () => {
    void all.reload()
    void searched.reload()
  }
  const base = (searched.data ?? all.data ?? []).filter((i) => i.status !== 'rejected')
  const count = (g: Group) => (g === 'all' ? base.length : g === 'pending' ? base.filter((i) => i.status === 'pending').length : base.filter((i) => GROUPS[g].kinds.includes(i.kind)).length)
  let shown = group === 'all' ? base : group === 'pending' ? base.filter((i) => i.status === 'pending') : base.filter((i) => GROUPS[group].kinds.includes(i.kind))
  shown = [...shown].sort((a, b) => (sort === 'title' ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt)))

  const [probe, setProbe] = useState('')
  const [probeResult, setProbeResult] = useState<RetrievedEvidence[] | null>(null)

  if (!all.data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  const dbMb = (stats.data?.dbSizeBytes ?? 0) / 1024 / 1024
  return (
    <>
      <PageHeader
        icon="book"
        title="Knowledge Base"
        subtitle="Your interview knowledge hub: skills, prepared answers, STAR examples and key facts."
        actions={
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-2.5">
            <Icon name="database" size={22} className="text-accent" />
            <div>
              <div className="text-sm font-semibold">Local Storage Only</div>
              <div className="text-xs text-muted">Your data stays on this Mac.</div>
            </div>
          </div>
        }
      />
      <div className="mb-4 flex gap-3">
        <div className="relative flex-1">
          <Icon name="search" size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
          <Input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder='Search your knowledge base (e.g. "leadership", "Python", "STAR")' className="pl-10" />
          <kbd className="absolute top-1/2 right-3 -translate-y-1/2 rounded border border-line px-1.5 text-xs text-muted">⌘K</kbd>
        </div>
        <div className="relative">
          <Button size="lg" icon="plus" iconRight="chevronDown" onClick={() => setAddOpen((v) => !v)}>Add New Item</Button>
          {addOpen && (
            <div className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-line bg-elevated p-1.5 shadow-xl" onMouseLeave={() => setAddOpen(false)}>
              {(['star_example', 'prepared_answer', 'skill', 'project', 'employment', 'achievement', 'evidence', 'employer_research'] as KbKind[]).map((k) => (
                <button key={k} className="block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-line" onClick={() => { setAddOpen(false); setEditing({ item: null, kind: k }) }}>
                  {KB_KIND_LABELS[k]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mb-5">
        <Chips
          value={group}
          onChange={setGroup}
          options={[
            { id: 'all', label: 'All', count: count('all') },
            ...(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => ({ id: g, label: GROUPS[g].label, count: count(g) })),
            { id: 'pending', label: 'Needs review', count: count('pending') }
          ]}
        />
      </div>
      <div className="grid grid-cols-[1fr_320px] gap-6">
        <div className="space-y-6">
          <div className="grid grid-cols-5 gap-3">
            {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => {
              const n = (all.data ?? []).filter((i) => i.status === 'verified' && GROUPS[g].kinds.includes(i.kind)).length
              return (
                <button key={g} onClick={() => setGroup(g)} className={cx('rounded-2xl border bg-card p-4 text-left', group === g ? 'border-accent' : 'border-line hover:border-accent/40')}>
                  <Icon name={GROUPS[g].icon} size={24} className="text-accent" />
                  <div className="mt-2 text-sm font-semibold">{GROUPS[g].label}</div>
                  <div className="text-2xl font-bold">{n}</div>
                  <div className="text-xs text-muted">{GROUPS[g].sub}</div>
                </button>
              )
            })}
          </div>
          <Card
            title={<>Your Knowledge Items <span className="font-normal text-muted">({shown.length})</span></>}
            icon="layers"
            actions={
              <div className="w-52">
                <Select value={sort} onChange={(e) => setSort(e.target.value as 'updated' | 'title')}>
                  <option value="updated">Sort: Recently updated</option>
                  <option value="title">Sort: Title A–Z</option>
                </Select>
              </div>
            }
          >
            {shown.length === 0 ? (
              <Empty icon="search" title={q ? 'No matches' : 'Nothing here yet'}>{q ? 'Try a different word.' : 'Add items with the button above.'}</Empty>
            ) : (
              <ul className="space-y-2.5">
                {shown.map((i) => (
                  <li key={i.id} className="flex items-center gap-4 rounded-xl border border-line bg-elevated/40 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold">{i.title}</span>
                        <Badge tone="info">{KB_KIND_LABELS[i.kind]}</Badge>
                        <StatusBadge item={i} />
                        <ExperienceTypeTag t={i.experienceType} />
                      </div>
                      <div className="truncate text-sm text-muted">{i.extra.question || i.body || [i.role, i.organisation].filter(Boolean).join(' · ') || 'No details yet'}</div>
                    </div>
                    <span className="shrink-0 text-xs text-muted">Updated {relativeTime(i.updatedAt)}</span>
                    <ItemActions item={i} onEdit={() => setEditing({ item: i, kind: i.kind })} onChanged={reload} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Test Retrieval" icon="sparkles">
            <p className="mb-3 text-sm text-muted">Type an interview question to see which verified items the AI would receive.</p>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (probe.trim().length > 1) setProbeResult(await invoke('kb:previewRetrieval', { question: probe }))
              }}
              className="space-y-2"
            >
              <Input value={probe} onChange={(e) => setProbe(e.target.value)} placeholder="e.g. Tell me about a data project" />
              <Button size="sm" type="submit" className="w-full">Preview evidence</Button>
            </form>
            {probeResult && (
              <ul className="mt-3 space-y-2 text-sm">
                {probeResult.length === 0 && <li className="text-warning">No verified evidence matches. The AI would say so rather than invent anything.</li>}
                {probeResult.map((r) => (
                  <li key={r.id} className="rounded-lg bg-panel px-3 py-2">
                    <div className="font-medium">{r.title}</div>
                    <div className="text-xs text-muted">{KB_KIND_LABELS[r.kind]} · relevance {r.score}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Storage & Privacy" icon="shieldCheck" badge={<Badge tone="success">100% Local</Badge>}>
            <ul className="space-y-2 text-sm">
              {['All data is stored in a local database on this Mac', 'No cloud sync', 'Only the few items relevant to a question are sent to Claude when generating an answer', 'You can export or delete everything in Settings'].map((t) => (
                <li key={t} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-success" />{t}</li>
              ))}
            </ul>
            <div className="mt-4 rounded-xl border border-line bg-panel p-3">
              <div className="flex justify-between text-sm"><span>Local database</span><span className="text-muted">{dbMb.toFixed(1)} MB</span></div>
              <Progress value={Math.min(100, (dbMb / 100) * 100)} className="mt-2" />
            </div>
          </Card>
        </div>
      </div>
      <ItemEditor open={!!editing} item={editing?.item ?? null} defaultKind={editing?.kind} onClose={() => setEditing(null)} onSaved={reload} />
    </>
  )
}
