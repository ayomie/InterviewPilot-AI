/**
 * Single source of truth for every IPC channel between renderer and main.
 * Main validates every payload against these schemas; the preload only forwards.
 * Keep this file free of Electron/DOM imports so it can be unit-tested in Node.
 */
import { z } from 'zod'

export const SecretProvider = z.enum(['deepgram', 'anthropic'])
export type SecretProvider = z.infer<typeof SecretProvider>

export const AudioSource = z.enum(['system', 'mic'])
export type AudioSource = z.infer<typeof AudioSource>

import { PCM_SAMPLE_RATE } from './audio'
export { PCM_SAMPLE_RATE }
/** Upper bound for one frame: 1 s of 16 kHz Int16 audio. Real frames are ~100 ms. */
export const MAX_FRAME_BYTES = PCM_SAMPLE_RATE * 2

export const AnswerModeSchema = z.enum(['talking_points', 'concise', 'detailed', 'star', 'technical', 'scenario'])

export const SettingsSchema = z.object({
  'audio.systemSource': z.enum(['native', 'device']),
  'audio.systemDeviceId': z.string().max(512).nullable(),
  'audio.micEnabled': z.boolean(),
  'audio.micDeviceId': z.string().max(512).nullable(),
  'transcription.model': z.enum(['flux-general-en', 'nova-3']),
  /** Flux end-of-turn confidence, 0.5..1. Higher waits longer before ending a turn. */
  'transcription.eotThreshold': z.number().min(0.5).max(1),
  'ai.fastModel': z.string().min(3).max(64),
  'ai.deepModel': z.string().min(3).max(64),
  'ai.defaultMode': AnswerModeSchema,
  'ai.autoAnswer': z.boolean(),
  /** Target answer length multiplier: short / standard / long. */
  'ai.length': z.enum(['short', 'standard', 'long']),
  'ai.activeProfile': z.enum(['technology', 'healthcare', 'leadership', 'general']),
  /** 0 = keep forever. */
  'privacy.retentionDays': z.number().int().min(0).max(3650),
  'onboarding.completed': z.boolean()
})
export type Settings = z.infer<typeof SettingsSchema>
export type SettingKey = keyof Settings
export const SettingKeySchema = z.enum(
  Object.keys(SettingsSchema.shape) as [SettingKey, ...SettingKey[]]
)

export const DEFAULT_SETTINGS: Settings = {
  'audio.systemSource': 'native',
  'audio.systemDeviceId': null,
  'audio.micEnabled': true,
  'audio.micDeviceId': null,
  'transcription.model': 'flux-general-en',
  'transcription.eotThreshold': 0.7,
  'ai.fastModel': 'claude-haiku-5-5',
  'ai.deepModel': 'claude-opus-5-5',
  'ai.defaultMode': 'concise',
  'ai.autoAnswer': true,
  'ai.length': 'standard',
  'ai.activeProfile': 'technology',
  'privacy.retentionDays': 0,
  'onboarding.completed': false
}

export const MediaAccessStatus = z.enum([
  'not-determined',
  'granted',
  'denied',
  'restricted',
  'unknown'
])
export type MediaAccessStatus = z.infer<typeof MediaAccessStatus>

export interface AppInfo {
  appVersion: string
  electron: string
  chrome: string
  node: string
  platform: string
  arch: string
  osVersion: string
  userDataPath: string
  dbPath: string
}

export interface SecretsStatus {
  encryptionAvailable: boolean
  configured: Record<SecretProvider, boolean>
}

export interface SourceStats {
  frames: number
  bytes: number
  /** Seconds of audio received (bytes / 2 / 16000). */
  seconds: number
  /** Level of the most recent frame, 0..1. */
  rms: number
  peak: number
  lastFrameAt: number | null
  droppedInvalid: number
}

export interface AudioSessionStats {
  active: boolean
  sessionId: string | null
  startedAt: number | null
  sources: Record<AudioSource, SourceStats>
  diagnostic: { recording: boolean; secondsLeft: number }
}

/* ---------- request/response channels (ipcRenderer.invoke) ---------- */

