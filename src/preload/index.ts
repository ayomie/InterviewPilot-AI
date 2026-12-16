/**
 * Sandboxed preload. Exposes a minimal, allow-listed API; never the raw ipcRenderer.
 * All payload validation happens in main.
 */
import { contextBridge, ipcRenderer } from 'electron'
import { INVOKE_CHANNEL_NAMES, SEND_CHANNEL_NAMES } from '../shared/channels'

type InvokeName = (typeof INVOKE_CHANNEL_NAMES)[number]
type SendName = (typeof SEND_CHANNEL_NAMES)[number]

const invokeAllowed = new Set<string>(INVOKE_CHANNEL_NAMES)
const sendAllowed = new Set<string>(SEND_CHANNEL_NAMES)

const api = {
  invoke(channel: InvokeName, payload?: unknown): Promise<unknown> {
    if (!invokeAllowed.has(channel)) return Promise.reject(new Error(`Blocked channel ${channel}`))
    return ipcRenderer.invoke(channel, payload)
  },
  send(channel: SendName, payload: unknown): void {
    if (!sendAllowed.has(channel)) throw new Error(`Blocked channel ${channel}`)
    ipcRenderer.send(channel, payload)
  }
}

contextBridge.exposeInMainWorld('api', Object.freeze(api))
