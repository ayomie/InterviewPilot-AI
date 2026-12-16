import { useState } from 'react'
import type { KbDocument, KbItem } from '@shared/kb'
import { KB_KIND_LABELS } from '@shared/kb'
import { errorMessage, invoke } from '../api'
import { Icon } from '../components/icons'
import { ItemActions, ItemEditor, StatusBadge } from '../components/ItemEditor'
import { Badge, Button, Card, ConfirmDialog, cx, Empty, formatDate, Notice, PageHeader, Spinner, Tabs, Toggle } from '../components/ui'
import { act, navigate, toast, updateSetting, useLoad, useSettings } from '../lib/store'

type Tab = 'current' | 'versions' | 'text' | 'review'

export function useCvUpload(onDone: () => void) {
  const settings = useSettings()
  const [busy, setBusy] = useState(false)
  const [warning, setWarning] = useState<string | null>(null)
  const useAi = settings?.['ai.cvExtraction'] ?? false
  async function finish(p: Promise<{ cancelled: true } | { proposed: number; method: string; warning?: string }>) {
    setBusy(true)
    setWarning(null)
    try {
      const r = await p
      if ('cancelled' in r) return
      setWarning(r.warning ?? null)
      toast(`CV imported. ${r.proposed} item${r.proposed === 1 ? '' : 's'} proposed for your review (${r.method === 'ai' ? 'AI extraction' : 'offline parser'}).`)
      onDone()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  return {
    busy,
    warning,
    useAi,
    browse: () => finish(invoke('kb:importDocument', { kind: 'cv', useAi })),
    drop: async (f: File) => finish(invoke('kb:importBytes', { fileName: f.name, bytes: new Uint8Array(await f.arrayBuffer()), kind: 'cv', useAi }))
  }
}

export function DropZone({ onBrowse, onFile, busy }: { onBrowse: () => void; onFile: (f: File) => void; busy: boolean }) {
  const [over, setOver] = useState(false)
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files[0]
        if (f) onFile(f)
      }}
      className={cx('flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors', over ? 'border-accent bg-accent/5' : 'border-line')}
    >
      {busy ? <Spinner size={44} /> : <Icon name="upload" size={48} className="text-accent" />}
      <div className="text-xl font-semibold">{busy ? 'Reading your CV…' : 'Upload your CV'}</div>
      <div className="text-sm text-muted">Drag and drop your CV here, or</div>
      <Button onClick={onBrowse} disabled={busy} icon="file">Browse files</Button>
      <div className="text-xs text-muted">PDF, DOCX or TXT · up to 15 MB · scanned PDFs need OCR first</div>
    </div>
  )
}

