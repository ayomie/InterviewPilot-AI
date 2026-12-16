import type { AudioFrame, InvokeChannel, InvokeInput, InvokeOutput } from '@shared/ipc'
import type { AppEvent } from '@shared/events'

interface Bridge {
  invoke(channel: string, payload?: unknown): Promise<unknown>
  send(channel: string, payload: unknown): void
  onEvent(listener: (event: unknown) => void): () => void
}

declare global {
  interface Window {
    api: Bridge
  }
}

type Args<C extends InvokeChannel> = InvokeInput<C> extends undefined ? [] : [InvokeInput<C>]

export function invoke<C extends InvokeChannel>(channel: C, ...args: Args<C>): Promise<InvokeOutput<C>> {
  return window.api.invoke(channel, args[0]) as Promise<InvokeOutput<C>>
}

export function sendAudioFrame(frame: AudioFrame): void {
  window.api.send('audio:frame', frame)
}

/** Strip Electron's "Error invoking remote method 'x': Error:" prefix. */
export function errorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function onAppEvent(listener: (event: AppEvent) => void): () => void {
  return window.api.onEvent((e) => listener(e as AppEvent))
}
