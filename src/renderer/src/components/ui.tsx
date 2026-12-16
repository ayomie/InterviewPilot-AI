import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function Page({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl p-8">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      <div className="mt-6 space-y-6">{children}</div>
    </div>
  )
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
      {title && <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">{title}</h2>}
      {children}
    </section>
  )
}

export function Button({ variant = 'primary', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const styles = {
    primary: 'bg-indigo-600 hover:bg-indigo-500 text-white',
    secondary: 'bg-slate-800 hover:bg-slate-700 text-slate-100',
    danger: 'bg-rose-700 hover:bg-rose-600 text-white'
  }[variant]
  return (
    <button
      {...rest}
      className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    />
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) {
  const styles = {
    info: 'border-sky-800 bg-sky-950/50 text-sky-200',
    warn: 'border-amber-800 bg-amber-950/50 text-amber-200',
    error: 'border-rose-800 bg-rose-950/50 text-rose-200',
    ok: 'border-emerald-800 bg-emerald-950/50 text-emerald-200'
  }[tone]
  return <div className={`rounded-md border px-4 py-3 text-sm ${styles}`}>{children}</div>
}

export function NotYetBuilt({ phase, what }: { phase: number; what: string }) {
  return (
    <Notice tone="info">
      Not built yet. {what} arrives in Phase {phase} (see DEVELOPMENT_PLAN.md).
    </Notice>
  )
}
