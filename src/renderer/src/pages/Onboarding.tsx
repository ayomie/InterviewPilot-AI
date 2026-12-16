import { useState } from 'react'
import { IS_WIN } from '../lib/platform'
import { invoke } from '../api'
import { MicPicker, SystemSourcePicker } from '../components/AudioPickers'
import { Icon, Logo, type IconName } from '../components/icons'
import { Button, cx, Field, Input, LevelBars, Notice, Spinner } from '../components/ui'
import { useAudioDevices, useAudioTest } from '../hooks/useAudio'
import { navigate, toast, updateSetting, useLoad, useSettings } from '../lib/store'
import { DropZone, useCvUpload } from './MyCV'

const STEPS: { title: string; icon: IconName }[] = [
  { title: 'Welcome', icon: 'home' },
  { title: 'Import CV', icon: 'file' },
  { title: 'Your Experience', icon: 'briefcase' },
  { title: 'Audio Setup', icon: 'headphones' },
  { title: 'Connect APIs', icon: 'key' },
  { title: 'All Set', icon: 'checkCircle' }
]

function KeyStep() {
  const status = useLoad(() => invoke('secrets:status'))
  const [vals, setVals] = useState({ anthropic: '', deepgram: '' })
  const [check, setCheck] = useState<Record<string, string>>({})
  async function save(p: 'anthropic' | 'deepgram') {
    try {
      await invoke('secrets:set', { provider: p, value: vals[p].trim() })
      setVals((v) => ({ ...v, [p]: '' }))
      void status.reload()
      const r = p === 'anthropic' ? await invoke('ai:validateKey') : await invoke('transcription:validateKey')
      setCheck((c) => ({ ...c, [p]: r.ok ? 'Connected' : r.reason }))
    } catch (e) {
      toast(String(e), 'error')
    }
  }
  return (
    <div className="space-y-5">
      {(['anthropic', 'deepgram'] as const).map((p) => (
        <Field key={p} label={p === 'anthropic' ? 'Anthropic API key (answers and feedback)' : 'Deepgram API key (live transcription)'} hint={check[p] ?? (status.data?.configured[p] ? 'Saved securely in the macOS Keychain-backed store.' : undefined)}>
          <div className="flex gap-2">
            <Input type="password" autoComplete="off" value={vals[p]} onChange={(e) => setVals((v) => ({ ...v, [p]: e.target.value }))} placeholder={status.data?.configured[p] ? '•••••••• saved' : 'Paste key'} />
            <Button disabled={vals[p].trim().length < 8} onClick={() => save(p)}>Save</Button>
          </div>
        </Field>
      ))}
      <p className="text-xs text-muted">Keys are encrypted and only used by the app's background process; this window can never read them back. Get keys at console.anthropic.com and console.deepgram.com. Both services are paid per use.</p>
    </div>
  )
}

