import { describe, expect, it } from 'vitest'
import { bytesToInt16, downmix, encodeWav, floatToInt16, int16Levels, Resampler } from '@shared/audio'

describe('floatToInt16', () => {
  it('maps full scale and clamps', () => {
    expect(Array.from(floatToInt16(Float32Array.from([0, 1, -1, 2, -2, 0.5])))).toEqual([0, 32767, -32768, 32767, -32768, 16384])
  })
})

describe('downmix', () => {
  it('averages channels', () => {
    expect(Array.from(downmix([Float32Array.from([1, 0]), Float32Array.from([0, 1])]))).toEqual([0.5, 0.5])
  })
  it('handles empty input', () => expect(downmix([]).length).toBe(0))
})

describe('int16Levels', () => {
  it('silence is zero', () => expect(int16Levels(new Int16Array(160))).toEqual({ rms: 0, peak: 0 }))
  it('full-scale square wave has rms ~1', () => {
    const pcm = Int16Array.from({ length: 160 }, (_, i) => (i % 2 ? 32767 : -32768))
    const { rms, peak } = int16Levels(pcm)
    expect(rms).toBeGreaterThan(0.99)
    expect(peak).toBe(1)
  })
})

describe('bytesToInt16', () => {
  it('reads little-endian samples, including from unaligned offsets', () => {
    const raw = new Uint8Array([0, 0x34, 0x12, 0xff, 0xff])
    expect(Array.from(bytesToInt16(raw.subarray(1)))).toEqual([0x1234, -1])
  })
})

describe('Resampler', () => {
  it('passes through equal rates', () => {
    const r = new Resampler(16000, 16000)
    const x = Float32Array.from([1, 2, 3])
    expect(r.process(x)).toBe(x)
  })
  it('48k -> 16k produces one third of the samples across chunk boundaries', () => {
    const r = new Resampler(48000, 16000)
    let total = 0
    for (let i = 0; i < 10; i++) total += r.process(new Float32Array(4800).fill(0.5)).length
    expect(total).toBe(16000)
  })
  it('44.1k -> 16k keeps duration within one sample and preserves DC level', () => {
    const r = new Resampler(44100, 16000)
    const out: number[] = []
    for (let i = 0; i < 10; i++) out.push(...r.process(new Float32Array(4410).fill(0.25)))
    expect(Math.abs(out.length - 16000)).toBeLessThanOrEqual(1)
    expect(out.every((v) => Math.abs(v - 0.25) < 1e-6)).toBe(true)
  })
  it('attenuates a tone above the new Nyquist', () => {
    const r = new Resampler(48000, 16000)
    const tone = Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * 16000 * i) / 48000))
    const out = r.process(tone)
    const rms = Math.sqrt(out.reduce((a, v) => a + v * v, 0) / out.length)
    expect(rms).toBeLessThan(0.05)
  })
})

describe('encodeWav', () => {
  it('writes a valid PCM header', () => {
    const wav = encodeWav(Int16Array.from([1, -1, 2]), 16000)
    const v = new DataView(wav.buffer)
    const s = (o: number, n: number) => String.fromCharCode(...wav.subarray(o, o + n))
    expect(s(0, 4)).toBe('RIFF')
    expect(s(8, 4)).toBe('WAVE')
    expect(v.getUint16(20, true)).toBe(1)
    expect(v.getUint16(22, true)).toBe(1)
    expect(v.getUint32(24, true)).toBe(16000)
    expect(v.getUint32(40, true)).toBe(6)
    expect(wav.byteLength).toBe(50)
    expect(v.getInt16(46, true)).toBe(-1)
  })
})
