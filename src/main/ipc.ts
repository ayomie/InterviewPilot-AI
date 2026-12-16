import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron'
import type { InvokeChannel, InvokeInput, InvokeOutput, SendChannel } from '@shared/ipc'
import { isTrustedSenderUrl, parseInvoke, parseSend } from './ipc-validation'
import type { z } from 'zod'
import type { SendChannels } from '@shared/ipc'

export interface SenderPolicy {
  /** All of our own windows (main and compact). */
  windows: () => WebContents[]
  devServerUrl: string | undefined
  indexFileUrl: string
}

let policy: SenderPolicy | null = null
export function setSenderPolicy(p: SenderPolicy): void {
  policy = p
}

function trusted(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  if (!policy) return false
  if (!policy.windows().includes(e.sender)) return false
  const frame = e.senderFrame
  if (!frame || frame.parent !== null) return false // top-level frame only
  return isTrustedSenderUrl(frame.url, policy.devServerUrl, policy.indexFileUrl)
}

export function handle<C extends InvokeChannel>(
  channel: C,
  fn: (input: InvokeInput<C>) => Promise<InvokeOutput<C>> | InvokeOutput<C>
): void {
  ipcMain.handle(channel, async (e, payload: unknown) => {
    if (!trusted(e)) throw new Error('Untrusted IPC sender')
    return fn(parseInvoke(channel, payload))
  })
}

export function on<C extends SendChannel>(
  channel: C,
  fn: (data: z.infer<(typeof SendChannels)[C]>) => void,
  onInvalid?: (payload: unknown, error: string) => void
): void {
  ipcMain.on(channel, (e, payload: unknown) => {
    if (!trusted(e)) return
    const r = parseSend(channel, payload)
    if (r.ok) fn(r.data)
    else onInvalid?.(payload, r.error)
  })
}
