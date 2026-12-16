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
  'audio:recordDiagnostic',
  'interview:start',
  'interview:pause',
  'interview:resume',
  'interview:stop',
  'interview:state',
  'transcription:validateKey',
  'usage:totals',
  'kb:listItems',
  'kb:saveItem',
  'kb:setStatus',
  'kb:deleteItem',
  'kb:counts',
  'kb:importDocument',
  'kb:listDocuments',
  'kb:documentText',
  'kb:deleteDocument',
  'kb:setPrimaryDocument',
  'kb:previewRetrieval',
  'jobs:list',
  'jobs:save',
  'jobs:setActive',
  'jobs:delete',
  'jobs:readDocument',
  'ai:validateKey',
  'ai:ask',
  'ai:cancel',
  'ai:mockQuestions',
  'ai:evaluate',
  'history:list',
  'history:get',
  'history:delete',
  'data:export',
  'data:deleteAll',
  'stats:dashboard',
  'window:compact',
  'kb:importBytes',
  'jobs:match',
  'history:export',
  'interview:addPrompt',
  'window:setAlwaysOnTop'
] as const

export const EVENT_CHANNEL = 'app:event'

export const SEND_CHANNEL_NAMES = ['audio:frame'] as const
