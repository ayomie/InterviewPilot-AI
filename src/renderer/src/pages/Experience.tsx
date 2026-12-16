import { useState } from 'react'
import type { KbItem, KbKind } from '@shared/kb'
import { invoke } from '../api'
import { Icon, type IconName } from '../components/icons'
import { ExperienceTypeTag, ItemActions, ItemEditor, StatusBadge } from '../components/ItemEditor'
import { Button, Card, Empty, PageHeader, Spinner, Tabs } from '../components/ui'
import { navigate, useLoad, useRoute } from '../lib/store'

type Tab = 'overview' | 'employment' | 'education' | 'qualification' | 'skill' | 'achievement' | 'leadership' | 'unclassified'

const SECTIONS: { kind: KbKind; title: string; icon: IconName; add: string; empty: string }[] = [
  { kind: 'employment', title: 'Employment History', icon: 'briefcase', add: 'Add Employment', empty: 'Add your roles, most recent first.' },
  { kind: 'education', title: 'Education', icon: 'graduation', add: 'Add Education', empty: 'Add degrees and other study.' },
  { kind: 'qualification', title: 'Qualifications & Certifications', icon: 'award', add: 'Add Qualification', empty: 'Add certificates, licences and training.' },
  { kind: 'skill', title: 'Key Skills', icon: 'layers', add: 'Add Skill', empty: 'Add skills and mark each as practical or theoretical.' },
  { kind: 'achievement', title: 'Key Achievements', icon: 'trophy', add: 'Add Achievement', empty: 'Add achievements you can evidence.' },
  { kind: 'leadership', title: 'Leadership & Volunteering', icon: 'users', add: 'Add Leadership', empty: 'Add leadership roles, societies and volunteering.' }
]

