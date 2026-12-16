/**
 * Viewing modes (Standard, Transparent, Compact Focus) and the floating coaching panel
 * used by Live Interview and Mock Interview.
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react'
import type { Settings } from '@shared/ipc'
import { clamp, DEFAULT_COACH_RECT, DEFAULT_MOCK_COACH_RECT, FONT_LIMITS, toFractions, toPixels, type Rect } from '@shared/layout'
import { invoke } from '../api'
import { Icon, type IconName } from './icons'
import { cx, IconButton, Toggle } from './ui'
import { toast, updateSetting, useSettings } from '../lib/store'

type ViewMode = Settings['ui.viewMode']

const MODES: { id: ViewMode; label: string; icon: IconName; hint: string }[] = [
  { id: 'standard', label: 'Standard', icon: 'monitor', hint: 'Full window with solid panels' },
  { id: 'transparent', label: 'Transparent', icon: 'eye', hint: 'See the meeting behind the app' },
  { id: 'compact', label: 'Focus', icon: 'expand', hint: 'Small floating window with the question and coaching' }
]

export function Slider({ label, value, min, max, step = 0.05, onChange, format = (v) => `${Math.round(v * 100)}%` }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 flex justify-between text-muted">
        <span>{label}</span>
        <span className="font-mono text-ink">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#00d86f]" aria-label={label} />
    </label>
  )
}

/** Visible whenever assistance can run, in every mode. */
export function AssistIndicator({ status }: { status: 'idle' | 'active' | 'paused' | 'stopping' }) {
  const on = status === 'active'
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
        on ? 'border-danger/50 bg-danger/20 text-red-100' : status === 'paused' ? 'border-warning/40 bg-warning/15 text-amber-100' : 'border-line bg-elevated text-muted'
      )}
      role="status"
    >
      <span className={cx('size-2 rounded-full', on ? 'animate-pulse bg-danger' : status === 'paused' ? 'bg-warning' : 'bg-muted')} />
      {on ? 'AI assistance active' : status === 'paused' ? 'AI assistance paused' : 'AI assistance off'}
    </span>
  )
}

export function FontControls({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <span className="no-drag inline-flex items-center rounded-lg border border-line">
      <button className="px-2 py-1 text-xs text-muted hover:text-ink disabled:opacity-40" onClick={() => onChange(clamp(value - 1, FONT_LIMITS.min, FONT_LIMITS.max))} disabled={value <= FONT_LIMITS.min} title="Smaller text" aria-label="Smaller text">A−</button>
      <span className="w-7 text-center font-mono text-xs text-muted">{value}</span>
      <button className="px-2 py-1 text-sm text-muted hover:text-ink disabled:opacity-40" onClick={() => onChange(clamp(value + 1, FONT_LIMITS.min, FONT_LIMITS.max))} disabled={value >= FONT_LIMITS.max} title="Larger text" aria-label="Larger text">A+</button>
    </span>
  )
}

/** Standard / Transparent / Focus switch with an appearance popover. */
export function ViewModeBar() {
  const s = useSettings()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  if (!s) return null
  const mode = s['ui.viewMode']
  return (
    <div ref={ref} className="relative flex items-center gap-2">
      <div className="flex rounded-xl border border-line bg-panel p-1" role="radiogroup" aria-label="Viewing mode">
        {MODES.map((m) => (
          <button
            key={m.id}
            role="radio"
            aria-checked={mode === m.id}
            title={m.hint}
            onClick={() => updateSetting('ui.viewMode', m.id)}
            className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium', mode === m.id ? 'bg-primary text-white' : 'text-muted hover:text-ink')}
          >
            <Icon name={m.icon} size={15} />
            {m.label}
          </button>
        ))}
      </div>
      <IconButton icon="sliders" label="Appearance" onClick={() => setOpen((v) => !v)} aria-expanded={open} />
      {open && (
        <div className="absolute right-0 bottom-12 z-50 w-80 space-y-4 rounded-2xl border border-line bg-[#151e2c] p-4 shadow-2xl" style={{ textShadow: 'none' }}>
          <div className="font-semibold">Appearance</div>
          <Slider label="Window opacity (Transparent and Focus)" value={s['ui.windowOpacity']} min={0.4} max={1} onChange={(v) => updateSetting('ui.windowOpacity', v)} />
          <Slider label="Panel background" value={s['ui.panelOpacity']} min={0.2} max={1} onChange={(v) => updateSetting('ui.panelOpacity', v)} />
          <Slider label="Coaching panel background" value={s['ui.coachOpacity']} min={0.2} max={1} onChange={(v) => updateSetting('ui.coachOpacity', v)} />
          <Toggle checked={s['ui.alwaysOnTop']} onChange={(v) => updateSetting('ui.alwaysOnTop', v)} label="Keep on top in Transparent mode" description="Stay above the meeting window" />
          <p className="text-xs text-muted">The window stays visible to screen sharing and recordings in every mode.</p>
          <button
            className="flex items-center gap-2 text-sm text-accent hover:underline"
            onClick={async () => {
              await invoke('ui:resetLayout')
              toast('Default layout restored')
            }}
          >
            <Icon name="refresh" size={15} />Restore default layout
          </button>
        </div>
      )}
    </div>
  )
}

