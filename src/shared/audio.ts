/** Pure audio helpers shared by renderer, main and tests. No DOM or Node APIs. */

/** 16 kHz mono Int16 PCM is the wire format for all captured audio. */
export const PCM_SAMPLE_RATE = 16000

/** Convert float samples in [-1, 1] to little-endian Int16 PCM. Values are clamped. */
export function floatToInt16(input: Float32Array): Int16Array<ArrayBuffer> {
  const out = new Int16Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i] ?? 0))
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
  }
  return out
}

/** Average all channels into one mono channel. */
export function downmix(channels: Float32Array[]): Float32Array {
  const first = channels[0]
  if (!first) return new Float32Array(0)
  if (channels.length === 1) return first
  const out = new Float32Array(first.length)
  for (const ch of channels) for (let i = 0; i < out.length; i++) out[i]! += (ch[i] ?? 0) / channels.length
  return out
}

/** RMS and peak of Int16 PCM, normalised to 0..1. */
export function int16Levels(pcm: Int16Array): { rms: number; peak: number } {
  if (pcm.length === 0) return { rms: 0, peak: 0 }
  let sum = 0
  let peak = 0
  for (let i = 0; i < pcm.length; i++) {
    const v = (pcm[i] ?? 0) / 0x8000
    sum += v * v
    const a = Math.abs(v)
    if (a > peak) peak = a
  }
  return { rms: Math.sqrt(sum / pcm.length), peak }
}

/** View raw little-endian bytes as Int16 samples (copies if unaligned). */
export function bytesToInt16(bytes: Uint8Array): Int16Array {
  if (bytes.byteOffset % 2 === 0) return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1)
  return new Int16Array(bytes.slice().buffer)
}

/**
 * Streaming box-filter resampler (averages input over each output period).
 * Adequate anti-aliasing for speech when downsampling 44.1/48 kHz to 16 kHz.
 * Used only if the AudioContext could not run at 16 kHz natively.
 */
export class Resampler {
  private readonly ratio: number
  private pos = 0 // fractional read position into the pending input
  private pending: Float32Array = new Float32Array(0)

  constructor(
    readonly inRate: number,
    readonly outRate: number
  ) {
    if (inRate <= 0 || outRate <= 0) throw new Error('sample rates must be positive')
    this.ratio = inRate / outRate
  }

  process(input: Float32Array): Float32Array {
    if (this.inRate === this.outRate) return input
    const buf = new Float32Array(this.pending.length + input.length)
    buf.set(this.pending)
    buf.set(input, this.pending.length)
    const out: number[] = []
    while (this.pos + this.ratio <= buf.length) {
      const start = this.pos
      const end = this.pos + this.ratio
      let acc = 0
      let weight = 0
      for (let i = Math.floor(start); i < Math.ceil(end); i++) {
        const w = Math.min(i + 1, end) - Math.max(i, start)
        acc += (buf[i] ?? 0) * w
        weight += w
      }
      out.push(weight > 0 ? acc / weight : 0)
      this.pos = end
    }
    const consumed = Math.floor(this.pos)
    this.pending = buf.slice(consumed)
    this.pos -= consumed
    return Float32Array.from(out)
  }
}

/** Build a mono 16-bit PCM WAV file. */
export function encodeWav(pcm: Int16Array, sampleRate: number): Uint8Array {
  const dataBytes = pcm.length * 2
  const buf = new ArrayBuffer(44 + dataBytes)
  const v = new DataView(buf)
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i))
  }
  str(0, 'RIFF')
  v.setUint32(4, 36 + dataBytes, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true) // PCM chunk size
  v.setUint16(20, 1, true) // format = PCM
  v.setUint16(22, 1, true) // mono
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 2, true) // byte rate
  v.setUint16(32, 2, true) // block align
  v.setUint16(34, 16, true) // bits per sample
  str(36, 'data')
  v.setUint32(40, dataBytes, true)
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i] ?? 0, true)
  return new Uint8Array(buf)
}