export const InvokeChannels = {
  'app:getInfo': { input: z.undefined(), output: null as unknown as AppInfo },
  'secrets:status': { input: z.undefined(), output: null as unknown as SecretsStatus },
  'secrets:set': {
    input: z.object({ provider: SecretProvider, value: z.string().trim().min(8).max(512) }),
    output: null as unknown as SecretsStatus
  },
  'secrets:clear': {
    input: z.object({ provider: SecretProvider }),
    output: null as unknown as SecretsStatus
  },
  'settings:getAll': { input: z.undefined(), output: null as unknown as Settings },
  'settings:set': {
    input: z
      .object({ key: SettingKeySchema, value: z.unknown() })
      .superRefine((v, ctx) => {
        const r = SettingsSchema.shape[v.key].safeParse(v.value)
        if (!r.success) ctx.addIssue({ code: 'custom', message: `Invalid value for ${v.key}` })
      }),
    output: null as unknown as Settings
  },
  'audio:getPermissions': {
    input: z.undefined(),
    output: null as unknown as { microphone: MediaAccessStatus; screen: MediaAccessStatus }
  },
  'audio:requestMicAccess': { input: z.undefined(), output: null as unknown as boolean },
  'audio:openPrivacySettings': {
    input: z.object({ pane: z.enum(['microphone', 'screen']) }),
    output: null as unknown as void
  },
  'audio:startSession': {
    input: z.object({ sources: z.array(AudioSource).min(1).max(2) }),
    output: null as unknown as AudioSessionStats
  },
  'audio:stopSession': { input: z.undefined(), output: null as unknown as AudioSessionStats },
  'audio:getStats': { input: z.undefined(), output: null as unknown as AudioSessionStats },
  'interview:start': {
    input: z.object({
      kind: z.enum(['live', 'mock']),
      jobProfileId: z.number().int().positive().nullable(),
      title: z.string().max(200).nullable(),
      sources: z.array(AudioSource).min(1).max(2),
      consent: z.object({ participants: z.boolean(), employer: z.boolean() })
    }),
    output: null as unknown as import('./events').InterviewState
  },
  'interview:pause': { input: z.undefined(), output: null as unknown as import('./events').InterviewState },
  'interview:resume': { input: z.undefined(), output: null as unknown as import('./events').InterviewState },
  'interview:stop': {
    input: z.undefined(),
    output: null as unknown as import('./events').InterviewState & { endedSessionId: number | null }
  },
  'interview:state': { input: z.undefined(), output: null as unknown as import('./events').InterviewState },
  'transcription:validateKey': {
    input: z.undefined(),
    output: null as unknown as { ok: true } | { ok: false; reason: string }
  },
  'usage:totals': {
    input: z.object({ days: z.number().int().min(1).max(3650) }),
    output: null as unknown as { provider: string; model: string; unit: string; quantity: number }[]
  },
  'audio:recordDiagnostic': {
    input: z.object({ seconds: z.number().int().min(1).max(15) }),
    output: null as unknown as { savedTo: string[] } | { cancelled: true }
  }
} as const

export type InvokeChannel = keyof typeof InvokeChannels
export type InvokeInput<C extends InvokeChannel> = z.infer<(typeof InvokeChannels)[C]['input']>
export type InvokeOutput<C extends InvokeChannel> = (typeof InvokeChannels)[C]['output']

/* ---------- fire-and-forget channels (ipcRenderer.send) ---------- */

export const AudioFrameSchema = z.object({
  source: AudioSource,
  seq: z.number().int().nonnegative(),
  pcm: z
    .instanceof(Uint8Array)
    .refine((b) => b.byteLength > 0 && b.byteLength <= MAX_FRAME_BYTES, 'frame size out of range')
    .refine((b) => b.byteLength % 2 === 0, 'Int16 PCM must have an even byte length')
})
export type AudioFrame = z.infer<typeof AudioFrameSchema>

export const SendChannels = {
  'audio:frame': AudioFrameSchema
} as const
export type SendChannel = keyof typeof SendChannels

export const ALL_INVOKE_CHANNELS = Object.keys(InvokeChannels) as InvokeChannel[]
export const ALL_SEND_CHANNELS = Object.keys(SendChannels) as SendChannel[]
