/**
 * Renderer-side audio capture. Produces 16 kHz mono Int16 PCM frames (~100 ms)
 * for each source and streams them to the main process. No audio is stored here.
 */
import { floatToInt16, int16Levels, PCM_SAMPLE_RATE, Resampler } from '@shared/audio'
import { IS_WIN } from '../lib/platform'
import type { AudioSource } from '@shared/ipc'
import { sendAudioFrame } from '../api'

export type SystemCapture = { mode: 'native' } | { mode: 'device'; deviceId: string }

export interface CaptureOptions {
  system: SystemCapture | null
  mic: { deviceId: string | null } | null
}

interface Pipeline {
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  worklet: AudioWorkletNode
  resampler: Resampler
  seq: number
  trackLabel: string
}

export type Levels = Record<AudioSource, { rms: number; peak: number; label: string } | null>

const RAW: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} did not respond within ${ms / 1000} s`)), ms))
  ])
}

export class CaptureError extends Error {
  constructor(
    readonly source: AudioSource,
    message: string
  ) {
    super(message)
  }
}

export class AudioCapture {
  private ctx: AudioContext | null = null
  private sink: GainNode | null = null
  private pipelines = new Map<AudioSource, Pipeline>()
  readonly levels: Levels = { system: null, mic: null }
  onEnded: ((source: AudioSource) => void) | null = null

  get running(): boolean {
    return this.pipelines.size > 0
  }

  async start(opts: CaptureOptions): Promise<AudioSource[]> {
    await this.stop()
    this.ctx = new AudioContext({ sampleRate: PCM_SAMPLE_RATE, latencyHint: 'interactive' })
    console.info('[capture] starting', opts)
    await this.ctx.audioWorklet.addModule('./pcm-capture-worklet.js')
    // Worklet must be pulled by the graph: route into a muted gain on the destination.
    this.sink = this.ctx.createGain()
    this.sink.gain.value = 0
    this.sink.connect(this.ctx.destination)

    const started: AudioSource[] = []
    try {
      if (opts.system) {
        await this.attach('system', await this.openSystem(opts.system))
        started.push('system')
      }
      if (opts.mic) {
        await this.attach('mic', await this.openMic(opts.mic.deviceId))
        started.push('mic')
      }
    } catch (e) {
      await this.stop()
      throw e
    }
    return started
  }

  private async openSystem(sys: SystemCapture): Promise<MediaStream> {
    if (sys.mode === 'device') {
      try {
        return await withTimeout(navigator.mediaDevices.getUserMedia({ audio: { ...RAW, deviceId: { exact: sys.deviceId } } }), 15000, 'Audio device')
      } catch (e) {
        throw new CaptureError('system', `Could not open the selected system audio device: ${(e as Error).message}`)
      }
    }
    let stream: MediaStream
    try {
      // Main answers this with audio: 'loopback' (CoreAudio tap on macOS 14.2+).
      stream = await withTimeout(navigator.mediaDevices.getDisplayMedia({ video: true, audio: RAW }), 15000, 'System audio capture')
    } catch (e) {
      throw new CaptureError(
        'system',
        `Native system audio capture failed (${(e as Error).name}: ${(e as Error).message}). ` +
          (IS_WIN ? 'Check that sound is playing on this PC and try again.' : 'Grant "Screen & System Audio Recording" permission and restart the app, or use BlackHole.')
      )
    }
    for (const t of stream.getVideoTracks()) {
      t.stop()
      stream.removeTrack(t)
    }
    const track = stream.getAudioTracks()[0]
    if (track && track.readyState === 'ended') {
      // macOS hands back an already-ended track when system audio permission is missing.
      throw new CaptureError(
        'system',
        'macOS blocked system audio. Allow it in System Settings > Privacy & Security > Screen & System Audio Recording ' +
          '("System Audio Recording Only"). In development, grant it to the app that launched InterviewPilot ' +
          '(for example Terminal), then restart. Or use BlackHole.'
      )
    }
    if (!track) {
      throw new CaptureError(
        'system',
        IS_WIN ? 'Windows returned no audio track. Check your default output device in Sound settings.' : 'The system returned no audio track. Check "Screen & System Audio Recording" permission, or use BlackHole.'
      )
    }
    return stream
  }

  private async openMic(deviceId: string | null): Promise<MediaStream> {
    try {
      return await withTimeout(
        navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            ...(deviceId ? { deviceId: { exact: deviceId } } : {})
          }
        }),
        15000,
        'Microphone'
      )
    } catch (e) {
      throw new CaptureError('mic', `Microphone capture failed: ${(e as Error).message}`)
    }
  }

  private async attach(src: AudioSource, stream: MediaStream): Promise<void> {
    const ctx = this.ctx!
    const source = ctx.createMediaStreamSource(stream)
    const worklet = new AudioWorkletNode(ctx, 'pcm-capture', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: { batchSeconds: 0.1 }
    })
    const track = stream.getAudioTracks()[0]
    const p: Pipeline = {
      stream,
      source,
      worklet,
      resampler: new Resampler(ctx.sampleRate, PCM_SAMPLE_RATE),
      seq: 0,
      trackLabel: track?.label ?? src
    }
    worklet.port.onmessage = (ev: MessageEvent<Float32Array>) => {
      const mono = p.resampler.process(ev.data)
      if (mono.length === 0) return
      const pcm = floatToInt16(mono)
      const lv = int16Levels(pcm)
      this.levels[src] = { ...lv, label: p.trackLabel }
      sendAudioFrame({ source: src, seq: p.seq++, pcm: new Uint8Array(pcm.buffer) })
    }
    track?.addEventListener('ended', () => this.onEnded?.(src))
    source.connect(worklet)
    worklet.connect(this.sink!)
    this.pipelines.set(src, p)
    console.info(`[capture] ${src} attached: ${p.trackLabel}`)
  }

  async stop(): Promise<void> {
    for (const p of this.pipelines.values()) {
      p.worklet.port.onmessage = null
      p.source.disconnect()
      p.worklet.disconnect()
      for (const t of p.stream.getTracks()) t.stop()
    }
    this.pipelines.clear()
    this.levels.system = null
    this.levels.mic = null
    if (this.ctx) await this.ctx.close().catch(() => {})
    this.ctx = null
    this.sink = null
  }
}

export async function listAudioInputs(): Promise<MediaDeviceInfo[]> {
  const all = await navigator.mediaDevices.enumerateDevices()
  return all.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
}

export const isBlackHole = (d: MediaDeviceInfo) => /blackhole/i.test(d.label)
