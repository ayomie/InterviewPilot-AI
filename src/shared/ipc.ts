/**
 * Single source of truth for every IPC channel between renderer and main.
 * Main validates every payload against these schemas; the preload only forwards.
 * Keep this file free of Electron/DOM imports so it can be unit-tested in Node.
 */
import { z } from 'zod'
import { DOC_KINDS, JobProfileInput, KB_KINDS, KbItemInput, PROFILES } from './kb'
import type { JobMatch, JobProfile, KbDocument, KbItem, RetrievedEvidence } from './kb'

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
  /** Reasoning effort for the higher-capability model. Lower is faster during live interviews. */
  'ai.deepEffort': z.enum(['low', 'medium', 'high']),
  /** Target answer length multiplier: short / standard / long. */
  'ai.length': z.enum(['short', 'standard', 'long']),
  'ai.activeProfile': z.enum(['technology', 'healthcare', 'leadership', 'general']),
  /** 0 = keep forever. */
  'privacy.retentionDays': z.number().int().min(0).max(3650),
  'onboarding.completed': z.boolean(),
  'kb.seeded': z.boolean(),
  'profile.name': z.string().max(120),
  /** Use Claude (instead of the offline parser) to extract CV details. */
  'ai.cvExtraction': z.boolean(),
  /** Live Interview viewing mode. */
  'ui.viewMode': z.enum(['standard', 'transparent', 'compact']),
  /** Whole-window opacity in Transparent and Compact Focus modes (BrowserWindow.setOpacity). */
  'ui.windowOpacity': z.number().min(0.4).max(1),
  /** Background opacity of panels in Transparent and Compact Focus modes. */
  'ui.panelOpacity': z.number().min(0.2).max(1),
  /** Background opacity of the coaching panel, independent of other panels. */
  'ui.coachOpacity': z.number().min(0.2).max(1),
  'ui.alwaysOnTop': z.boolean(),
  'ui.compactOnTop': z.boolean(),
  'ui.sidebarCollapsed': z.boolean(),
  'ui.audioCollapsed': z.boolean(),
  'ui.transcriptCollapsed': z.boolean(),
  /** Coaching panel position and size as fractions of the page; null = default. */
  'ui.coachRect': z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.05).max(1), h: z.number().min(0.05).max(1) }).nullable(),
  /** Same, for the coaching panel in Mock Interview. */
  'ui.mockCoachRect': z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0.05).max(1), h: z.number().min(0.05).max(1) }).nullable(),
  'ui.coachFont': z.number().int().min(12).max(28),
  'ui.compactFont': z.number().int().min(12).max(28),
  /** Ask for short bullet-point answers during live and mock sessions. */
  'ui.coachBullets': z.boolean(),
  'ui.compactBounds': z.object({ x: z.number().int(), y: z.number().int(), w: z.number().int().min(200), h: z.number().int().min(200) }).nullable()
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
  'ai.deepEffort': 'low',
  'ai.length': 'standard',
  'ai.activeProfile': 'technology',
  'privacy.retentionDays': 0,
  'onboarding.completed': false,
  'kb.seeded': false,
  'profile.name': '',
  'ai.cvExtraction': false,
  'ui.viewMode': 'standard',
  'ui.windowOpacity': 1,
  'ui.panelOpacity': 0.75,
  'ui.coachOpacity': 0.85,
  'ui.alwaysOnTop': false,
  'ui.compactOnTop': true,
  'ui.sidebarCollapsed': false,
  'ui.audioCollapsed': false,
  'ui.transcriptCollapsed': false,
  'ui.coachRect': null,
  'ui.mockCoachRect': null,
  'ui.coachFont': 16,
  'ui.compactFont': 16,
  'ui.coachBullets': false,
  'ui.compactBounds': null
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
  /* ---- knowledge base ---- */
  'kb:listItems': {
    input: z.object({
      kinds: z.array(z.enum(KB_KINDS)).max(20).optional(),
      status: z.enum(['pending', 'verified', 'rejected']).optional(),
      search: z.string().max(200).optional(),
      profile: z.enum(PROFILES).optional()
    }),
    output: null as unknown as KbItem[]
  },
  'kb:saveItem': {
    input: z.object({ id: z.number().int().positive().nullable(), data: KbItemInput, verify: z.boolean().default(false) }),
    output: null as unknown as KbItem
  },
  'kb:setStatus': {
    input: z.object({ id: z.number().int().positive(), status: z.enum(['pending', 'verified', 'rejected']) }),
    output: null as unknown as KbItem
  },
  'kb:deleteItem': { input: z.object({ id: z.number().int().positive() }), output: null as unknown as void },
  'kb:counts': {
    input: z.undefined(),
    output: null as unknown as { pending: number; verified: number; rejected: number; byKind: Record<string, number> }
  },
  'kb:importDocument': {
    input: z.object({ kind: z.enum(DOC_KINDS), useAi: z.boolean() }),
    output: null as unknown as { cancelled: true } | { document: KbDocument; proposed: number; method: 'ai' | 'heuristic' | 'none'; warning?: string }
  },
  'kb:listDocuments': { input: z.undefined(), output: null as unknown as KbDocument[] },
  'kb:documentText': { input: z.object({ id: z.number().int().positive() }), output: null as unknown as string },
  'kb:deleteDocument': {
    input: z.object({ id: z.number().int().positive(), alsoPendingItems: z.boolean() }),
    output: null as unknown as void
  },
  'kb:setPrimaryDocument': { input: z.object({ id: z.number().int().positive() }), output: null as unknown as void },
  'kb:previewRetrieval': {
    input: z.object({ question: z.string().min(2).max(2000) }),
    output: null as unknown as RetrievedEvidence[]
  },
  'kb:importBytes': {
    input: z.object({
      fileName: z.string().min(1).max(255),
      bytes: z.instanceof(Uint8Array).refine((b) => b.byteLength > 0 && b.byteLength <= 15 * 1024 * 1024, 'File must be under 15 MB'),
      kind: z.enum(DOC_KINDS),
      useAi: z.boolean()
    }),
    output: null as unknown as { document: KbDocument; proposed: number; method: 'ai' | 'heuristic' | 'none'; warning?: string }
  },
  'jobs:researchEmployer': {
    input: z.object({ company: z.string().trim().min(1).max(300), title: z.string().max(300), sector: z.string().max(40) }),
    output: null as unknown as { text: string; sources: string[] }
  },
  'jobs:match': { input: z.object({ id: z.number().int().positive() }), output: null as unknown as JobMatch },
  'jobs:list': { input: z.undefined(), output: null as unknown as JobProfile[] },
  'jobs:save': {
    input: z.object({ id: z.number().int().positive().nullable(), data: JobProfileInput }),
    output: null as unknown as JobProfile
  },
  'jobs:setActive': { input: z.object({ id: z.number().int().positive().nullable() }), output: null as unknown as void },
  'jobs:delete': { input: z.object({ id: z.number().int().positive() }), output: null as unknown as void },
  'jobs:readDocument': {
    input: z.undefined(),
    output: null as unknown as { cancelled: true } | { fileName: string; text: string }
  },
  /* ---- AI ---- */
  'ai:validateKey': { input: z.undefined(), output: null as unknown as { ok: true } | { ok: false; reason: string } },
  'ai:ask': {
    input: z.object({
      question: z.string().trim().min(2).max(4000),
      mode: AnswerModeSchema.optional(),
      category: z.enum(['behavioural', 'technical', 'motivational', 'situational', 'experience', 'closing', 'general']).optional(),
      isFollowUp: z.boolean().default(false),
      segmentId: z.number().int().positive().nullable().default(null)
    }),
    output: null as unknown as { answerId: string | null }
  },
  'ai:cancel': { input: z.object({ answerId: z.string().uuid() }), output: null as unknown as void },
  'ai:mockQuestions': {
    input: z.object({ count: z.number().int().min(1).max(20), focus: z.string().max(200).default('') }),
    output: null as unknown as { question: string; category: string }[]
  },
  'ai:evaluate': { input: z.object({ sessionId: z.number().int().positive() }), output: null as unknown as unknown },
  /* ---- history & data ---- */
  'history:list': { input: z.undefined(), output: null as unknown as Record<string, unknown>[] },
  'history:get': {
    input: z.object({ id: z.number().int().positive() }),
    output: null as unknown as {
      session: Record<string, unknown>
      segments: Record<string, unknown>[]
      answers: Record<string, unknown>[]
      latency: { transcriptionMs: number | null; firstTokenMs: number | null; totalMs: number | null; n: number }
    }
  },
  'history:export': { input: z.object({ id: z.number().int().positive() }), output: null as unknown as { cancelled: true } | { savedTo: string } },
  'interview:setSpeaker': {
    input: z.object({ segmentId: z.number().int().positive(), speaker: z.enum(['interviewer', 'me']) }),
    output: null as unknown as void
  },
  'interview:addPrompt': {
    input: z.object({ text: z.string().trim().min(2).max(2000), index: z.number().int().min(0).max(100) }),
    output: null as unknown as { segmentId: number }
  },
  /** Windows: the frameless Focus window's own minimise and close buttons. */
  'window:focusControl': { input: z.object({ action: z.enum(['minimize', 'close']) }), output: null as unknown as void },
  'window:setAlwaysOnTop': { input: z.object({ on: z.boolean() }), output: null as unknown as void },
  'history:delete': { input: z.object({ id: z.number().int().positive() }), output: null as unknown as void },
  'data:export': { input: z.undefined(), output: null as unknown as { cancelled: true } | { savedTo: string } },
  'data:deleteAll': {
    input: z.object({ confirm: z.literal('DELETE'), scope: z.enum(['history', 'knowledge', 'everything']) }),
    output: null as unknown as void
  },
  'stats:dashboard': {
    input: z.undefined(),
    output: null as unknown as {
      sessions: number
      liveSessions: number
      mockSessions: number
      questionsDetected: number
      answersGenerated: number
      kb: { pending: number; verified: number; rejected: number; byKind: Record<string, number> }
      latency: { transcriptionMs: number | null; firstTokenMs: number | null; totalMs: number | null; n: number }
      recent: Record<string, unknown>[]
      activeJob: JobProfile | null
      keys: { deepgram: boolean; anthropic: boolean }
      dbSizeBytes: number
      documents: number
    }
  },
  'window:compact': { input: z.object({ open: z.boolean() }), output: null as unknown as void },
  /** Reset layout preferences (panel position, size, collapsed panels, fonts, opacity). */
  'ui:resetLayout': { input: z.undefined(), output: null as unknown as Settings },
  'audio:recordDiagnostic': {
    input: z.object({ seconds: z.number().int().min(1).max(15) }),
    output: null as unknown as { savedTo: string[] } | { cancelled: true }
  }
} as const

export type InvokeChannel = keyof typeof InvokeChannels
/** Parsed payload as handlers in main receive it (defaults applied). */
export type InvokeInput<C extends InvokeChannel> = z.output<(typeof InvokeChannels)[C]['input']>
/** Payload as callers send it (fields with defaults are optional). */
export type InvokeArgs<C extends InvokeChannel> = z.input<(typeof InvokeChannels)[C]['input']>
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
