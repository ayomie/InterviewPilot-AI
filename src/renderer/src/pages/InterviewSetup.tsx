import { useEffect, useState } from 'react'
import { ANSWER_MODE_LABELS, type AnswerMode } from '@shared/ai'
import { PROFILE_LABELS } from '@shared/kb'
import { invoke } from '../api'
import { MicPicker, SystemSourcePicker } from '../components/AudioPickers'
import { Icon, type IconName } from '../components/icons'
import { Button, Card, Checkbox, cx, LevelBars, Notice, PageHeader, Select, Spinner, Toggle } from '../components/ui'
import { useAudioDevices, useAudioTest } from '../hooks/useAudio'
import { startInterview, useInterview } from '../hooks/useInterview'
import { navigate, updateSetting, useLoad, useRoute, useSettings } from '../lib/store'

const MODES: { id: AnswerMode; icon: IconName; sub: string }[] = [
  { id: 'talking_points', icon: 'bars', sub: 'Key points to glance at (10–20 s)' },
  { id: 'concise', icon: 'chat', sub: 'Short spoken answer (20–40 s)' },
  { id: 'detailed', icon: 'file', sub: 'Comprehensive response (60–90 s)' },
  { id: 'star', icon: 'star', sub: 'Situation, Task, Action, Result' },
  { id: 'technical', icon: 'code', sub: 'Concept, implementation, trade-offs' },
  { id: 'scenario', icon: 'bulb', sub: 'Step-by-step approach to a scenario' }
]

function Step({ n, title, sub, children, actions }: { n: number; title: string; sub: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <Card>
      <div className="mb-4 flex items-start gap-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-elevated font-semibold">{n}</span>
        <div className="flex-1">
          <div className="text-lg font-semibold">{title}</div>
          <div className="text-sm text-muted">{sub}</div>
        </div>
        {actions}
      </div>
      {children}
    </Card>
  )
}

