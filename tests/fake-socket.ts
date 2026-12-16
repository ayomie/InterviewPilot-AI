import { EventEmitter } from 'node:events'
import type { SocketFactory, SocketLike } from '../src/main/transcription/deepgram-stream'

export class FakeSocket extends EventEmitter implements SocketLike {
  readyState = 0
  sent: (string | Buffer)[] = []
  pings = 0
  closedByClient = false
  constructor(
    readonly url: string,
    readonly headers: Record<string, string>
  ) {
    super()
  }
  send(data: string | Buffer) {
    this.sent.push(data)
    if (data === JSON.stringify({ type: 'CloseStream' })) setTimeout(() => this.serverClose(1000), 0)
  }
  ping() {
    this.pings++
  }
  close() {
    this.closedByClient = true
    this.serverClose(1000)
  }
  terminate() {
    this.serverClose(1006)
  }
  // --- test helpers ---
  open() {
    this.readyState = 1
    this.emit('open')
  }
  message(obj: unknown) {
    this.emit('message', Buffer.from(JSON.stringify(obj)), false)
  }
  serverClose(code = 1011) {
    if (this.readyState === 3) return
    this.readyState = 3
    this.emit('close', code, Buffer.from(''))
  }
  reject(status: number) {
    this.emit('unexpected-response', {}, { statusCode: status })
  }
  get audioBytes() {
    return this.sent.filter((d): d is Buffer => Buffer.isBuffer(d)).reduce((n, b) => n + b.byteLength, 0)
  }
}

export function fakeFactory() {
  const sockets: FakeSocket[] = []
  const factory: SocketFactory = (url, headers) => {
    const s = new FakeSocket(url, headers)
    sockets.push(s)
    return s
  }
  return { sockets, factory }
}

export const turnInfo = (event: string, turn: number, transcript: string, start = 0, end = 1) => ({
  type: 'TurnInfo',
  request_id: 'r',
  sequence_id: 1,
  event,
  turn_index: turn,
  audio_window_start: start,
  audio_window_end: end,
  transcript,
  words: transcript ? transcript.split(' ').map((w, i) => ({ word: w, confidence: 0.9, start: start + i * 0.1, end: start + i * 0.1 + 0.1 })) : [],
  end_of_turn_confidence: 0.8
})