export default function Onboarding() {
  const settings = useSettings()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(settings?.['profile.name'] ?? '')
  const counts = useLoad(() => invoke('kb:counts'))
  const cv = useCvUpload(() => void counts.reload())
  const dev = useAudioDevices()
  const test = useAudioTest(dev.refresh)
  if (!settings) return <div className="grid h-screen place-items-center text-accent"><Spinner size={28} /></div>

  async function finish(to: Parameters<typeof navigate>[0] = 'dashboard') {
    if (test.running) await test.stop()
    if (name.trim()) await updateSetting('profile.name', name.trim())
    await updateSetting('onboarding.completed', true)
    navigate(to)
  }
  const next = async () => {
    if (step === 3 && test.running) await test.stop()
    if (step === 0 && name.trim()) await updateSetting('profile.name', name.trim())
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  return (
    <div className="flex h-screen flex-col bg-app">
      <div className="drag h-10 shrink-0" />
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-8 pb-8">
        <div className="mb-8 flex items-center gap-3">
          <Logo size={36} />
          <span className="text-xl font-bold">InterviewPilot <span className="text-accent">AI</span></span>
          <button className="ml-auto text-sm text-muted hover:text-ink" onClick={() => finish()}>Skip setup</button>
        </div>
        <ol className="mb-8 grid grid-cols-6 gap-2">
          {STEPS.map((s, i) => (
            <li key={s.title} className="text-center">
              <div className={cx('mx-auto mb-2 grid size-10 place-items-center rounded-full border-2', i < step ? 'border-accent bg-accent text-app' : i === step ? 'border-accent text-accent' : 'border-line text-muted')}>
                {i < step ? <Icon name="check" size={18} strokeWidth={3} /> : <Icon name={s.icon} size={18} />}
              </div>
              <div className={cx('text-xs', i === step ? 'font-semibold text-ink' : 'text-muted')}>{s.title}</div>
            </li>
          ))}
        </ol>
        <div className="flex-1 overflow-y-auto rounded-2xl border border-line bg-card p-8">
          {step === 0 && (
            <div className="space-y-5">
              <h1 className="text-3xl font-bold">Welcome to InterviewPilot AI</h1>
              <p className="text-ink/85">Prepare for interviews and, where the interviewer allows it, get live answer suggestions grounded only in your own verified experience.</p>
              <ul className="space-y-2 text-sm">
                {['Answers use only facts you have reviewed and verified. Nothing is invented.', 'Profiles, transcripts and history stay on this Mac. Raw audio is never saved.', 'Live assistance needs participant consent and employer permission, confirmed each time.'].map((t) => (
                  <li key={t} className="flex gap-2"><Icon name="checkCircle" className="text-success" size={18} />{t}</li>
                ))}
              </ul>
              <Field label="What should we call you? (optional)"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></Field>
            </div>
          )}
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold">Import your CV</h2>
              <p className="text-sm text-muted">The text is read on this Mac and split into suggested items. You review and verify each one before the AI may use it.</p>
              <DropZone busy={cv.busy} onBrowse={cv.browse} onFile={cv.drop} />
              {cv.warning && <Notice tone="warn">{cv.warning}</Notice>}
              {counts.data && counts.data.pending > 0 && <Notice tone="ok">{counts.data.pending} items are waiting for your review.</Notice>}
            </div>
          )}
          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold">Your experience</h2>
              <p className="text-ink/85">Your knowledge base has {counts.data?.verified ?? 0} verified and {counts.data?.pending ?? 0} pending items. Starter items for your roles, education and skills are there with names only: open each one, add real details, and verify it.</p>
              <Notice tone="info">Until you verify an item, the AI treats it as unknown and will say it has no evidence rather than guess.</Notice>
              <div className="flex gap-3">
                <Button variant="secondary" icon="briefcase" onClick={() => finish('experience')}>Review experience now</Button>
                <Button variant="secondary" icon="layers" onClick={() => finish('knowledge')}>Open knowledge base</Button>
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-5">
              <h2 className="text-2xl font-bold">Audio setup</h2>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2"><SystemSourcePicker settings={settings} dev={dev} disabled={test.running} />{test.running && <LevelBars rms={test.levels.system?.rms} bars={20} />}</div>
                <div className="space-y-2"><MicPicker settings={settings} dev={dev} disabled={test.running} />{test.running && <LevelBars rms={test.levels.mic?.rms} bars={20} />}</div>
              </div>
              <div className="flex items-center gap-3">
                <Button variant="secondary" icon={test.running ? 'stop' : 'play'} onClick={() => (test.running ? test.stop() : test.start(settings))}>{test.running ? 'Stop test' : 'Test audio'}</Button>
                {test.running && <span className="text-sm text-muted">{test.heard.system ? 'System audio detected. ' : 'Play a video to test system audio. '}{test.heard.mic ? 'Microphone detected.' : 'Say something.'}</span>}
              </div>
              {test.error && <Notice tone="error">{test.error}</Notice>}
              <p className="text-xs text-muted">{IS_WIN ? 'Windows may ask for microphone access the first time.' : 'macOS may ask for microphone and "System Audio Recording" permission the first time.'} You can fine-tune this later in Settings › Audio Configuration.</p>
            </div>
          )}
          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold">Connect APIs</h2>
              <KeyStep />
            </div>
          )}
          {step === 5 && (
            <div className="space-y-5 text-center">
              <div className="mx-auto grid size-20 place-items-center rounded-full bg-success text-app"><Icon name="check" size={40} strokeWidth={3} /></div>
              <h2 className="text-3xl font-bold">You're all set{name.trim() ? `, ${name.trim().split(' ')[0]}` : ''}</h2>
              <p className="text-muted">Next: verify your experience, add a job profile, then try a mock interview.</p>
              <div className="flex justify-center gap-3">
                <Button variant="secondary" onClick={() => finish('jobs')}>Add a job profile</Button>
                <Button onClick={() => finish()}>Go to dashboard</Button>
              </div>
            </div>
          )}
        </div>
        <div className="mt-6 flex justify-between">
          <Button variant="ghost" icon="chevronLeft" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</Button>
          {step < STEPS.length - 1 && <Button iconRight="arrowRight" onClick={next}>Continue</Button>}
        </div>
      </div>
    </div>
  )
}
