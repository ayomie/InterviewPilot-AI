import { describe, expect, it } from 'vitest'
import { ALL_INVOKE_CHANNELS, ALL_SEND_CHANNELS, MAX_FRAME_BYTES } from '@shared/ipc'
import { INVOKE_CHANNEL_NAMES, SEND_CHANNEL_NAMES } from '@shared/channels'
import { IpcValidationError, isTrustedSenderUrl, parseInvoke, parseSend } from '../src/main/ipc-validation'

describe('channel lists', () => {
  it('preload allow-list matches the schema definitions exactly', () => {
    expect([...INVOKE_CHANNEL_NAMES].sort()).toEqual([...ALL_INVOKE_CHANNELS].sort())
    expect([...SEND_CHANNEL_NAMES].sort()).toEqual([...ALL_SEND_CHANNELS].sort())
  })
  it('no channel can read back a secret', () => {
    expect(ALL_INVOKE_CHANNELS.filter((c) => /secret/.test(c))).toEqual(['secrets:status', 'secrets:set', 'secrets:clear'])
  })
})

describe('parseInvoke', () => {
  it('accepts valid payloads', () => {
    expect(parseInvoke('secrets:set', { provider: 'deepgram', value: ' abcdefgh12 ' })).toEqual({ provider: 'deepgram', value: 'abcdefgh12' })
    expect(parseInvoke('audio:startSession', { sources: ['system', 'mic'] })).toEqual({ sources: ['system', 'mic'] })
    expect(parseInvoke('settings:set', { key: 'audio.micEnabled', value: false })).toEqual({ key: 'audio.micEnabled', value: false })
  })
  it.each([
    ['secrets:set', { provider: 'openai', value: 'abcdefgh12' }],
    ['secrets:set', { provider: 'deepgram', value: 'short' }],
    ['secrets:set', 'raw string'],
    ['audio:startSession', { sources: [] }],
    ['audio:startSession', { sources: ['speaker'] }],
    ['settings:set', { key: 'audio.micEnabled', value: 'yes' }],
    ['settings:set', { key: 'not.a.setting', value: 1 }],
    ['audio:recordDiagnostic', { seconds: 600 }],
    ['app:getInfo', { unexpected: true }]
  ] as const)('rejects %s %j', (channel, payload) => {
    expect(() => parseInvoke(channel, payload)).toThrow(IpcValidationError)
  })
})

describe('parseSend audio:frame', () => {
  it('accepts an even-length Int16 frame', () => {
    expect(parseSend('audio:frame', { source: 'mic', seq: 0, pcm: new Uint8Array(3200) }).ok).toBe(true)
  })
  it.each([
    { source: 'mic', seq: 0, pcm: new Uint8Array(3) },
    { source: 'mic', seq: 0, pcm: new Uint8Array(0) },
    { source: 'mic', seq: 0, pcm: new Uint8Array(MAX_FRAME_BYTES + 2) },
    { source: 'mic', seq: -1, pcm: new Uint8Array(2) },
    { source: 'other', seq: 0, pcm: new Uint8Array(2) },
    { source: 'mic', seq: 0, pcm: [1, 2] }
  ])('rejects invalid frame %#', (payload) => {
    expect(parseSend('audio:frame', payload).ok).toBe(false)
  })
})

describe('isTrustedSenderUrl', () => {
  const index = 'file:///Applications/InterviewPilot%20AI.app/Contents/Resources/app.asar/out/renderer/index.html'
  it('dev: same origin only', () => {
    expect(isTrustedSenderUrl('http://localhost:5173/#/x', 'http://localhost:5173', index)).toBe(true)
    expect(isTrustedSenderUrl('http://localhost:5174/', 'http://localhost:5173', index)).toBe(false)
    expect(isTrustedSenderUrl('https://evil.example', 'http://localhost:5173', index)).toBe(false)
  })
  it('prod: exact index file only', () => {
    expect(isTrustedSenderUrl(index + '#settings', undefined, index)).toBe(true)
    expect(isTrustedSenderUrl('file:///tmp/evil.html', undefined, index)).toBe(false)
    expect(isTrustedSenderUrl(undefined, undefined, index)).toBe(false)
  })
})
