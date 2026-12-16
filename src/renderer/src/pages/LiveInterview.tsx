import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioSessionStats, AudioSource, MediaAccessStatus, Settings } from '@shared/ipc'
import { errorMessage, invoke } from '../api'
import { AudioCapture, isBlackHole, listAudioInputs, type Levels } from '../audio/capture'
import { Button, Card, Notice, NotYetBuilt, Page } from '../components/ui'

const SILENCE_RMS = 0.0005

function Meter({ value }: { value: number }) {
  // Map RMS (0..1) to a perceptual-ish 0..100% using dBFS over a 60 dB range.
  const db = value > 0 ? 20 * Math.log10(value) : -100
  const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100))
  return (
    <div className="h-2 w-full overflow-hidden rounded bg-slate-800">
      <div className="h-full bg-emerald-500 transition-[width] duration-75" style={{ width: `${pct}%` }} />
    </div>
  )
}

function SourcePanel({ name, src, stats, levels, silentFor }: {
  name: string
  src: AudioSource
  stats: AudioSessionStats | null
  levels: Levels
  silentFor: number
}) {
  const s = stats?.sources[src]
  const lv = levels[src]
  return (
    <div className="space-y-2 rounded-md border border-slate-800 p-3">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{name}</span>
        <span className="text-xs text-slate-400">{lv?.label ?? 'not capturing'}</span>
      </div>
      <Meter value={lv?.rms ?? 0} />
      <div className="grid grid-cols-4 gap-2 text-xs text-slate-400">
        <span>Frames in main: {s?.frames ?? 0}</span>
        <span>Audio: {(s?.seconds ?? 0).toFixed(1)} s</span>
        <span>Level (main): {s ? (20 * Math.log10(Math.max(s.rms, 1e-5))).toFixed(0) : '–'} dBFS</span>
        <span>Rejected: {s?.droppedInvalid ?? 0}</span>
      </div>
      {lv && silentFor > 5 && (
        <p className="text-xs text-amber-300">
          Silent for {Math.floor(silentFor)} s.{' '}
          {src === 'system'
            ? 'Play audio (for example a YouTube video or a Zoom test call). If it stays silent, macOS is likely withholding system audio: allow this app under Screen & System Audio Recording, then restart it. Or use BlackHole.'
            : 'Speak into the microphone. If it stays silent, check the microphone permission and input device.'}
        </p>
      )}
    </div>
  )
}

