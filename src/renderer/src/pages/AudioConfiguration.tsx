import { useState } from 'react'
import { IS_WIN, OS_NAME } from '../lib/platform'
import { errorMessage, invoke } from '../api'
import { MicPicker, SystemSourcePicker } from '../components/AudioPickers'
import { Icon } from '../components/icons'
import { Badge, Button, Card, LevelBars, Notice, PageHeader, Spinner } from '../components/ui'
import { useAudioDevices, useAudioTest } from '../hooks/useAudio'
import { useInterview } from '../hooks/useInterview'
import { navigate, useSettings } from '../lib/store'

export default function AudioConfiguration() {
  const settings = useSettings()
  const iv = useInterview()
  const dev = useAudioDevices()
  const test = useAudioTest(dev.refresh)
  const [diag, setDiag] = useState<string | null>(null)
  if (!settings) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  const busy = iv.state.status !== 'idle'
  const sys = test.stats?.sources.system
  const mic = test.stats?.sources.mic

  async function record() {
    setDiag('Recording 5 seconds…')
    try {
      const r = await invoke('audio:recordDiagnostic', { seconds: 5 })
      setDiag('cancelled' in r ? 'Test recording discarded (no folder chosen).' : r.savedTo.length ? `Saved: ${r.savedTo.join(', ')}` : 'Nothing saved: no audio frames arrived.')
    } catch (e) {
      setDiag(errorMessage(e))
    }
  }

  return (
    <>
      <PageHeader crumbs={[{ label: 'Settings', onClick: () => navigate('settings') }, { label: 'Audio Configuration' }]} icon="wave" title="Audio Configuration" subtitle="Set up and test your audio devices for interviews, transcription and live assistance." />
      {busy && <div className="mb-4"><Notice tone="warn">An interview is running. Stop it to change or test audio devices.</Notice></div>}
      <div className="grid grid-cols-[1.2fr_1fr] gap-6">
        <div className="space-y-6">
          <Card title="Microphone (Input)" icon="mic">
            <p className="mb-4 text-sm text-muted">Select the device to capture your voice.</p>
            <MicPicker settings={settings} dev={dev} disabled={busy || test.running} />
            <div className="mt-5">
              <div className="mb-2 text-sm font-semibold">Live Input Level</div>
              <div className="flex items-center justify-between">
                <LevelBars rms={test.levels.mic?.rms} bars={26} />
                {test.levels.mic ? <Badge tone={test.heard.mic ? 'success' : 'neutral'}>{test.heard.mic ? 'Hearing you' : 'Listening'}</Badge> : <span className="text-xs text-muted">Not testing</span>}
              </div>
              {test.levels.mic && test.silentFor.mic > 5 && <p className="mt-2 text-xs text-warning">Silent for {Math.floor(test.silentFor.mic)} s. Speak, or check the microphone permission and device.</p>}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-xl border border-line bg-panel px-4 py-3 text-sm">
              <span>Microphone permission: <b className={dev.perm?.microphone === 'granted' ? 'text-success' : 'text-warning'}>{dev.perm?.microphone ?? '…'}</b></span>
              <span className="flex gap-2">
                {dev.perm?.microphone !== 'granted' && <Button size="sm" onClick={dev.requestMic}>Request</Button>}
                <Button size="sm" variant="ghost" onClick={() => invoke('audio:openPrivacySettings', { pane: 'microphone' })}>Open {OS_NAME} settings</Button>
              </span>
            </div>
          </Card>
          <Card title="System Audio Capture" icon="monitor">
            <p className="mb-4 text-sm text-muted">Capture the interviewer's audio from Zoom, Microsoft Teams, Google Meet or your browser.</p>
            <SystemSourcePicker settings={settings} dev={dev} disabled={busy || test.running} />
            <div className="mt-5 flex items-center justify-between">
              <LevelBars rms={test.levels.system?.rms} bars={26} />
              {test.levels.system ? <Badge tone={test.heard.system ? 'success' : 'neutral'}>{test.heard.system ? 'Audio detected' : 'Waiting for audio'}</Badge> : <span className="text-xs text-muted">Not testing</span>}
            </div>
            {test.levels.system && test.silentFor.system > 5 && (
              <p className="mt-2 text-xs text-warning">Silent for {Math.floor(test.silentFor.system)} s. Play something (a video or a Zoom test call). {IS_WIN ? 'If it stays silent, check that sound is playing through your default output device in Windows Sound settings.' : 'If it stays silent, allow InterviewPilot under Privacy & Security › Screen & System Audio Recording (System Audio Recording Only), then restart the app. Or use BlackHole below.'}</p>
            )}
            <div className="mt-4 flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => invoke('audio:openPrivacySettings', { pane: 'screen' })}>{IS_WIN ? 'Open Windows sound settings' : 'Open system audio permission'}</Button>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Test Your Audio" icon="play">
            <p className="mb-4 text-sm text-muted">Start a capture to check both sources. Audio is analysed in memory only.</p>
            <Button className="w-full" size="lg" icon={test.running ? 'stop' : 'mic'} variant={test.running ? 'danger' : 'primary'} disabled={busy} onClick={() => (test.running ? test.stop() : test.start(settings))}>
              {test.running ? 'Stop test' : 'Start audio test'}
            </Button>
            {test.error && <div className="mt-3"><Notice tone="error">{test.error}</Notice></div>}
            {test.stats && (
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-muted">
                <div className="rounded-lg bg-panel p-3"><div className="font-semibold text-ink">System</div>{sys?.frames ?? 0} frames · {(sys?.seconds ?? 0).toFixed(1)} s</div>
                <div className="rounded-lg bg-panel p-3"><div className="font-semibold text-ink">Microphone</div>{mic?.frames ?? 0} frames · {(mic?.seconds ?? 0).toFixed(1)} s</div>
              </div>
            )}
            <div className="mt-4 border-t border-line pt-4">
              <Button size="sm" variant="secondary" icon="download" disabled={!test.running || test.stats?.diagnostic.recording} onClick={record}>Save a 5-second test recording…</Button>
              <p className="mt-2 text-xs text-muted">The only feature that writes audio to disk, as WAV files in a folder you choose. For troubleshooting.</p>
              {diag && <p className="mt-2 text-xs" data-selectable>{diag}</p>}
            </div>
          </Card>
          {!IS_WIN && <Card title="Fallback: BlackHole virtual device" icon="info">
            <p className="mb-3 text-sm text-muted">{dev.blackHoles.length ? <span className="text-success">BlackHole detected. Choose it as the system audio source.</span> : 'BlackHole is not installed. Only needed if native capture does not work.'}</p>
            <ol className="space-y-2 text-sm text-ink/85">
              <li>1. Install BlackHole 2ch (existential.audio/blackhole, or <code>brew install blackhole-2ch</code>) and restart.</li>
              <li>2. In Audio MIDI Setup click +, Create Multi-Output Device, tick your headphones first, then BlackHole 2ch (enable drift correction for BlackHole).</li>
              <li>3. Set the Multi-Output Device as your Mac's output, or as the speaker in Zoom or Teams.</li>
              <li>4. Choose BlackHole 2ch above as the system audio source.</li>
            </ol>
          </Card>}
          <div className="flex items-start gap-3 rounded-2xl border border-accent/30 bg-primary/10 p-4 text-sm">
            <Icon name="headphones" size={20} className="text-accent" />
            <p>{IS_WIN ? 'Native capture records what this PC plays, so wired, USB and Bluetooth headphones all work. No virtual audio device is needed on Windows.' : 'Native capture records the system output before it reaches your headphones, so wired, USB and Bluetooth headphones all work on macOS 14.2 or later.'}</p>
          </div>
        </div>
      </div>
    </>
  )
}