export default function InterviewSetup() {
  const route = useRoute()
  const settings = useSettings()
  const iv = useInterview()
  const jobs = useLoad(() => invoke('jobs:list'))
  const docs = useLoad(() => invoke('kb:listDocuments'))
  const keys = useLoad(() => invoke('secrets:status'))
  const dev = useAudioDevices()
  const test = useAudioTest(dev.refresh)
  const [jobId, setJobId] = useState<number | null>(null)
  const [consent, setConsent] = useState({ participants: false, employer: false })
  useEffect(() => {
    if (!jobs.data) return
    const fromRoute = route.params?.['jobId'] as number | undefined
    setJobId(fromRoute ?? jobs.data.find((j) => j.isActive)?.id ?? null)
  }, [jobs.data, route.params])

  if (!settings || !jobs.data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  const job = jobs.data.find((j) => j.id === jobId) ?? null
  const cv = (docs.data ?? []).find((d) => d.kind === 'cv' && d.isPrimary)
  const keysOk = keys.data?.configured.deepgram && keys.data?.configured.anthropic
  const audioOk = settings['audio.systemSource'] === 'native' || !!settings['audio.systemDeviceId'] || settings['audio.micEnabled']
  const running = iv.state.status !== 'idle'
  const canStart = !!keysOk && audioOk && consent.participants && consent.employer && !running && !iv.starting

  async function start() {
    await test.stop()
    if (job) {
      await invoke('jobs:setActive', { id: job.id })
      await updateSetting('ai.activeProfile', job.sector)
    }
    const ok = await startInterview({ kind: 'live', jobProfileId: job?.id ?? null, title: job ? `${job.title} – ${job.company}` : null, consent }, settings!)
    if (ok) navigate('live')
  }

  const summary: { label: string; value: string; ok: boolean; edit: () => void }[] = [
    { label: 'Job Profile', value: job ? `${job.title} (${PROFILE_LABELS[job.sector]})` : 'None: general answers', ok: !!job, edit: () => navigate('jobs') },
    { label: 'CV', value: cv?.fileName ?? 'No CV uploaded', ok: !!cv, edit: () => navigate('cv') },
    { label: 'Audio', value: [settings['audio.systemSource'] === 'native' ? 'Mac system audio' : settings['audio.systemDeviceId'] ? 'Virtual device' : null, settings['audio.micEnabled'] ? 'microphone' : null].filter(Boolean).join(' + ') || 'Not configured', ok: audioOk, edit: () => navigate('audio') },
    { label: 'Answer Preferences', value: `${ANSWER_MODE_LABELS[settings['ai.defaultMode']]}${settings['ai.autoAnswer'] ? ', auto-detect questions' : ', manual'}`, ok: true, edit: () => {} },
    { label: 'API keys', value: keysOk ? 'Deepgram and Anthropic saved' : 'Missing: add them in Settings', ok: !!keysOk, edit: () => navigate('settings', { tab: 'keys' }) }
  ]

  return (
    <>
      <PageHeader crumbs={[{ label: 'Home', onClick: () => navigate('dashboard') }, { label: 'Interview Setup' }]} icon="calendar" title="Interview Setup" subtitle="Configure your interview session, select your resources and choose how you want answers." />
      <div className="grid grid-cols-[1fr_360px] gap-6">
        <div className="space-y-5">
          <Step n={1} title="Job Profile" sub="Select the role you're interviewing for." actions={<Button size="sm" variant="secondary" icon="plus" onClick={() => navigate('jobs')}>Add Job Profile</Button>}>
            <Select value={jobId ?? ''} onChange={(e) => setJobId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">No specific role (general answers)</option>
              {jobs.data.map((j) => <option key={j.id} value={j.id}>{j.title} · {j.company} · {PROFILE_LABELS[j.sector]}</option>)}
            </Select>
          </Step>
          <Step n={2} title="CV" sub="Answers use the facts you have verified from your CV and profile." actions={<Button size="sm" variant="secondary" icon="eye" onClick={() => navigate('cv')}>Manage</Button>}>
            {cv ? (
              <div className="flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3"><Icon name="file" className="text-accent" /><div><div className="font-medium">{cv.fileName}</div><div className="text-xs text-muted">Active CV</div></div></div>
            ) : (
              <Notice tone="warn">No CV uploaded. Answers will only use items you added manually.</Notice>
            )}
          </Step>
          <Step n={3} title="Audio Source" sub="Select and test your audio input for the interview.">
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                <SystemSourcePicker settings={settings} dev={dev} disabled={test.running || running} />
                {test.running && <LevelBars rms={test.levels.system?.rms} bars={20} />}
              </div>
              <div className="space-y-2">
                <MicPicker settings={settings} dev={dev} disabled={test.running || running} />
                {test.running && <LevelBars rms={test.levels.mic?.rms} bars={20} />}
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between">
              <div className="text-sm">
                {test.error && <span className="text-danger">{test.error}</span>}
                {test.running && !test.error && (
                  <span className={cx(test.heard.system || test.heard.mic ? 'text-success' : 'text-muted')}>
                    {test.heard.system ? 'System audio detected. ' : test.levels.system ? 'Play some audio to check system capture. ' : ''}
                    {test.heard.mic ? 'Microphone detected.' : test.levels.mic ? 'Say something to check the microphone.' : ''}
                  </span>
                )}
              </div>
              <Button size="sm" variant="secondary" icon={test.running ? 'stop' : 'play'} disabled={running} onClick={() => (test.running ? test.stop() : test.start(settings))}>{test.running ? 'Stop test' : 'Test Audio'}</Button>
            </div>
          </Step>
          <Step n={4} title="Answer Preferences" sub="Choose how answers are generated and displayed. You can switch format per question during the interview.">
            <div className="grid grid-cols-3 gap-3">
              {MODES.map((m) => (
                <button key={m.id} onClick={() => updateSetting('ai.defaultMode', m.id)} className={cx('rounded-xl border p-3 text-left', settings['ai.defaultMode'] === m.id ? 'border-accent bg-primary/10' : 'border-line hover:border-accent/40')}>
                  <div className="flex items-center gap-2 font-semibold"><Icon name={m.icon} size={16} className="text-accent" />{ANSWER_MODE_LABELS[m.id]}</div>
                  <div className="mt-1 text-xs text-muted">{m.sub}</div>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">Behavioural, technical and scenario questions automatically use STAR, technical and scenario formats. Your choice applies to other questions.</p>
            <div className="mt-3 grid grid-cols-2 gap-6">
              <Toggle checked={settings['ai.autoAnswer']} onChange={(v) => updateSetting('ai.autoAnswer', v)} label="Detect questions automatically" description="Draft an answer as soon as the interviewer finishes a question." />
              <div>
                <div className="mb-1 text-sm font-medium">Answer length</div>
                <Select value={settings['ai.length']} onChange={(e) => updateSetting('ai.length', e.target.value as 'short' | 'standard' | 'long')}>
                  <option value="short">Short</option>
                  <option value="standard">Standard</option>
                  <option value="long">Long</option>
                </Select>
              </div>
            </div>
          </Step>
          <Card>
            <div className="mb-3 flex items-center gap-2 text-lg font-semibold"><Icon name="shieldCheck" className="text-accent" />Consent and permission</div>
            <div className="space-y-3">
              <Checkbox checked={consent.participants} onChange={(v) => setConsent((c) => ({ ...c, participants: v }))}>
                All participants have agreed to this conversation being transcribed and processed by AI services (Deepgram for speech-to-text and Anthropic Claude for answers).
              </Checkbox>
              <Checkbox checked={consent.employer} onChange={(v) => setConsent((c) => ({ ...c, employer: v }))}>
                The interviewer or employer permits the use of live AI assistance in this interview.
              </Checkbox>
            </div>
            <p className="mt-3 text-xs text-muted">Your confirmation is recorded locally with the session. Raw audio is never saved; only the transcript and answers are stored on this Mac.</p>
          </Card>
          {iv.error && <Notice tone="error">{iv.error}</Notice>}
          <Button size="lg" className="w-full" icon="play" disabled={!canStart} loading={iv.starting} onClick={start}>
            {running ? 'An interview is already running' : 'Start Interview'}
          </Button>
        </div>
        <Card className="self-start">
          <div className="mb-4 text-center">
            <div className="mx-auto mb-4 grid size-20 place-items-center rounded-2xl border border-line bg-elevated text-accent"><Icon name="monitor" size={40} /></div>
            <div className="text-xl font-semibold">{canStart ? 'Ready to start?' : 'Almost ready'}</div>
            <p className="mt-1 text-sm text-muted">Review the configuration below and start when you're ready.</p>
          </div>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {summary.map((s) => (
              <li key={s.label} className="flex items-start gap-3 px-4 py-3">
                <Icon name={s.ok ? 'checkCircle' : 'alert'} className={s.ok ? 'text-success' : 'text-warning'} />
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{s.label}</div><div className="truncate text-xs text-muted">{s.value}</div></div>
                <button className="text-sm text-accent" onClick={s.edit}>Edit</button>
              </li>
            ))}
            <li className="flex items-start gap-3 px-4 py-3">
              <Icon name={consent.participants && consent.employer ? 'checkCircle' : 'alert'} className={consent.participants && consent.employer ? 'text-success' : 'text-warning'} />
              <div className="text-sm"><div className="font-semibold">Consent</div><div className="text-xs text-muted">{consent.participants && consent.employer ? 'Confirmed' : 'Tick both boxes to continue'}</div></div>
            </li>
          </ul>
          <div className="mt-4"><Notice tone="info">Use only with appropriate participant consent and employer permission.</Notice></div>
        </Card>
      </div>
    </>
  )
}