export default function LiveInterview() {
  const capture = useRef(new AudioCapture())
  const [settings, setSettings] = useState<Settings | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [perm, setPerm] = useState<{ microphone: MediaAccessStatus; screen: MediaAccessStatus } | null>(null)
  const [running, setRunning] = useState(false)
  const [stats, setStats] = useState<AudioSessionStats | null>(null)
  const [levels, setLevels] = useState<Levels>({ system: null, mic: null })
  const [error, setError] = useState<string | null>(null)
  const [diagMsg, setDiagMsg] = useState<string | null>(null)
  const silentSince = useRef<Record<AudioSource, number | null>>({ system: null, mic: null })
  const [silentFor, setSilentFor] = useState<Record<AudioSource, number>>({ system: 0, mic: 0 })

  const refreshDevices = useCallback(async () => {
    setDevices(await listAudioInputs())
    setPerm(await invoke('audio:getPermissions'))
  }, [])

  useEffect(() => {
    void invoke('settings:getAll').then(setSettings)
    void refreshDevices()
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    const cap = capture.current
    cap.onEnded = (src) => setError(`The ${src === 'system' ? 'system audio' : 'microphone'} stream ended unexpectedly.`)
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
      void cap.stop()
      void invoke('audio:stopSession')
    }
  }, [refreshDevices])

  useEffect(() => {
    if (!running) return
    const id = setInterval(async () => {
      setLevels({ ...capture.current.levels })
      const st = await invoke('audio:getStats')
      setStats(st)
      const now = Date.now()
      const next: Record<AudioSource, number> = { system: 0, mic: 0 }
      for (const src of ['system', 'mic'] as const) {
        const lv = capture.current.levels[src]
        if (!lv || lv.peak > SILENCE_RMS * 4) silentSince.current[src] = null
        else silentSince.current[src] ??= now
        const since = silentSince.current[src]
        next[src] = since ? (now - since) / 1000 : 0
      }
      setSilentFor(next)
    }, 200)
    return () => clearInterval(id)
  }, [running])

  async function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings(await invoke('settings:set', { key, value }))
  }

  async function start() {
    if (!settings) return
    setError(null)
    setDiagMsg(null)
    const wantSystem = settings['audio.systemSource'] === 'native' || !!settings['audio.systemDeviceId']
    const sources: AudioSource[] = [...(wantSystem ? ['system' as const] : []), ...(settings['audio.micEnabled'] ? ['mic' as const] : [])]
    if (sources.length === 0) {
      setError('Choose a system audio device or enable the microphone.')
      return
    }
    try {
      await invoke('audio:startSession', { sources })
      await capture.current.start({
        system: !wantSystem
          ? null
          : settings['audio.systemSource'] === 'native'
            ? { mode: 'native' }
            : { mode: 'device', deviceId: settings['audio.systemDeviceId']! },
        mic: settings['audio.micEnabled'] ? { deviceId: settings['audio.micDeviceId'] } : null
      })
      silentSince.current = { system: null, mic: null }
      setRunning(true)
      void refreshDevices() // labels become available after permission
    } catch (e) {
      await invoke('audio:stopSession')
      setError(errorMessage(e))
    }
  }

  async function stop() {
    await capture.current.stop()
    setStats(await invoke('audio:stopSession'))
    setLevels({ system: null, mic: null })
    setRunning(false)
  }

  async function recordDiagnostic() {
    setDiagMsg('Recording 5 seconds…')
    try {
      const r = await invoke('audio:recordDiagnostic', { seconds: 5 })
      setDiagMsg('cancelled' in r ? 'Test recording discarded (no folder chosen).' : `Saved: ${r.savedTo.join(', ') || 'nothing (no frames received)'}`)
    } catch (e) {
      setDiagMsg(errorMessage(e))
    }
  }

  const blackHoles = devices.filter(isBlackHole)
  const otherInputs = devices.filter((d) => !isBlackHole(d))

  return (
    <Page title="Live Interview" subtitle="Phase 2: audio capture test. Transcription and answers come next.">
      <Card title="Permissions">
        {perm && (
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span>Microphone: <b>{perm.microphone}</b></span>
            {perm.microphone !== 'granted' && (
              <Button variant="secondary" onClick={async () => { await invoke('audio:requestMicAccess'); void refreshDevices() }}>Request</Button>
            )}
            <Button variant="secondary" onClick={() => invoke('audio:openPrivacySettings', { pane: 'microphone' })}>Microphone settings</Button>
            <Button variant="secondary" onClick={() => invoke('audio:openPrivacySettings', { pane: 'screen' })}>System audio settings</Button>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">
          System audio uses macOS "System Audio Recording Only" permission, which macOS cannot report in advance: start a
          capture and play something to check it. Full Screen Recording is not needed. During development macOS asks on
          behalf of the app that launched InterviewPilot (for example Terminal), not InterviewPilot itself.
        </p>
      </Card>

      {settings && (
        <Card title="Sources">
          <div className="grid grid-cols-2 gap-6 text-sm">
            <div className="space-y-2">
              <label className="block font-medium">Interviewer audio (system output)</label>
              <select
                disabled={running}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5"
                value={settings['audio.systemSource'] === 'native' ? 'native' : (settings['audio.systemDeviceId'] ?? '')}
                onChange={async (e) => {
                  if (e.target.value === 'native') await update('audio.systemSource', 'native')
                  else {
                    await update('audio.systemDeviceId', e.target.value || null)
                    await update('audio.systemSource', 'device')
                  }
                }}
              >
                <option value="native">Native macOS capture (recommended)</option>
                {blackHoles.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label} (virtual device)</option>)}
                {otherInputs.map((d) => <option key={d.deviceId} value={d.deviceId}>Input: {d.label || 'Unnamed device'}</option>)}
              </select>
              <p className="text-xs text-slate-400">
                Native capture records what Zoom, Teams or your browser play, even through headphones.
                {blackHoles.length === 0 && ' BlackHole not detected.'}
              </p>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 font-medium">
                <input type="checkbox" disabled={running} checked={settings['audio.micEnabled']} onChange={(e) => update('audio.micEnabled', e.target.checked)} />
                Your microphone
              </label>
              <select
                disabled={running || !settings['audio.micEnabled']}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5"
                value={settings['audio.micDeviceId'] ?? ''}
                onChange={(e) => update('audio.micDeviceId', e.target.value || null)}
              >
                <option value="">System default microphone</option>
                {otherInputs.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Unnamed device'}</option>)}
              </select>
              <p className="text-xs text-slate-400">Captured separately so your words are labelled "Me".</p>
            </div>
          </div>
        </Card>
      )}

      <Card title="Audio test">
        <div className="mb-4 flex gap-2">
          {!running ? <Button onClick={start}>Start capture</Button> : <Button variant="danger" onClick={stop}>Stop</Button>}
          <Button variant="secondary" disabled={!running || stats?.diagnostic.recording} onClick={recordDiagnostic}>
            Save 5 s test recording…
          </Button>
        </div>
        {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
        {diagMsg && <div className="mb-4"><Notice tone="info">{diagMsg}</Notice></div>}
        <div className="space-y-3">
          <SourcePanel name="Interviewer (system audio)" src="system" stats={stats} levels={levels} silentFor={silentFor.system} />
          <SourcePanel name="Me (microphone)" src="mic" stats={stats} levels={levels} silentFor={silentFor.mic} />
        </div>
        <p className="mt-3 text-xs text-slate-400">Audio is streamed to the background process in memory only. Nothing is saved unless you click "Save 5 s test recording".</p>
      </Card>

      <Card title="Fallback: BlackHole">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-300">
          <li>Install BlackHole 2ch from existential.audio/blackhole (or <code>brew install blackhole-2ch</code>), then restart.</li>
          <li>Open Audio MIDI Setup, click +, choose "Create Multi-Output Device", tick your headphones (first) and BlackHole 2ch. Enable drift correction for BlackHole.</li>
          <li>Set the Multi-Output Device as the system output (or as the speaker in Zoom/Teams).</li>
          <li>Choose "BlackHole 2ch" above as the interviewer audio source.</li>
        </ol>
      </Card>

      <Card title="Transcript and answers">
        <NotYetBuilt phase={3} what="Live Deepgram transcription" />
      </Card>
    </Page>
  )
}
