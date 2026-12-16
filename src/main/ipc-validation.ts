/** Pure validation helpers for IPC (no Electron import, so they are unit-testable). */
import {
  InvokeChannels,
  SendChannels,
  type InvokeChannel,
  type InvokeInput,
  type SendChannel
} from '@shared/ipc'
import type { z } from 'zod'

export class IpcValidationError extends Error {}

export function parseInvoke<C extends InvokeChannel>(channel: C, payload: unknown): InvokeInput<C> {
  const def = InvokeChannels[channel]
  if (!def) throw new IpcValidationError(`Unknown channel ${String(channel)}`)
  const r = (def.input as z.ZodType).safeParse(payload)
  if (!r.success) throw new IpcValidationError(`Invalid payload for ${channel}: ${r.error.issues[0]?.message ?? 'invalid'}`)
  return r.data as InvokeInput<C>
}

export function parseSend<C extends SendChannel>(
  channel: C,
  payload: unknown
): { ok: true; data: z.infer<(typeof SendChannels)[C]> } | { ok: false; error: string } {
  const r = SendChannels[channel].safeParse(payload)
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues[0]?.message ?? 'invalid' }
}

/**
 * Only accept IPC from our own top-level renderer: the dev server origin in
 * development or the bundled index.html in production.
 */
export function isTrustedSenderUrl(url: string | undefined, devServerUrl: string | undefined, indexFileUrl: string): boolean {
  if (!url) return false
  if (devServerUrl) {
    try {
      return new URL(url).origin === new URL(devServerUrl).origin
    } catch {
      return false
    }
  }
  return url.split('#')[0]!.split('?')[0] === indexFileUrl
}
