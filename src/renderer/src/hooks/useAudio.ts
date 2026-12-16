/** Audio device listing, permissions and a standalone capture test (no transcription). */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioSessionStats, AudioSource, MediaAccessStatus, Settings } from '@shared/ipc'
import { errorMessage, invoke } from '../api'
import { AudioCapture, isBlackHole, listAudioInputs, type Levels } from '../audio/capture'

export function useAudioDevices() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [perm, setPerm] = useState<{ microphone: MediaAccessStatus; screen: MediaAccessStatus } | null>(null)
  const refresh = useCallback(async () => {
    setDevices(await listAudioInputs())
    setPerm(await invoke('audio:getPermissions'))
  }, [])
  useEffect(() => {
    void refresh()
    navigator.mediaDevices.addEventListener('devicechange', refresh)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refresh)
  }, [refresh])
  return {
    devices,
    blackHoles: devices.filter(isBlackHole),
    inputs: devices.filter((d) => !isBlackHole(d)),
    perm,
    refresh,
    async requestMic() {
      await invoke('audio:requestMicAccess')
      await refresh()
    }
  }
}

const SILENCE = 0.002

export function useAudioTest(onDevicesChanged?: () => void) {
  const capture = useRef(new AudioCapture())
  const [running, setRunning] = useState(false)
  const [levels, setLevels] = useState<Levels>({ system: null, mic: null })
  const [stats, setStats] = useState<AudioSessionStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [heard, setHeard] = useState<Record<AudioSource, boolean>>({ system: false, mic: false })
  const silentSince = useRef<Record<AudioSource, number | null>>({ system: null, mic: null })
  const [silentFor, setSilentFor] = useState<Record<AudioSource, number>>({ system: 0, mic: 0 })

  useEffect(() => {
    const cap = capture.current
    cap.onEnded = (src) => setError(`The ${src === 'system' ? 'system audio' : 'microphone'} stream ended unexpectedly. Check permissions.`)
    return () => {
      if (cap.running) {
        void cap.stop()
        void invoke('audio:stopSession')
      }
    }
  }, [])

  useEffect(() => {
    if (!running) return
    const id = setInterval(async () => {
      const lv = { ...capture.current.levels }
      setLevels(lv)
      setStats(await invoke('audio:getStats'))
      const now = Date.now()
      const next: Record<AudioSource, number> = { system: 0, mic: 0 }
      for (const src of ['system', 'mic'] as const) {
        const l = lv[src]
        if (l && l.peak > SILENCE) {
          silentSince.current[src] = null
          setHeard((h) => (h[src] ? h : { ...h, [src]: true }))
        } else if (l) silentSince.current[src] ??= now
        const since = silentSince.current[src]
        next[src] = since ? (now - since) / 1000 : 0
      }
      setSilentFor(next)
    }, 150)
    return () => clearInterval(id)
  }, [running])

  async function start(settings: Settings, only?: AudioSource[]) {
    setError(null)
    setHeard({ system: false, mic: false })
    const wantSystem = (!only || only.includes('system')) && (settings['audio.systemSource'] === 'native' || !!settings['audio.systemDeviceId'])
    const wantMic = (!only || only.includes('mic')) && settings['audio.micEnabled']
    const sources: AudioSource[] = [...(wantSystem ? ['system' as const] : []), ...(wantMic ? ['mic' as const] : [])]
    if (sources.length === 0) {
      setError('No audio source is enabled.')
      return
    }
    try {
      await invoke('audio:startSession', { sources })
      await capture.current.start({
        system: !wantSystem ? null : settings['audio.systemSource'] === 'native' ? { mode: 'native' } : { mode: 'device', deviceId: settings['audio.systemDeviceId']! },
        mic: wantMic ? { deviceId: settings['audio.micDeviceId'] } : null
      })
      silentSince.current = { system: null, mic: null }
      setRunning(true)
      onDevicesChanged?.()
    } catch (e) {
      await capture.current.stop()
      await invoke('audio:stopSession').catch(() => {})
      setError(errorMessage(e))
    }
  }

  async function stop() {
    await capture.current.stop()
    setStats(await invoke('audio:stopSession'))
    setLevels({ system: null, mic: null })
    setRunning(false)
  }

  return { running, levels, stats, error, heard, silentFor, start, stop }
}
