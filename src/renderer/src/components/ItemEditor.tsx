/** Create/edit any knowledge item, with verification. Used by CV, Experience, Projects and Knowledge Base. */
import { useEffect, useState } from 'react'
import { KB_KIND_LABELS, KB_KINDS, PROFILE_LABELS, PROFILES, type KbItem, type KbItemInput, type KbKind, type ProfileKey } from '@shared/kb'
import { invoke } from '../api'
import { act } from '../lib/store'
import { Badge, Button, Checkbox, cx, Field, IconButton, Input, Modal, Select, TextArea, ConfirmDialog } from './ui'
import { Icon } from './icons'

type Draft = Required<Pick<KbItemInput, 'kind' | 'title'>> & {
  organisation: string
  role: string
  startDate: string
  endDate: string
  body: string
  tags: string
  experienceType: 'practical' | 'theoretical' | 'unspecified'
  profiles: ProfileKey[]
  situation: string
  task: string
  action: string
  result: string
  question: string
  category: string
  responsibilities: string
  outcomes: string
  links: string
}

function toDraft(i: KbItem | null, kind: KbKind): Draft {
  return {
    kind: i?.kind ?? kind,
    title: i?.title ?? '',
    organisation: i?.organisation ?? '',
    role: i?.role ?? '',
    startDate: i?.startDate ?? '',
    endDate: i?.endDate ?? '',
    body: i?.body ?? '',
    tags: (i?.tags ?? []).join(', '),
    experienceType: i?.experienceType ?? 'unspecified',
    profiles: i?.profiles ?? ['general'],
    situation: i?.star?.situation ?? '',
    task: i?.star?.task ?? '',
    action: i?.star?.action ?? '',
    result: i?.star?.result ?? '',
    question: i?.extra.question ?? '',
    category: i?.extra.category ?? '',
    responsibilities: (i?.extra.responsibilities ?? []).join('\n'),
    outcomes: (i?.extra.outcomes ?? []).join('\n'),
    links: (i?.extra.links ?? []).map((l) => `${l.label} | ${l.url}`).join('\n')
  }
}

function fromDraft(d: Draft): KbItemInput {
  const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
  const hasStar = d.situation || d.task || d.action || d.result
  return {
    kind: d.kind,
    title: d.title.trim(),
    organisation: d.organisation.trim(),
    role: d.role.trim(),
    startDate: d.startDate.trim(),
    endDate: d.endDate.trim(),
    body: d.body.trim(),
    tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean),
    experienceType: d.experienceType,
    profiles: d.profiles.length ? d.profiles : ['general'],
    star: hasStar ? { situation: d.situation, task: d.task, action: d.action, result: d.result } : null,
    extra: {
      question: d.question.trim(),
      category: d.category.trim(),
      responsibilities: lines(d.responsibilities),
      outcomes: lines(d.outcomes),
      links: lines(d.links).map((l) => {
        const [label, url] = l.includes('|') ? l.split('|').map((x) => x.trim()) : [l, l]
        return { label: label || url!, url: url! }
      })
    }
  }
}

const ORG_LABEL: Partial<Record<KbKind, string>> = {
  employment: 'Employer',
  education: 'Institution',
  qualification: 'Awarding body',
  project: 'Subtitle or client',
  leadership: 'Organisation',
  achievement: 'Organisation (optional)',
  experience: 'Organisation'
}
const ROLE_LABEL: Partial<Record<KbKind, string>> = { employment: 'Job title', education: 'Grade or classification', project: 'Your role', leadership: 'Position', experience: 'Your role' }
const BODY_LABEL: Partial<Record<KbKind, string>> = {
  employment: 'Responsibilities and what you did (one per line works well)',
  project: 'Overview',
  prepared_answer: 'Your prepared answer',
  skill: 'How and where you have used it',
  evidence: 'Evidence details',
  employer_research: 'Research notes',
  education: 'Modules, dissertation or notes'
}