/** A side column that folds down to a thin labelled strip. */
export function Collapsible({ collapsed, onToggle, title, icon, children, className = '' }: { collapsed: boolean; onToggle: () => void; title: string; icon: IconName; children: ReactNode; className?: string }) {
  if (collapsed) {
    return (
      <button onClick={onToggle} className="flex h-full w-12 flex-col items-center gap-3 rounded-2xl border border-line bg-card py-4 text-muted hover:text-ink" title={`Show ${title}`} aria-label={`Show ${title}`} aria-expanded={false}>
        <Icon name={icon} size={18} className="text-accent" />
        <span className="text-xs font-semibold [writing-mode:vertical-rl]">{title}</span>
        <Icon name="chevronRight" size={16} className="mt-auto" />
      </button>
    )
  }
  return (
    <div className={cx('relative min-h-0', className)}>
      <button onClick={onToggle} className="absolute top-3 right-3 z-10 grid size-7 place-items-center rounded-lg text-muted hover:bg-elevated hover:text-ink" title={`Hide ${title}`} aria-label={`Hide ${title}`} aria-expanded>
        <Icon name="chevronLeft" size={16} />
      </button>
      {children}
    </div>
  )
}

/**
 * Floating coaching panel: drag by its header, resize from the corner. Position and size
 * are stored as fractions of the page so they survive window resizes.
 */
export function CoachPanel({ status, title = 'AI Coaching', children, footer, variant = 'live', anchor }: { status: 'idle' | 'active' | 'paused' | 'stopping'; title?: string; children: ReactNode; footer?: ReactNode; variant?: 'live' | 'mock'; anchor?: RefObject<HTMLElement | null> }) {
  const rectKey = variant === 'mock' ? 'ui.mockCoachRect' : 'ui.coachRect'
  const s = useSettings()
  const host = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [draft, setDraft] = useState<Rect | null>(null)
  useLayoutEffect(() => {
    const el = host.current?.parentElement
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  if (!s) return <div ref={host} />
  const stored = s[rectKey]
  const cw = size.w || 1
  const ch = size.h || 1
  // Default: centred over the open area between the side columns, when there is one.
  const a = anchor?.current
  const auto = a && a.clientWidth > 0 ? (() => { const w = Math.max(a.clientWidth, Math.min(520, cw)); return { x: a.offsetLeft + (a.clientWidth - w) / 2, y: 0, w, h: ch * 0.9 } })() : null
  const px = draft ?? (stored ? toPixels(stored, cw, ch) : auto ? toPixels(toFractions(auto, cw, ch), cw, ch) : toPixels(variant === 'mock' ? DEFAULT_MOCK_COACH_RECT : DEFAULT_COACH_RECT, cw, ch))
  const font = s['ui.coachFont']

  const startGesture = (e: RPointerEvent, kind: 'move' | 'resize') => {
    if ((e.target as HTMLElement).closest('button,input,select,a') && kind === 'move') return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY, r: px }
    let last = px
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x
      const dy = ev.clientY - start.y
      const r = kind === 'move' ? { ...start.r, x: start.r.x + dx, y: start.r.y + dy } : { ...start.r, w: start.r.w + dx, h: start.r.h + dy }
      last = toPixels(toFractions(r, size.w, size.h), size.w, size.h)
      setDraft(last)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setDraft(null)
      void updateSetting(rectKey, toFractions(last, size.w, size.h))
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div
      ref={host}
      className="coach-surface absolute z-30 flex flex-col overflow-hidden rounded-2xl border border-accent/30 shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
      style={{ left: px.x, top: px.y, width: px.w, height: px.h }}
      data-testid="coach-panel"
    >
      <div className="flex cursor-move flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-line px-4 py-2.5 select-none" onPointerDown={(e) => startGesture(e, 'move')} title="Drag to move">
        <Icon name="sparkles" size={18} className="text-accent" />
        <span className="font-semibold whitespace-nowrap">{title}</span>
        <AssistIndicator status={status} />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted" title="Ask for short bullet points instead of full sentences">
            <input type="checkbox" checked={s['ui.coachBullets']} onChange={(e) => updateSetting('ui.coachBullets', e.target.checked)} className="accent-[#00d86f]" />
            Bullets
          </label>
          <FontControls value={font} onChange={(v) => updateSetting('ui.coachFont', v)} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3" style={{ ['--coach-font' as string]: `${font}px` }}>
        {children}
      </div>
      {footer && <div className="border-t border-line px-4 py-2.5">{footer}</div>}
      <div
        className="absolute right-0 bottom-0 size-5 cursor-nwse-resize"
        onPointerDown={(e) => startGesture(e, 'resize')}
        title="Drag to resize"
        aria-label="Resize coaching panel"
      >
        <svg viewBox="0 0 20 20" className="size-5 text-muted"><path d="M18 8 8 18M18 13l-5 5" stroke="currentColor" strokeWidth="1.5" fill="none" /></svg>
      </div>
    </div>
  )
}
