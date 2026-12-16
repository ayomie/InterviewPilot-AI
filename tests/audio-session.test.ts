import { describe, expect, it } from 'vitest'
import { AudioSession, type AudioSink } from '../src/main/audio/session'

const frame = (source: 'system' | 'mic', samples: number, value = 1000) => ({
  source,
  seq: 0,
  pcm: new Uint8Array(Int16Array.from({ length: samples }, () => value).buffer)
})

describe('AudioSession', () => {
  it('ignores frames without a session or for disabled sources', () => {
    const s = new AudioSession()
    expect(s.ingest(frame('mic', 1600))).toBe(false)
    s.start(['system'])
    expect(s.ingest(frame('mic', 1600))).toBe(false)
    expect(s.ingest(frame('system', 1600))).toBe(true)
  })

  it('tracks stats per source and forwards to sinks', () => {
    const got: string[] = []
    const sink: AudioSink = { onFrame: (src, pcm) => got.push(`${src}:${pcm.length}`), onStart: () => got.push('start'), onStop: () => got.push('stop') }
    const s = new AudioSession()
    s.addSink(sink)
    s.start(['system', 'mic'])
    s.ingest(frame('system', 1600))
    s.ingest(frame('system', 1600))
    s.ingest(frame('mic', 1600, 0))
    const st = s.getStats()
    expect(st.active).toBe(true)
    expect(st.sources.system.frames).toBe(2)
    expect(st.sources.system.seconds).toBeCloseTo(0.2)
    expect(st.sources.system.rms).toBeCloseTo(1000 / 32768, 4)
    expect(st.sources.mic.rms).toBe(0)
    s.stop()
    expect(got).toEqual(['start', 'system:1600', 'system:1600', 'mic:1600', 'stop'])
    expect(s.getStats().active).toBe(false)
  })

  it('diagnostic recording buffers only for the requested duration', async () => {
    let t = 0
    const s = new AudioSession(() => t)
    s.start(['system', 'mic'])
    const p = s.recordDiagnostic(1)
    s.ingest(frame('system', 1600))
    t = 500
    s.ingest(frame('mic', 800))
    t = 1000
    s.ingest(frame('system', 1600)) // crosses the deadline: included, then finished
    s.ingest(frame('system', 1600)) // after: not buffered
    const clips = await p
    expect(clips.system.length).toBe(3200)
    expect(clips.mic.length).toBe(800)
    expect(s.getStats().diagnostic.recording).toBe(false)
  })

  it('diagnostic requires an active session', async () => {
    await expect(new AudioSession().recordDiagnostic(1)).rejects.toThrow(/Start audio/)
  })
})