function Row({ item, onEdit, onChanged, compact }: { item: KbItem; onEdit: () => void; onChanged: () => void; compact?: boolean }) {
  const dates = [item.startDate, item.endDate].filter(Boolean).join(' – ')
  const bullets = item.body.split('\n').map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean)
  return (
    <div className="rounded-xl border border-line bg-elevated/40 p-4">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[16px] font-semibold">{item.kind === 'employment' ? item.organisation || item.title : item.title}</span>
            <StatusBadge item={item} />
            <ExperienceTypeTag t={item.experienceType} />
          </div>
          {(item.role || (item.kind === 'employment' && item.organisation && item.title !== item.organisation) || (item.kind !== 'employment' && item.organisation)) && (
            <div className="text-sm text-ink/80">{item.kind === 'employment' ? item.role || item.title : [item.organisation, item.role].filter(Boolean).join(' · ')}</div>
          )}
          {dates && (
            <div className="mt-1 flex items-center gap-1.5 text-sm text-muted">
              <Icon name="calendar" size={14} />
              {dates}
              {/present|current/i.test(item.endDate) && <span className="text-accent">(Current)</span>}
            </div>
          )}
        </div>
        <ItemActions item={item} onEdit={onEdit} onChanged={onChanged} />
      </div>
      {!compact && bullets.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-ink/85">
          {bullets.slice(0, 6).map((b, i) => (
            <li key={i} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />{b}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

function SkillChips({ items, onEdit, onAdd }: { items: KbItem[]; onEdit: (i: KbItem) => void; onAdd: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((s) => (
        <button
          key={s.id}
          onClick={() => onEdit(s)}
          title={s.status === 'verified' ? `Verified · ${s.experienceType}` : 'Not verified yet: click to add details and verify'}
          className={`rounded-full border px-3 py-1.5 text-sm ${s.status === 'verified' ? 'border-line bg-elevated' : 'border-dashed border-warning/50 text-muted'}`}
        >
          {s.title}
          {s.status === 'verified' && s.experienceType === 'theoretical' && <span className="ml-1 text-xs text-sky-300">(theory)</span>}
        </button>
      ))}
      <button onClick={onAdd} className="rounded-full border border-accent/50 px-3 py-1.5 text-sm text-accent">+ Add Skill</button>
    </div>
  )
}

export default function Experience() {
  const route = useRoute()
  const [tab, setTab] = useState<Tab>((route.params?.['tab'] as Tab) ?? 'overview')
  const { data, reload } = useLoad(() => invoke('kb:listItems', { kinds: ['employment', 'education', 'qualification', 'skill', 'achievement', 'leadership', 'experience'] }))
  const [editing, setEditing] = useState<{ item: KbItem | null; kind: KbKind } | null>(null)
  if (!data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  const items = data.filter((i) => i.status !== 'rejected')
  const of = (k: KbKind) => items.filter((i) => i.kind === k)
  const unclassified = of('experience')
  const edit = (item: KbItem) => setEditing({ item, kind: item.kind })
  const add = (kind: KbKind) => setEditing({ item: null, kind })

  const section = (s: (typeof SECTIONS)[number], compact = false) => (
    <Card key={s.kind} title={s.title} icon={s.icon} actions={<Button size="sm" variant="outline" icon="plus" onClick={() => add(s.kind)}>{s.add}</Button>}>
      {s.kind === 'skill' ? (
        of('skill').length ? <SkillChips items={of('skill')} onEdit={edit} onAdd={() => add('skill')} /> : <p className="text-sm text-muted">{s.empty}</p>
      ) : of(s.kind).length === 0 ? (
        <p className="text-sm text-muted">{s.empty}</p>
      ) : (
        <div className="space-y-3">{of(s.kind).map((i) => <Row key={i.id} item={i} compact={compact} onEdit={() => edit(i)} onChanged={reload} />)}</div>
      )}
    </Card>
  )

  return (
    <>
      <PageHeader
        icon="briefcase"
        title="My Experience"
        subtitle="Your work history, education, skills, qualifications and achievements. Verified items are the only facts the AI uses."
        actions={
          <>
            <Button variant="secondary" icon="upload" onClick={() => navigate('cv')}>Import from CV</Button>
            <Button icon="plus" onClick={() => add(tab === 'overview' || tab === 'unclassified' ? 'employment' : tab)}>Add Experience</Button>
          </>
        }
      />
      <Tabs
        className="mb-6"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview', icon: 'home' },
          { id: 'employment', label: 'Employment', icon: 'briefcase', count: of('employment').length },
          { id: 'education', label: 'Education', icon: 'graduation', count: of('education').length },
          { id: 'qualification', label: 'Qualifications', icon: 'award', count: of('qualification').length },
          { id: 'skill', label: 'Skills', icon: 'layers', count: of('skill').length },
          { id: 'achievement', label: 'Achievements', icon: 'trophy', count: of('achievement').length },
          { id: 'leadership', label: 'Leadership', icon: 'users', count: of('leadership').length },
          ...(unclassified.length ? [{ id: 'unclassified' as const, label: 'To sort', icon: 'alert' as const, count: unclassified.length }] : [])
        ]}
      />
      {unclassified.length > 0 && tab === 'overview' && (
        <div className="mb-6 rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm text-amber-100">
          <b>{unclassified.length} starter items</b> name organisations you mentioned (for example {unclassified.slice(0, 3).map((u) => u.title).join(', ')}). They contain no details yet. Open each one, choose what it is (employment, project, leadership…), add your own accurate details and verify it.{' '}
          <button className="font-semibold text-accent underline" onClick={() => setTab('unclassified')}>Sort them now</button>
        </div>
      )}
      {tab === 'overview' && (
        <div className="grid grid-cols-[1.15fr_1fr] gap-6">
          <div className="space-y-6">{section(SECTIONS[0]!)}{section(SECTIONS[5]!, true)}</div>
          <div className="space-y-6">{[SECTIONS[1]!, SECTIONS[2]!, SECTIONS[3]!, SECTIONS[4]!].map((s) => section(s, true))}</div>
        </div>
      )}
      {tab === 'unclassified' && (
        <Card title="Starter items to sort" icon="alert">
          {unclassified.length === 0 ? <Empty title="All sorted" icon="check" /> : <div className="space-y-3">{unclassified.map((i) => <Row key={i.id} item={i} onEdit={() => edit(i)} onChanged={reload} />)}</div>}
        </Card>
      )}
      {SECTIONS.filter((s) => s.kind === tab).map((s) => section(s))}
      <ItemEditor open={!!editing} item={editing?.item ?? null} defaultKind={editing?.kind} onClose={() => setEditing(null)} onSaved={() => reload()} />
    </>
  )
}
