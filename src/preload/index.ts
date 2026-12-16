/**
 * Sandboxed preload. Exposes a minimal, allow-listed API; never the raw ipcRenderer.
 * All payload validation happens in main.
 */
import { contextBridge, ipcRenderer } from 'electron'
import { EVENT_CHANNEL, INVOKE_CHANNEL_NAMES, SEND_CHANNEL_NAMES } from '../shared/channels'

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
  },
  /** Subscribe to main-process events. Returns an unsubscribe function. */
  onEvent(listener: (event: unknown) => void): () => void {
    const wrapped = (_e: Electron.IpcRendererEvent, payload: unknown) => listener(payload)
    ipcRenderer.on(EVENT_CHANNEL, wrapped)
    return () => ipcRenderer.removeListener(EVENT_CHANNEL, wrapped)
  }
}

contextBridge.exposeInMainWorld('api', Object.freeze(api))