export default function MyCV() {
  const [tab, setTab] = useState<Tab>('current')
  const docs = useLoad(() => invoke('kb:listDocuments'))
  const items = useLoad(() => invoke('kb:listItems', {}))
  const settings = useSettings()
  const [textId, setTextId] = useState<number | null>(null)
  const text = useLoad(() => (textId ? invoke('kb:documentText', { id: textId }) : Promise.resolve('')), [textId])
  const [editing, setEditing] = useState<KbItem | null>(null)
  const [del, setDel] = useState<KbDocument | null>(null)
  const reload = () => {
    void docs.reload()
    void items.reload()
  }
  const up = useCvUpload(reload)
  const cvs = (docs.data ?? []).filter((d) => d.kind === 'cv')
  const primary = cvs.find((d) => d.isPrimary) ?? cvs[0]
  const all = items.data ?? []
  const verified = all.filter((i) => i.status === 'verified')
  const fromCv = all.filter((i) => i.sourceDocumentId !== null && i.status === 'pending')
  const skills = verified.filter((i) => i.kind === 'skill')
  const roles = verified.filter((i) => i.kind === 'employment')
  const highlights = verified.filter((i) => ['education', 'qualification', 'achievement', 'leadership'].includes(i.kind))

  return (
    <>
      <PageHeader title="My CV" subtitle="Upload, manage and review the facts extracted from your CV. Nothing is used until you verify it." actions={<Button size="lg" icon="plus" onClick={up.browse} loading={up.busy}>Upload New CV</Button>} />
      <Tabs
        className="mb-6"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'current', label: 'Current CV', icon: 'file' },
          { id: 'versions', label: 'CV Versions', icon: 'layers', count: cvs.length },
          { id: 'text', label: 'Extracted Text', icon: 'eye' },
          { id: 'review', label: 'Review Extracted Items', icon: 'checkCircle', count: fromCv.length }
        ]}
      />
      {up.warning && <div className="mb-4"><Notice tone="warn">{up.warning}</Notice></div>}

      {tab === 'current' && (
        <div className="grid grid-cols-[1fr_1.1fr] gap-6">
          <div className="space-y-6">
            <Card>
              <DropZone onBrowse={up.browse} onFile={up.drop} busy={up.busy} />
              <div className="mt-4">
                <Toggle
                  checked={settings?.['ai.cvExtraction'] ?? false}
                  onChange={(v) => updateSetting('ai.cvExtraction', v)}
                  label="Use Claude to extract CV details"
                  description="More accurate. Sends the CV text to Anthropic. When off, an offline parser runs on this Mac."
                />
              </div>
            </Card>
            <Card title="Your Current CV" icon="file" badge={primary ? <Badge tone="success" icon="check">Active</Badge> : undefined}>
              {!primary ? (
                <Empty icon="file" title="No CV uploaded yet">Upload a PDF, DOCX or TXT file to start building your profile.</Empty>
              ) : (
                <div className="flex items-start gap-4 rounded-xl border border-line bg-elevated/40 p-4">
                  <div className="grid h-28 w-22 place-items-center rounded-lg bg-ink/90 text-xs font-bold text-app">{primary.fileName.split('.').pop()?.toUpperCase()}</div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="truncate font-semibold">{primary.fileName}</div>
                    <div className="text-sm text-muted">{(primary.sizeBytes / 1024).toFixed(0)} KB · {primary.textLength.toLocaleString()} characters extracted</div>
                    <div className="text-sm text-muted">Uploaded {formatDate(primary.createdAt, true)}</div>
                    <div className="flex gap-2 pt-2">
                      <Button size="sm" variant="secondary" icon="eye" onClick={() => { setTextId(primary.id); setTab('text') }}>View text</Button>
                      <Button size="sm" variant="secondary" icon="refresh" onClick={up.browse}>Replace</Button>
                      <Button size="sm" variant="danger" icon="trash" onClick={() => setDel(primary)}>Remove</Button>
                    </div>
                  </div>
                </div>
              )}
            </Card>
          </div>
          <Card title="Verified Profile Summary" icon="user" badge={verified.length ? <Badge tone="success" icon="check">{verified.length} verified</Badge> : undefined}>
            {verified.length === 0 ? (
              <Empty icon="checkCircle" title="Nothing verified yet" action={fromCv.length ? <Button onClick={() => setTab('review')}>Review {fromCv.length} extracted items</Button> : undefined}>
                After uploading, review the extracted items and verify the ones that are accurate. Only verified facts appear here and are used in answers.
              </Empty>
            ) : (
              <div className="space-y-5">
                {settings?.['profile.name'] && <div className="text-xl font-semibold">{settings['profile.name']}</div>}
                {highlights.length > 0 && (
                  <div>
                    <div className="mb-2 font-semibold">Key Highlights</div>
                    <ul className="space-y-1.5 text-sm">
                      {highlights.slice(0, 6).map((h) => (
                        <li key={h.id} className="flex gap-2"><Icon name="checkCircle" size={16} className="mt-0.5 text-success" />{h.title}{h.organisation && `, ${h.organisation}`}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {skills.length > 0 && (
                  <div>
                    <div className="mb-2 flex justify-between font-semibold">Core Skills <button className="text-sm font-normal text-accent" onClick={() => navigate('experience', { tab: 'skill' })}>Manage skills →</button></div>
                    <div className="flex flex-wrap gap-2">
                      {skills.slice(0, 20).map((s) => <span key={s.id} className="rounded-full border border-line bg-elevated px-3 py-1 text-sm">{s.title}</span>)}
                    </div>
                  </div>
                )}
                {roles.length > 0 && (
                  <div>
                    <div className="mb-2 flex justify-between font-semibold">Experience <button className="text-sm font-normal text-accent" onClick={() => navigate('experience')}>View full experience →</button></div>
                    <ul className="space-y-2 text-sm">
                      {roles.slice(0, 5).map((r) => (
                        <li key={r.id} className="flex justify-between gap-4"><span><span className="font-medium">{r.organisation || r.title}</span>{r.role && ` — ${r.role}`}</span><span className="shrink-0 text-muted">{[r.startDate, r.endDate].filter(Boolean).join(' – ')}</span></li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'versions' && (
        <Card title="Uploaded CVs and documents" icon="layers">
          {(docs.data ?? []).length === 0 ? (
            <Empty icon="file" title="No documents yet" />
          ) : (
            <ul className="divide-y divide-line">
              {(docs.data ?? []).map((d) => (
                <li key={d.id} className="flex items-center gap-4 py-3">
                  <Icon name="file" className="text-accent" />
                  <div className="flex-1">
                    <div className="font-medium">{d.fileName} {d.isPrimary && <Badge tone="success">Active CV</Badge>}</div>
                    <div className="text-sm text-muted">{d.kind === 'cv' ? 'CV' : d.kind.replace('_', ' ')} · {(d.sizeBytes / 1024).toFixed(0)} KB · {formatDate(d.createdAt, true)}</div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => { setTextId(d.id); setTab('text') }}>View text</Button>
                  {d.kind === 'cv' && !d.isPrimary && <Button size="sm" variant="subtle" onClick={async () => (await act(() => invoke('kb:setPrimaryDocument', { id: d.id }), 'Active CV changed')) && reload()}>Make active</Button>}
                  <Button size="sm" variant="ghost" icon="trash" onClick={() => setDel(d)}>Delete</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'text' && (
        <Card
          title="Extracted text"
          icon="eye"
          actions={
            <select className="rounded-lg border border-line bg-panel px-3 py-1.5 text-sm" value={textId ?? primary?.id ?? ''} onChange={(e) => setTextId(Number(e.target.value))}>
              {(docs.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.fileName}</option>)}
            </select>
          }
        >
          <p className="mb-3 text-sm text-muted">This is exactly what was read from the file. If something is missing here, it cannot be extracted. Use it to add items manually.</p>
          {textId === null && primary && <Button size="sm" onClick={() => setTextId(primary.id)}>Show text</Button>}
          {text.data && <pre data-selectable className="max-h-[60vh] overflow-auto rounded-xl bg-panel p-4 font-sans text-sm leading-relaxed whitespace-pre-wrap">{text.data}</pre>}
        </Card>
      )}

      {tab === 'review' && (
        <Card title="Items extracted from your CV" icon="checkCircle" actions={fromCv.length > 0 && <span className="text-sm text-muted">Verify accurate items, edit or reject the rest.</span>}>
          {fromCv.length === 0 ? (
            <Empty icon="checkCircle" title="Nothing waiting for review">Upload a CV to extract items, or add them manually in My Experience.</Empty>
          ) : (
            <ul className="space-y-3">
              {fromCv.map((i) => (
                <li key={i.id} className="flex items-start gap-4 rounded-xl border border-line bg-elevated/40 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">{KB_KIND_LABELS[i.kind]}</Badge>
                      <span className="font-semibold">{i.title}</span>
                      <StatusBadge item={i} />
                    </div>
                    <div className="mt-1 text-sm text-muted">{[i.role, i.organisation, [i.startDate, i.endDate].filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}</div>
                    {i.body && <p className="mt-2 line-clamp-3 text-sm whitespace-pre-line text-ink/80">{i.body}</p>}
                  </div>
                  <ItemActions item={i} onEdit={() => setEditing(i)} onChanged={reload} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <ItemEditor open={!!editing} item={editing} onClose={() => setEditing(null)} onSaved={reload} />
      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        title="Delete document?"
        message={`"${del?.fileName}" and its extracted text will be deleted, along with any of its extracted items you have not verified. Verified items stay.`}
        onConfirm={async () => del && (await act(() => invoke('kb:deleteDocument', { id: del.id, alsoPendingItems: true }), 'Document deleted')) && reload()}
      />
    </>
  )
}