export function ItemEditor({ open, item, defaultKind = 'employment', onClose, onSaved, allowedKinds }: { open: boolean; item: KbItem | null; defaultKind?: KbKind; onClose: () => void; onSaved: (i: KbItem) => void; allowedKinds?: KbKind[] }) {
  const [d, setD] = useState<Draft>(() => toDraft(item, defaultKind))
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setD(toDraft(item, defaultKind))
      setConfirm(false)
    }
  }, [open, item, defaultKind])
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  const kinds = allowedKinds ?? KB_KINDS.filter((k) => k !== 'experience' || item?.kind === 'experience')
  const isStar = d.kind === 'star_example'
  const isProject = d.kind === 'project'
  const showDates = !['skill', 'prepared_answer', 'employer_research'].includes(d.kind)
  const showOrg = !['skill', 'prepared_answer'].includes(d.kind)

  async function save(verify: boolean) {
    setBusy(true)
    const r = await act(() => invoke('kb:saveItem', { id: item?.id ?? null, data: fromDraft(d), verify }), verify ? 'Saved and verified' : 'Saved for review')
    setBusy(false)
    if (r) {
      onSaved(r.value)
      onClose()
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? `Edit ${KB_KIND_LABELS[item.kind].toLowerCase()}` : `Add ${KB_KIND_LABELS[d.kind].toLowerCase()}`}
      width="max-w-3xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="secondary" onClick={() => save(false)} disabled={!d.title.trim() || busy}>
            Save for review
          </Button>
          <Button icon="checkCircle" onClick={() => save(true)} disabled={!d.title.trim() || !confirm || d.kind === 'experience' || busy}>
            Save and verify
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {item?.needsDetails && (
          <div className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-amber-100">
            This is a starter item that only names something you mentioned. Add your own accurate details before verifying it. The AI never uses unverified items.
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Type">
            <Select value={d.kind} onChange={(e) => set('kind', e.target.value as KbKind)}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {KB_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={isStar ? 'Short title for this example' : d.kind === 'skill' ? 'Skill name' : 'Title'}>
            <Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder={d.kind === 'skill' ? 'e.g. Python' : ''} />
          </Field>
        </div>
        {(isStar || d.kind === 'prepared_answer') && (
          <Field label="Interview question this answers (optional)">
            <Input value={d.question} onChange={(e) => set('question', e.target.value)} placeholder="e.g. Tell me about a time you handled conflict" />
          </Field>
        )}
        {showOrg && (
          <div className="grid grid-cols-2 gap-4">
            <Field label={ORG_LABEL[d.kind] ?? 'Organisation'}>
              <Input value={d.organisation} onChange={(e) => set('organisation', e.target.value)} />
            </Field>
            <Field label={ROLE_LABEL[d.kind] ?? 'Role'}>
              <Input value={d.role} onChange={(e) => set('role', e.target.value)} />
            </Field>
          </div>
        )}
        {showDates && (
          <div className="grid grid-cols-2 gap-4">
            <Field label="Start" hint="As you would write it on your CV, e.g. Aug 2023">
              <Input value={d.startDate} onChange={(e) => set('startDate', e.target.value)} />
            </Field>
            <Field label="End" hint="Or 'Present'">
              <Input value={d.endDate} onChange={(e) => set('endDate', e.target.value)} />
            </Field>
          </div>
        )}
        {isStar ? (
          <div className="grid grid-cols-2 gap-4">
            {(['situation', 'task', 'action', 'result'] as const).map((k) => (
              <Field key={k} label={k[0]!.toUpperCase() + k.slice(1)}>
                <TextArea value={d[k]} onChange={(e) => set(k, e.target.value)} rows={3} />
              </Field>
            ))}
          </div>
        ) : (
          <Field label={BODY_LABEL[d.kind] ?? 'Details'}>
            <TextArea value={d.body} onChange={(e) => set('body', e.target.value)} rows={5} />
          </Field>
        )}
        {isProject && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Your responsibilities (one per line)">
                <TextArea value={d.responsibilities} onChange={(e) => set('responsibilities', e.target.value)} rows={4} />
              </Field>
              <Field label="Outcomes you can evidence (one per line)" hint="Only real, checkable outcomes. Leave blank if unsure.">
                <TextArea value={d.outcomes} onChange={(e) => set('outcomes', e.target.value)} rows={4} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Category" hint="Used for filtering, e.g. Software, Data, UX">
                <Input value={d.category} onChange={(e) => set('category', e.target.value)} />
              </Field>
              <Field label="Links (Label | https://…, one per line)">
                <TextArea value={d.links} onChange={(e) => set('links', e.target.value)} rows={2} />
              </Field>
            </div>
          </>
        )}
        <Field label={isProject ? 'Technologies (comma separated)' : 'Tags or keywords (comma separated)'}>
          <Input value={d.tags} onChange={(e) => set('tags', e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Experience type" hint="Theoretical items are never described as hands-on work.">
            <Select value={d.experienceType} onChange={(e) => set('experienceType', e.target.value as Draft['experienceType'])}>
              <option value="practical">Practical (I have done this)</option>
              <option value="theoretical">Theoretical (I have studied this)</option>
              <option value="unspecified">Not specified</option>
            </Select>
          </Field>
          <Field label="Use for interview profiles">
            <div className="flex flex-wrap gap-2 pt-1">
              {PROFILES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => set('profiles', d.profiles.includes(p) ? d.profiles.filter((x) => x !== p) : [...d.profiles, p])}
                  className={cx('rounded-full border px-3 py-1 text-xs', d.profiles.includes(p) ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted')}
                >
                  {PROFILE_LABELS[p]}
                </button>
              ))}
            </div>
          </Field>
        </div>
        <div className="rounded-xl border border-line bg-panel px-4 py-3">
          <Checkbox checked={confirm} onChange={setConfirm}>
            I confirm this information is accurate and describes my own experience. Verified items are the only facts the AI may use about me.
          </Checkbox>
        </div>
      </div>
    </Modal>
  )
}

export function StatusBadge({ item }: { item: KbItem }) {
  if (item.status === 'verified') return <Badge tone="success" icon="check">Verified</Badge>
  if (item.status === 'rejected') return <Badge tone="danger">Rejected</Badge>
  if (item.needsDetails) return <Badge tone="warning">Needs your details</Badge>
  return <Badge tone="warning">Needs review</Badge>
}

/** Standard action buttons for an item row. */
export function ItemActions({ item, onEdit, onChanged }: { item: KbItem; onEdit: () => void; onChanged: () => void }) {
  const [del, setDel] = useState(false)
  return (
    <div className="flex shrink-0 items-center gap-2">
      {item.status !== 'verified' && !item.needsDetails && item.kind !== 'experience' && (
        <Button size="sm" variant="subtle" icon="check" onClick={async () => (await act(() => invoke('kb:setStatus', { id: item.id, status: 'verified' }), 'Verified')) && onChanged()}>
          Verify
        </Button>
      )}
      {item.status === 'pending' && (
        <IconButton icon="x" label="Reject" onClick={async () => (await act(() => invoke('kb:setStatus', { id: item.id, status: 'rejected' }))) && onChanged()} />
      )}
      <IconButton icon="edit" label="Edit" onClick={onEdit} />
      <IconButton icon="trash" label="Delete" tone="danger" onClick={() => setDel(true)} />
      <ConfirmDialog
        open={del}
        onClose={() => setDel(false)}
        title="Delete item?"
        message={`"${item.title}" will be removed from your knowledge base. This cannot be undone.`}
        onConfirm={async () => (await act(() => invoke('kb:deleteItem', { id: item.id }), 'Deleted')) && onChanged()}
      />
    </div>
  )
}

export function ExperienceTypeTag({ t }: { t: KbItem['experienceType'] }) {
  if (t === 'unspecified') return null
  return (
    <span className={cx('inline-flex items-center gap-1 text-xs', t === 'practical' ? 'text-accent' : 'text-sky-300')}>
      <Icon name={t === 'practical' ? 'briefcase' : 'book'} size={12} />
      {t === 'practical' ? 'Practical' : 'Theoretical'}
    </span>
  )
}
