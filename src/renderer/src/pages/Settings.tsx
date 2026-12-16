import { useState } from 'react'
import { IS_WIN } from '../lib/platform'
import { ANSWER_MODE_LABELS, ANSWER_MODES } from '@shared/ai'
import type { SecretProvider, SecretsStatus } from '@shared/ipc'
import { PROFILE_LABELS, PROFILES } from '@shared/kb'
import { errorMessage, invoke } from '../api'
import { Icon } from '../components/icons'
import { Badge, Button, Card, ConfirmDialog, Field, Input, Notice, PageHeader, Select, Spinner, Tabs, Toggle } from '../components/ui'
import { act, navigate, toast, updateSetting, useLoad, useRoute, useSettings } from '../lib/store'

type Tab = 'general' | 'keys' | 'ai' | 'privacy'

const KEY_INFO: Record<SecretProvider, { name: string; sub: string; letter: string; url: string }> = {
  anthropic: { name: 'Anthropic Claude', sub: 'Answer generation, CV extraction and interview feedback.', letter: 'A', url: 'https://console.anthropic.com/settings/keys' },
  deepgram: { name: 'Deepgram', sub: 'Real-time speech-to-text transcription.', letter: 'D', url: 'https://console.deepgram.com/' }
}

function KeyRow({ provider, status, onChange }: { provider: SecretProvider; status: SecretsStatus; onChange: (s: SecretsStatus) => void }) {
  const [value, setValue] = useState('')
  const [show, setShow] = useState(false)
  const [check, setCheck] = useState<{ ok: boolean; msg: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const configured = status.configured[provider]
  const info = KEY_INFO[provider]
  async function test() {
    setBusy(true)
    setCheck(null)
    try {
      const r = provider === 'deepgram' ? await invoke('transcription:validateKey') : await invoke('ai:validateKey')
      setCheck(r.ok ? { ok: true, msg: 'Connected' } : { ok: false, msg: r.reason })
    } catch (e) {
      setCheck({ ok: false, msg: errorMessage(e) })
    }
    setBusy(false)
  }
  return (
    <div className="grid grid-cols-[44px_1fr_minmax(260px,1.2fr)_auto] items-center gap-4 border-b border-line py-4 last:border-0">
      <span className="grid size-11 place-items-center rounded-xl bg-elevated text-lg font-bold">{info.letter}</span>
      <div>
        <div className="font-semibold">{info.name}</div>
        <div className="text-xs text-muted">{info.sub} <a className="text-accent" href={info.url} target="_blank" rel="noreferrer">Get a key</a></div>
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} placeholder={configured ? '•••••••••••• saved (enter a new key to replace)' : 'Paste API key'} />
          <button className="absolute top-1/2 right-3 -translate-y-1/2 text-muted" onClick={() => setShow((s) => !s)} aria-label="Show or hide what you typed"><Icon name="eye" size={16} /></button>
        </div>
        <Button disabled={value.trim().length < 8} onClick={async () => { const r = await act(() => invoke('secrets:set', { provider, value: value.trim() }), 'Key saved securely'); if (r) { onChange(r.value); setValue(''); void test() } }}>Save</Button>
      </div>
      <div className="flex min-w-40 items-center justify-end gap-2">
        {busy ? <Spinner /> : check ? <span className={`text-sm ${check.ok ? 'text-success' : 'text-danger'}`}>{check.ok ? '● Connected' : check.msg}</span> : <span className="text-sm text-muted">{configured ? '● Saved' : '○ Not connected'}</span>}
        {configured && <Button size="sm" variant="ghost" onClick={test}>Test</Button>}
        {configured && <Button size="sm" variant="ghost" onClick={async () => { const r = await act(() => invoke('secrets:clear', { provider }), 'Key removed'); if (r) { onChange(r.value); setCheck(null) } }}>Remove</Button>}
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const route = useRoute()
  const [tab, setTab] = useState<Tab>((route.params?.['tab'] as Tab) ?? 'general')
  const settings = useSettings()
  const keys = useLoad(() => invoke('secrets:status'))
  const info = useLoad(() => invoke('app:getInfo'))
  const [wipe, setWipe] = useState<'history' | 'knowledge' | 'everything' | null>(null)
  const g = globalThis as Record<string, unknown>
  const isolated = typeof g['require'] === 'undefined' && typeof g['process'] === 'undefined'
  if (!settings) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>

  return (
    <>
      <PageHeader icon="settings" title="Settings" subtitle="Configure your APIs, audio, privacy and application preferences." />
      <Tabs
        className="mb-6"
        value={tab}
        onChange={(t) => setTab(t)}
        tabs={[
          { id: 'general', label: 'General', icon: 'settings' },
          { id: 'keys', label: 'API Keys', icon: 'key' },
          { id: 'ai', label: 'AI & Transcription', icon: 'sparkles' },
          { id: 'privacy', label: 'Privacy & Data', icon: 'shield' }
        ]}
      />
      {tab === 'general' && (
        <div className="grid grid-cols-2 gap-6">
          <Card title="Account Preferences" icon="user">
            <div className="space-y-4">
              <Field label="Your name" hint="Shown on your profile summary. Stored only on this Mac.">
                <Input defaultValue={settings['profile.name']} onBlur={(e) => e.target.value !== settings['profile.name'] && updateSetting('profile.name', e.target.value.trim())} placeholder="Your name" />
              </Field>
              <Field label="Default answer style">
                <Select value={settings['ai.defaultMode']} onChange={(e) => updateSetting('ai.defaultMode', e.target.value as typeof settings['ai.defaultMode'])}>{ANSWER_MODES.map((m) => <option key={m} value={m}>{ANSWER_MODE_LABELS[m]}</option>)}</Select>
              </Field>
              <Field label="Answer length">
                <Select value={settings['ai.length']} onChange={(e) => updateSetting('ai.length', e.target.value as 'short' | 'standard' | 'long')}><option value="short">Short</option><option value="standard">Standard</option><option value="long">Long</option></Select>
              </Field>
              <Field label="Interview profile" hint="Which experience is prioritised. Setting a job profile as your target updates this.">
                <Select value={settings['ai.activeProfile']} onChange={(e) => updateSetting('ai.activeProfile', e.target.value as typeof settings['ai.activeProfile'])}>{PROFILES.map((p) => <option key={p} value={p}>{PROFILE_LABELS[p]}</option>)}</Select>
              </Field>
            </div>
          </Card>
          <div className="space-y-6">
            <Card title="Audio Configuration" icon="wave">
              <p className="mb-4 text-sm text-muted">Choose the system audio source and microphone, test levels and set up the BlackHole fallback.</p>
              <Button icon="sliders" onClick={() => navigate('audio')}>Open Audio Configuration</Button>
            </Card>
            <Card title="Appearance" icon="monitor">
              <p className="text-sm text-muted">InterviewPilot uses a dark theme designed for low glare during calls. A light theme is not available.</p>
            </Card>
            <Card title="Setup guide" icon="info">
              <p className="mb-4 text-sm text-muted">Run the welcome steps again: CV import, audio and API keys.</p>
              <Button variant="secondary" onClick={() => updateSetting('onboarding.completed', false)}>Show onboarding</Button>
            </Card>
          </div>
        </div>
      )}
      {tab === 'keys' && keys.data && (
        <Card title="API Keys" icon="key">
          {!keys.data.encryptionAvailable && <Notice tone="error">Secure storage is unavailable on this computer, so keys cannot be saved.</Notice>}
          <p className="mb-2 text-sm text-muted">Keys are encrypted with {IS_WIN ? 'Windows (DPAPI) protected' : 'macOS Keychain-backed'} storage and used only by the app's background process. They are never shown again or sent to this window.</p>
          {(['anthropic', 'deepgram'] as SecretProvider[]).map((p) => <KeyRow key={p} provider={p} status={keys.data!} onChange={() => void keys.reload()} />)}
        </Card>
      )}
      {tab === 'ai' && (
        <div className="grid grid-cols-2 gap-6">
          <Card title="Claude models" icon="sparkles">
            <div className="space-y-4">
              <Field label="Fast model" hint="Concise answers, talking points, STAR, CV extraction and question writing.">
                <Select value={settings['ai.fastModel']} onChange={(e) => updateSetting('ai.fastModel', e.target.value)}>
                  <option value="claude-haiku-5-5">Claude Haiku 5.5 (fastest)</option>
                  <option value="claude-sonnet-5-5">Claude Sonnet 5.5</option>
                  <option value="claude-opus-5-5">Claude Opus 5.5</option>
                </Select>
              </Field>
              <Field label="Higher-capability model" hint="Technical, detailed and scenario answers, and interview analysis.">
                <Select value={settings['ai.deepModel']} onChange={(e) => updateSetting('ai.deepModel', e.target.value)}>
                  <option value="claude-opus-5-5">Claude Opus 5.5 (most capable)</option>
                  <option value="claude-sonnet-5-5">Claude Sonnet 5.5</option>
                  <option value="claude-haiku-5-5">Claude Haiku 5.5</option>
                </Select>
              </Field>
              <Field label="Reasoning effort for the higher-capability model" hint="Low is fastest in a live interview; higher effort thinks longer before answering.">
                <Select value={settings['ai.deepEffort']} onChange={(e) => updateSetting('ai.deepEffort', e.target.value as 'low' | 'medium' | 'high')}><option value="low">Low (fastest)</option><option value="medium">Medium</option><option value="high">High</option></Select>
              </Field>
              <Toggle checked={settings['ai.autoAnswer']} onChange={(v) => updateSetting('ai.autoAnswer', v)} label="Answer detected questions automatically" />
              <Toggle checked={settings['ai.cvExtraction']} onChange={(v) => updateSetting('ai.cvExtraction', v)} label="Use Claude for CV extraction" description="Otherwise an offline parser runs on this Mac." />
              <p className="text-xs text-muted">Opus and Sonnet requests use Anthropic's server-side fallback, so a request declined by safety classifiers is retried on a fallback model instead of failing.</p>
            </div>
          </Card>
          <Card title="Transcription (Deepgram)" icon="wave">
            <div className="space-y-4">
              <Field label="Model" hint="Flux has built-in turn detection designed for conversations. Nova-3 uses silence-based endpointing.">
                <Select value={settings['transcription.model']} onChange={(e) => updateSetting('transcription.model', e.target.value as 'flux-general-en' | 'nova-3')}><option value="flux-general-en">Flux English (recommended)</option><option value="nova-3">Nova-3</option></Select>
              </Field>
              <Field label={`End-of-turn confidence: ${settings['transcription.eotThreshold'].toFixed(2)}`} hint="Higher waits longer before deciding the interviewer has finished (Flux only).">
                <input type="range" min={0.5} max={0.95} step={0.05} value={settings['transcription.eotThreshold']} onChange={(e) => updateSetting('transcription.eotThreshold', Number(e.target.value))} className="w-full accent-[#00d86f]" />
              </Field>
            </div>
          </Card>
        </div>
      )}
      {tab === 'privacy' && (
        <div className="grid grid-cols-2 gap-6">
          <Card title="Privacy & Data" icon="shield">
            <ul className="mb-4 space-y-2 text-sm">
              {[
                'Profiles, transcripts, answers and history are stored in a local database on this Mac.',
                'Raw audio is never saved. Only the optional 5-second diagnostic recording in Audio Configuration writes audio, to a folder you choose.',
                'During an interview, audio is streamed to Deepgram for transcription, and each question plus the few relevant verified items are sent to Anthropic.',
                'Anonymous usage data is never collected.'
              ].map((t) => <li key={t} className="flex gap-2"><Icon name="check" size={16} className="mt-0.5 text-success" />{t}</li>)}
            </ul>
            <Field label="Keep interview history for" hint="Older sessions are deleted automatically when the app starts.">
              <Select value={settings['privacy.retentionDays']} onChange={(e) => updateSetting('privacy.retentionDays', Number(e.target.value))}>
                <option value={0}>Forever</option><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>1 year</option>
              </Select>
            </Field>
          </Card>
          <div className="space-y-6">
            <Card title="Export and delete" icon="database">
              <div className="space-y-3">
                <Button variant="secondary" icon="download" onClick={async () => { const r = await act(() => invoke('data:export')); if (r && 'savedTo' in r.value) toast(`Exported to ${r.value.savedTo}`) }}>Export all my data (JSON)</Button>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button variant="ghost" icon="trash" onClick={() => setWipe('history')}>Delete interview history</Button>
                  <Button variant="ghost" icon="trash" onClick={() => setWipe('knowledge')}>Delete knowledge base</Button>
                  <Button variant="danger" icon="trash" onClick={() => setWipe('everything')}>Delete everything</Button>
                </div>
                <p className="text-xs text-muted">API keys are not deleted here; remove them in API Keys.</p>
              </div>
            </Card>
            <Card title="Security self-check" icon="lock">
              <ul className="space-y-2 text-sm">
                <li className="flex items-center gap-2">{isolated ? <Badge tone="success">Pass</Badge> : <Badge tone="danger">Fail</Badge>}Window is isolated from Node.js</li>
                <li className="flex items-center gap-2">{keys.data?.encryptionAvailable ? <Badge tone="success">Pass</Badge> : <Badge tone="danger">Fail</Badge>}Keychain-backed encryption available</li>
              </ul>
              {info.data && <p className="mt-3 text-xs text-muted" data-selectable>Data folder: {info.data.userDataPath}<br />Version {info.data.appVersion} · Electron {info.data.electron} · {info.data.osVersion} ({info.data.arch})</p>}
            </Card>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={!!wipe}
        onClose={() => setWipe(null)}
        title="Permanently delete data?"
        confirmLabel="Delete permanently"
        message={wipe === 'everything' ? 'All interview history, transcripts, answers, your knowledge base, documents, job profiles, usage and consent records will be deleted. This cannot be undone.' : wipe === 'history' ? 'All interview sessions, transcripts, answers and analyses will be deleted. This cannot be undone.' : 'All knowledge items, uploaded documents and job profiles will be deleted. This cannot be undone.'}
        onConfirm={async () => wipe && (await act(() => invoke('data:deleteAll', { confirm: 'DELETE', scope: wipe }), 'Data deleted'))}
      />
    </>
  )
}
