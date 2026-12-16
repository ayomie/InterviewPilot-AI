/** Small shared stores for the renderer: navigation, settings and toasts. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { Settings } from '@shared/ipc'
import { errorMessage, invoke, onAppEvent } from '../api'

function createStore<T>(initial: T) {
  let value = initial
  const ls = new Set<() => void>()
  return {
    get: () => value,
    set: (v: T) => {
      value = v
      ls.forEach((l) => l())
    },
    use: (): T =>
      useSyncExternalStore(
        (l) => {
          ls.add(l)
          return () => ls.delete(l)
        },
        () => value
      )
  }
}

/* ---------------- navigation ---------------- */

export type PageId =
  | 'dashboard'
  | 'cv'
  | 'experience'
  | 'projects'
  | 'knowledge'
  | 'jobs'
  | 'setup'
  | 'live'
  | 'mock'
  | 'history'
  | 'summary'
  | 'settings'
  | 'audio'

export interface Route {
  page: PageId
  params?: Record<string, string | number | null>
}

const routeStore = createStore<Route>({ page: 'dashboard' })
export const useRoute = routeStore.use
export function navigate(page: PageId, params?: Route['params']): void {
  routeStore.set({ page, params })
  document.querySelector('main')?.scrollTo({ top: 0 })
}

/* ---------------- settings ---------------- */

const settingsStore = createStore<Settings | null>(null)
let loading: Promise<void> | null = null
export function loadSettings(): Promise<void> {
  loading ??= invoke('settings:getAll').then((s) => settingsStore.set(s))
  return loading
}
export function useSettings(): Settings | null {
  const s = settingsStore.use()
  useEffect(() => {
    void loadSettings()
  }, [])
  return s
}
// Keep both windows in step: main broadcasts settings after every change.
onAppEvent((e) => {
  if (e.type === 'settings') settingsStore.set(e.payload)
})
export async function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  const cur = settingsStore.get()
  // Optimistic, so sliders and drags respond immediately.
  if (cur) settingsStore.set({ ...cur, [key]: value })
  try {
    settingsStore.set(await invoke('settings:set', { key, value }))
  } catch (e) {
    toast(errorMessage(e), 'error')
  }
}

/* ---------------- toasts ---------------- */

export interface Toast {
  id: number
  text: string
  tone: 'ok' | 'error' | 'info'
}
const toastStore = createStore<Toast[]>([])
export const useToasts = toastStore.use
let tid = 0
export function toast(text: string, tone: Toast['tone'] = 'ok'): void {
  const id = ++tid
  toastStore.set([...toastStore.get(), { id, text, tone }])
  setTimeout(() => toastStore.set(toastStore.get().filter((t) => t.id !== id)), tone === 'error' ? 7000 : 3500)
}

/* ---------------- data loading ---------------- */

/** Load async data with a reload function. Errors become a message, not a crash. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []): { data: T | null; error: string | null; loading: boolean; reload: () => Promise<void> } {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)
  const reload = useCallback(async () => {
    setBusy(true)
    try {
      setData(await run())
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [run])
  useEffect(() => {
    void reload()
  }, [reload])
  return { data, error, loading: busy, reload }
}

/** Run an action, toasting errors. Returns { value } on success, null on error. */
export async function act<T>(fn: () => Promise<T>, success?: string): Promise<{ value: T } | null> {
  try {
    const value = await fn()
    if (success) toast(success)
    return { value }
  } catch (e) {
    toast(errorMessage(e), 'error')
    return null
  }
}
