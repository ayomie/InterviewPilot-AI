/**
 * Channel names only (no zod), so the sandboxed preload can allow-list them
 * without bundling the validation library. tests/ipc.test.ts keeps these in sync
 * with the schemas in ipc.ts.
 */
export const INVOKE_CHANNEL_NAMES = [
  'app:getInfo',
  'secrets:status',
  'secrets:set',
  'secrets:clear',
  'settings:getAll',
  'settings:set',
  'audio:getPermissions',
  'audio:requestMicAccess',
  'audio:openPrivacySettings',
  'audio:startSession',
  'audio:stopSession',
  'audio:getStats',
  'audio:recordDiagnostic'
] as const

export const SEND_CHANNEL_NAMES = ['audio:frame'] as const
