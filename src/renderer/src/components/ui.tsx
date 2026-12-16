/** Reusable UI components built on the design tokens in index.css. */
import { useEffect, useRef, type ButtonHTMLAttributes, type ComponentProps, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Icon, type IconName } from './icons'

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ')
}

/* ---------------- layout ---------------- */

export function PageHeader({ icon, title, subtitle, actions, crumbs }: { icon?: IconName; title: string; subtitle?: string; actions?: ReactNode; crumbs?: { label: string; onClick?: () => void }[] }) {
  return (
    <header className="mb-6">
      {crumbs && (
        <nav className="mb-3 flex items-center gap-2 text-sm text-muted">
          {crumbs.map((c, i) => (
            <span key={i} className="flex items-center gap-2">
              {i > 0 && <Icon name="chevronRight" size={14} />}
              {c.onClick ? (
                <button className="hover:text-ink" onClick={c.onClick}>
                  {c.label}
                </button>
              ) : (
                <span className="text-ink">{c.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex items-start justify-between gap-6">
        <div className="flex items-start gap-4">
          {icon && (
            <div className="grid size-12 place-items-center rounded-xl border border-line bg-elevated text-accent">
              <Icon name={icon} size={24} />
            </div>
          )}
          <div>
            <h1 className="text-[28px] leading-tight font-bold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
      </div>
    </header>
  )
}

export function Card({ title, icon, actions, children, className = '', bodyClass = '', badge }: { title?: ReactNode; icon?: IconName; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; badge?: ReactNode }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-card', className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="flex items-center gap-3">
            {icon && <Icon name={icon} size={20} className="text-accent" />}
            {title && <h2 className="text-[17px] font-semibold">{title}</h2>}
            {badge}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cx(title || actions ? 'px-5 pb-5' : 'p-5', bodyClass)}>{children}</div>
    </section>
  )
}

/* ---------------- controls ---------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline' | 'subtle'

export function Button({ variant = 'primary', size = 'md', icon, iconRight, className = '', children, loading, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; icon?: IconName; iconRight?: IconName; loading?: boolean }) {
  const styles: Record<ButtonVariant, string> = {
    primary: 'bg-primary hover:bg-primary-hover text-white shadow-[0_0_0_1px_rgba(0,216,111,0.25)]',
    secondary: 'bg-elevated hover:bg-line text-ink border border-line',
    outline: 'border border-accent/60 text-accent hover:bg-accent/10',
    ghost: 'text-muted hover:text-ink hover:bg-elevated',
    danger: 'bg-danger/90 hover:bg-danger text-white',
    subtle: 'bg-accent/10 text-accent hover:bg-accent/20'
  }
  const sizes = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-[15px] gap-2.5' }
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={cx('inline-flex items-center justify-center rounded-xl font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45', styles[variant], sizes[size], className)}
    >
      {loading ? <Spinner size={size === 'sm' ? 14 : 16} /> : icon && <Icon name={icon} size={size === 'sm' ? 15 : 17} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === 'sm' ? 15 : 17} />}
    </button>
  )
}

export function IconButton({ icon, label, className = '', tone = 'default', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; tone?: 'default' | 'danger' }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={cx(
        'grid size-9 place-items-center rounded-lg border border-line bg-elevated/60 transition-colors disabled:opacity-40',
        tone === 'danger' ? 'text-muted hover:border-danger/60 hover:text-danger' : 'text-muted hover:text-ink hover:bg-line',
        className
      )}
    >
      <Icon name={icon} size={16} />
    </button>
  )
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="spin" aria-label="Loading">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange, className = '' }: { tabs: { id: T; label: string; icon?: IconName; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cx('flex gap-1 rounded-2xl border border-line bg-panel p-1.5', className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
            value === t.id ? 'bg-primary text-white' : 'text-muted hover:bg-elevated hover:text-ink'
          )}
        >
          {t.icon && <Icon name={t.icon} size={16} />}
          {t.label}
          {t.count !== undefined && <span className={cx('text-xs', value === t.id ? 'text-white/80' : 'text-muted')}>({t.count})</span>}
        </button>
      ))}
    </div>
  )
}

export function Chips<T extends string>({ options, value, onChange }: { options: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          className={cx(
            'rounded-full border px-3.5 py-1.5 text-sm transition-colors',
            value === o.id ? 'border-accent bg-accent/15 text-accent' : 'border-line bg-elevated/50 text-muted hover:text-ink'
          )}
        >
          {o.label}
          {o.count !== undefined && ` (${o.count})`}
        </button>
      ))}
    </div>
  )
}

export function Badge({ tone = 'neutral', children, icon }: { tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent' | 'info'; children: ReactNode; icon?: IconName }) {
  const t = {
    neutral: 'bg-elevated text-muted border-line',
    success: 'bg-success/15 text-success border-success/30',
    warning: 'bg-warning/15 text-warning border-warning/30',
    danger: 'bg-danger/15 text-danger border-danger/30',
    accent: 'bg-accent/15 text-accent border-accent/30',
    info: 'bg-sky-500/15 text-sky-300 border-sky-500/30'
  }[tone]
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', t)}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  )
}

export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; description?: string; disabled?: boolean }) {
  const sw = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40', checked ? 'bg-success' : 'bg-line')}
    >
      <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  )
  if (!label) return sw
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <div className="text-sm font-medium">{label}</div>
        {description && <div className="text-[13px] text-muted">{description}</div>}
      </div>
      {sw}
    </div>
  )
}

export function Checkbox({ checked, onChange, children, id }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; id?: string }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[#00d86f]" />
      <span>{children}</span>
    </label>
  )
}

const fieldCls = 'w-full rounded-xl border border-line bg-panel px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-accent/70 focus:outline-none disabled:opacity-50'

export function Field({ label, hint, children, error }: { label?: string; hint?: string; children: ReactNode; error?: string | null }) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="text-[13px] font-medium text-muted">{label}</span>}
      {children}
      {hint && !error && <span className="block text-xs text-muted">{hint}</span>}
      {error && <span className="block text-xs text-danger">{error}</span>}
    </label>
  )
}

export function Input(props: ComponentProps<'input'>) {
  return <input {...props} className={cx(fieldCls, props.className)} />
}
export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(fieldCls, 'min-h-24 resize-y leading-relaxed', props.className)} />
}
export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...props} className={cx(fieldCls, 'appearance-none pr-9', props.className)}>
        {children}
      </select>
      <Icon name="chevronDown" size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative flex-1">
      <Icon name="search" size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(fieldCls, 'pl-10')} />
    </div>
  )
}

/* ---------------- feedback ---------------- */

export function Notice({ tone = 'info', children, icon }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; icon?: IconName }) {
  const styles = {
    info: 'border-sky-500/30 bg-sky-500/10 text-sky-200',
    warn: 'border-warning/30 bg-warning/10 text-amber-200',
    error: 'border-danger/30 bg-danger/10 text-red-200',
    ok: 'border-success/30 bg-success/10 text-emerald-200'
  }[tone]
  const ic: IconName = icon ?? (tone === 'error' || tone === 'warn' ? 'alert' : tone === 'ok' ? 'checkCircle' : 'info')
  return (
    <div className={cx('flex items-start gap-3 rounded-xl border px-4 py-3 text-sm', styles)}>
      <Icon name={ic} size={17} className="mt-0.5" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function Empty({ icon = 'info', title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-elevated text-accent">
        <Icon name={icon} size={22} />
      </div>
      <div className="font-semibold">{title}</div>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action}
    </div>
  )
}

export function Modal({ open, onClose, title, children, footer, width = 'max-w-2xl' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; width?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    ref.current?.querySelector<HTMLElement>('input,textarea,select,button')?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cx('flex max-h-[90vh] w-full flex-col rounded-2xl border border-line bg-card shadow-2xl', width)}>
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <IconButton icon="x" label="Close" onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-3 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>
  )
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onClose, danger = true }: { open: boolean; title: string; message: ReactNode; confirmLabel?: string; onConfirm: () => void; onClose: () => void; danger?: boolean }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm()
              onClose()
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm text-muted">{message}</div>
    </Modal>
  )
}

/* ---------------- data display ---------------- */

export function Ring({ value, size = 140, stroke = 12, label, sub }: { value: number | null; size?: number; stroke?: number; label?: string; sub?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = value === null ? 0 : Math.max(0, Math.min(100, value))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-line)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-accent)" strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset 0.6s' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-3xl font-bold">{label ?? (value === null ? '–' : `${Math.round(v)}%`)}</div>
          {sub && <div className="text-sm text-muted">{sub}</div>}
        </div>
      </div>
    </div>
  )
}

export function Progress({ value, tone = 'accent', className = '' }: { value: number; tone?: 'accent' | 'warning' | 'danger'; className?: string }) {
  const c = { accent: 'bg-accent', warning: 'bg-warning', danger: 'bg-danger' }[tone]
  return (
    <div className={cx('h-2 w-full overflow-hidden rounded-full bg-line', className)}>
      <div className={cx('h-full rounded-full transition-[width] duration-300', c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

/** Segmented level meter from RMS (0..1). */
export function LevelBars({ rms, bars = 16, className = '' }: { rms: number | null | undefined; bars?: number; className?: string }) {
  const db = rms && rms > 0 ? 20 * Math.log10(rms) : -100
  const pct = Math.max(0, Math.min(1, (db + 60) / 60))
  const lit = Math.round(pct * bars)
  return (
    <div className={cx('flex items-center gap-[3px]', className)} aria-label={`Level ${Math.round(pct * 100)}%`}>
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} className={cx('h-3.5 w-1.5 rounded-sm', i < lit ? 'bg-accent' : 'bg-line')} />
      ))}
    </div>
  )
}

/** Animated waveform; animates only while active. */
export function Waveform({ active, bars = 48, className = '' }: { active: boolean; bars?: number; className?: string }) {
  return (
    <div className={cx('flex h-14 items-center justify-center gap-[3px]', className)}>
      {Array.from({ length: bars }, (_, i) => {
        const h = 20 + Math.abs(Math.sin(i * 1.7) * 60 + Math.cos(i * 0.6) * 20)
        return (
          <span
            key={i}
            className={cx('w-[3px] rounded-full', active ? 'wave-bar bg-accent' : 'bg-line')}
            style={{ height: `${Math.min(100, h)}%`, animationDelay: `${(i % 12) * 0.08}s` }}
          />
        )
      })}
    </div>
  )
}

export function StatusDot({ tone }: { tone: 'success' | 'warning' | 'danger' | 'muted' }) {
  const c = { success: 'bg-success shadow-[0_0_8px_#22c55e]', warning: 'bg-warning', danger: 'bg-danger', muted: 'bg-muted' }[tone]
  return <span className={cx('inline-block size-2.5 shrink-0 rounded-full', c)} />
}

/** Minimal, safe Markdown renderer for AI answers (bold, inline code, bullets, paragraphs). No HTML is injected. */
export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const blocks: ReactNode[] = []
  const lines = text.split('\n')
  let list: string[] = []
  let para: string[] = []
  const inline = (s: string, key: string) => {
    const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    return (
      <span key={key}>
        {parts.map((p, i) =>
          p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p
        )}
      </span>
    )
  }
  const flush = () => {
    if (para.length) {
      blocks.push(<p key={`p${blocks.length}`}>{inline(para.join(' '), 'x')}</p>)
      para = []
    }
    if (list.length) {
      blocks.push(
        <ul key={`u${blocks.length}`}>
          {list.map((l, i) => (
            <li key={i}>{inline(l, String(i))}</li>
          ))}
        </ul>
      )
      list = []
    }
  }
  for (const raw of lines) {
    const l = raw.trim()
    const m = /^[-*•]\s+(.*)$/.exec(l) ?? /^\d+[.)]\s+(.*)$/.exec(l)
    if (m) {
      if (para.length) flush()
      list.push(m[1]!)
    } else if (!l) flush()
    else {
      if (list.length) flush()
      para.push(l.replace(/^#+\s*/, ''))
    }
  }
  flush()
  return (
    <div className={cx('markdown text-[15px] leading-relaxed', className)} data-selectable>
      {blocks}
    </div>
  )
}

export function formatDate(s: string | null | undefined, withTime = false): string {
  if (!s) return ''
  const d = new Date(s.includes('T') || s.endsWith('Z') ? s : s.replace(' ', 'T') + 'Z')
  if (Number.isNaN(d.getTime())) return s
  return d.toLocaleString('en-GB', withTime ? { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' })
}

export function relativeTime(s: string): string {
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z').getTime()
  const diff = (Date.now() - d) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`
  if (diff < 172800) return 'yesterday'
  return formatDate(s)
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

/** '1 answer', '2 answers'. */
export function plural(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`
}
