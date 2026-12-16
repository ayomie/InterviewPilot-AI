import { useMemo, useState } from 'react'
import type { KbItem } from '@shared/kb'
import { invoke } from '../api'
import { Icon } from '../components/icons'
import { ExperienceTypeTag, ItemActions, ItemEditor, StatusBadge } from '../components/ItemEditor'
import { Button, Card, Chips, cx, Empty, PageHeader, SearchBox, Spinner } from '../components/ui'
import { useLoad } from '../lib/store'

function initials(s: string) {
  return s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || 'P'
}

export default function Projects() {
  const { data, reload } = useLoad(() => invoke('kb:listItems', { kinds: ['project'] }))
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [sel, setSel] = useState<number | null>(null)
  const [editing, setEditing] = useState<{ item: KbItem | null } | null>(null)

  const projects = (data ?? []).filter((p) => p.status !== 'rejected')
  const cats = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of projects) if (p.extra.category) m.set(p.extra.category, (m.get(p.extra.category) ?? 0) + 1)
    return [...m.entries()]
  }, [projects])
  const shown = projects.filter(
    (p) => (cat === 'all' || p.extra.category === cat) && (!q || `${p.title} ${p.organisation} ${p.body} ${p.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase()))
  )
  const current = shown.find((p) => p.id === sel) ?? shown[0] ?? null

  if (!data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  return (
    <>
      <PageHeader icon="layers" title="My Projects" subtitle="Your key projects, technologies and real-world impact. Verified projects are used as interview evidence." actions={<Button size="lg" icon="plus" onClick={() => setEditing({ item: null })}>Add Project</Button>} />
      {projects.length === 0 ? (
        <Empty icon="layers" title="No projects yet" action={<Button icon="plus" onClick={() => setEditing({ item: null })}>Add your first project</Button>}>
          Add projects such as apps you have built, data analyses or design work. Record only outcomes you can evidence.
        </Empty>
      ) : (
        <div className="grid grid-cols-[400px_1fr] gap-6">
          <div className="space-y-4">
            <SearchBox value={q} onChange={setQ} placeholder="Search projects…" />
            <Chips value={cat} onChange={setCat} options={[{ id: 'all', label: 'All', count: projects.length }, ...cats.map(([c, n]) => ({ id: c, label: c, count: n }))]} />
            <ul className="space-y-3">
              {shown.map((p) => (
                <li key={p.id}>
                  <button onClick={() => setSel(p.id)} className={cx('flex w-full items-center gap-4 rounded-2xl border p-4 text-left', current?.id === p.id ? 'border-accent bg-primary/10' : 'border-line bg-card hover:border-accent/40')}>
                    <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-lg font-bold text-white">{initials(p.title)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">{p.title}</span>
                        <span className="shrink-0 text-xs text-muted">{[p.startDate, p.endDate].filter(Boolean).join(' – ')}</span>
                      </span>
                      <span className="block truncate text-sm text-muted">{p.organisation || p.body.slice(0, 60)}</span>
                    </span>
                  </button>
                </li>
              ))}
              {shown.length === 0 && <li className="text-sm text-muted">No projects match.</li>}
            </ul>
          </div>
          {current && (
            <Card className="self-start">
              <div className="flex items-start gap-5 border-b border-line pb-5">
                <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-primary text-3xl font-bold text-white">{initials(current.title)}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-2xl font-bold">{current.title}</h2>
                    <StatusBadge item={current} />
                    <ExperienceTypeTag t={current.experienceType} />
                  </div>
                  {current.organisation && <div className="text-muted">{current.organisation}</div>}
                  <div className="mt-2 flex flex-wrap gap-4 text-sm text-muted">
                    {(current.startDate || current.endDate) && <span className="flex items-center gap-1.5"><Icon name="calendar" size={15} />{[current.startDate, current.endDate].filter(Boolean).join(' – ')}</span>}
                    {current.role && <span className="flex items-center gap-1.5"><Icon name="user" size={15} />{current.role}</span>}
                  </div>
                </div>
                <ItemActions item={current} onEdit={() => setEditing({ item: current })} onChanged={reload} />
              </div>
              <div className="space-y-6 pt-5">
                {current.needsDetails && <p className="rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-amber-100">This project has no details yet. Click edit to add your own overview, responsibilities and evidence.</p>}
                {current.body && (
                  <section>
                    <h3 className="mb-1.5 text-lg font-semibold">Overview</h3>
                    <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink/85" data-selectable>{current.body}</p>
                  </section>
                )}
                {current.tags.length > 0 && (
                  <section>
                    <h3 className="mb-2 text-lg font-semibold">Technologies</h3>
                    <div className="flex flex-wrap gap-2">{current.tags.map((t) => <span key={t} className="rounded-full border border-line bg-elevated px-3 py-1.5 text-sm">{t}</span>)}</div>
                  </section>
                )}
                {(current.extra.responsibilities.length > 0 || current.extra.outcomes.length > 0) && (
                  <div className="grid grid-cols-2 gap-6">
                    {[
                      { t: 'My Responsibilities', l: current.extra.responsibilities, i: 'briefcase' as const },
                      { t: 'Outcomes & Impact', l: current.extra.outcomes, i: 'bars' as const }
                    ].map((s) => (
                      <section key={s.t}>
                        <h3 className="mb-2 flex items-center gap-2 text-lg font-semibold"><Icon name={s.i} className="text-accent" />{s.t}</h3>
                        {s.l.length ? (
                          <ul className="space-y-2 text-sm">{s.l.map((x, i) => <li key={i} className="flex gap-2"><Icon name="checkCircle" size={16} className="mt-0.5 text-accent" />{x}</li>)}</ul>
                        ) : (
                          <p className="text-sm text-muted">None recorded.</p>
                        )}
                      </section>
                    ))}
                  </div>
                )}
                {current.extra.links.length > 0 && (
                  <section>
                    <h3 className="mb-2 text-lg font-semibold">Project Links</h3>
                    <div className="flex flex-wrap gap-3">
                      {current.extra.links.map((l) => (
                        <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-2 text-sm hover:border-accent">
                          <Icon name="link" size={15} className="text-accent" />{l.label}<Icon name="external" size={14} className="text-muted" />
                        </a>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </Card>
          )}
        </div>
      )}
      <ItemEditor open={!!editing} item={editing?.item ?? null} defaultKind="project" onClose={() => setEditing(null)} onSaved={(i) => { setSel(i.id); void reload() }} />
    </>
  )
}
