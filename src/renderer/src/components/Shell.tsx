import type { ReactNode } from 'react'
import { Icon, Logo, type IconName } from './icons'
import { cx, StatusDot } from './ui'
import { navigate, updateSetting, useRoute, useSettings, useToasts, type PageId } from '../lib/store'
import { useInterview } from '../hooks/useInterview'

const NAV: ({ id: PageId; label: string; icon: IconName } | 'sep')[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'home' },
  { id: 'cv', label: 'My CV', icon: 'file' },
  { id: 'experience', label: 'My Experience', icon: 'briefcase' },
  { id: 'projects', label: 'My Projects', icon: 'layers' },
  { id: 'knowledge', label: 'Knowledge Base', icon: 'book' },
  { id: 'jobs', label: 'Job Profiles', icon: 'target' },
  'sep',
  { id: 'setup', label: 'Interview Setup', icon: 'sliders' },
  { id: 'live', label: 'Live Interview', icon: 'radio' },
  { id: 'mock', label: 'Mock Interview', icon: 'play' },
  { id: 'history', label: 'Interview History', icon: 'history' },
  'sep',
  { id: 'settings', label: 'Settings', icon: 'settings' }
]

const PARENT: Partial<Record<PageId, PageId>> = { summary: 'history', audio: 'settings' }

export function Brand({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <div className="flex items-center gap-3">
      <Logo size={size === 'lg' ? 48 : 38} />
      <div>
        <div className={cx('leading-tight font-bold', size === 'lg' ? 'text-2xl' : 'text-[19px]')}>
          InterviewPilot <span className="text-accent">AI</span>
        </div>
        <div className="text-xs text-muted">Prepare • Practise • Perform</div>
      </div>
    </div>
  )
}

export function Shell({ children, engine }: { children: ReactNode; engine: { ready: boolean; detail: string } }) {
  const route = useRoute()
  const iv = useInterview()
  const current = PARENT[route.page] ?? route.page
  const live = iv.state.status === 'active' || iv.state.status === 'paused'
  const settings = useSettings()
  const collapsed = !!settings?.['ui.sidebarCollapsed']
  return (
    <div className="flex h-screen">
      <aside className={cx('flex shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-200', collapsed ? 'w-[72px]' : 'w-[260px]')}>
        <div className="drag h-9 shrink-0" />
        <div className={cx('relative flex items-center pb-5', collapsed ? 'flex-col gap-3 px-2' : 'px-6')}>
          {collapsed ? <Logo size={34} /> : <Brand />}
          <button
            onClick={() => updateSetting('ui.sidebarCollapsed', !collapsed)}
            className={cx('no-drag grid size-7 place-items-center rounded-lg text-muted hover:bg-elevated hover:text-ink', !collapsed && 'absolute -top-7 right-3')}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={18} />
          </button>
        </div>
        <nav className={cx('flex-1 overflow-y-auto', collapsed ? 'px-2' : 'px-3')} aria-label="Main">
          {NAV.map((n, i) =>
            n === 'sep' ? (
              <div key={i} className="mx-3 my-3 border-t border-line" />
            ) : (
              <button
                key={n.id}
                onClick={() => navigate(n.id)}
                title={collapsed ? n.label : undefined}
                aria-label={n.label}
                aria-current={current === n.id ? 'page' : undefined}
                className={cx(
                  'relative mb-0.5 flex w-full items-center gap-3 rounded-xl py-2.5 text-[15px] transition-colors',
                  collapsed ? 'justify-center px-0' : 'px-3.5',
                  current === n.id ? 'bg-primary/90 font-semibold text-white' : 'text-ink/85 hover:bg-elevated'
                )}
              >
                <Icon name={n.icon} size={19} />
                {!collapsed && <span className="flex-1 text-left">{n.label}</span>}
                {n.id === 'live' && live && <span className={collapsed ? 'absolute top-1.5 right-1.5' : ''}><StatusDot tone={iv.state.status === 'active' ? 'danger' : 'warning'} /></span>}
              </button>
            )
          )}
        </nav>
        <div className={cx('p-4', collapsed && 'flex justify-center px-2')}>
          {collapsed ? (
            <span title={`AI Engine: ${engine.ready ? 'Ready' : 'Setup needed'}`}><StatusDot tone={engine.ready ? 'success' : 'warning'} /></span>
          ) : (
          <div className="rounded-2xl border border-line bg-card p-4">
            <div className="flex items-center gap-2.5">
              <StatusDot tone={engine.ready ? 'success' : 'warning'} />
              <div className="text-sm font-semibold">AI Engine</div>
              <span className={cx('ml-auto text-xs font-semibold', engine.ready ? 'text-success' : 'text-warning')}>{engine.ready ? 'Ready' : 'Setup needed'}</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">{engine.detail}</p>
          </div>
          )}
        </div>
      </aside>
      <main className="relative min-w-0 flex-1 overflow-y-auto">
        <div className="drag sticky top-0 z-10 h-6" />
        {live && route.page !== 'live' && (
          <button
            onClick={() => navigate('live')}
            className="sticky top-6 z-20 mx-8 mb-2 flex w-[calc(100%-4rem)] items-center gap-3 rounded-xl border border-danger/40 bg-danger/15 px-4 py-2 text-sm text-red-100"
          >
            <StatusDot tone="danger" />
            {iv.state.status === 'paused' ? 'Interview paused: audio is not being sent.' : 'Interview in progress: audio is being captured and transcribed.'}
            <span className="ml-auto font-semibold">Open</span>
          </button>
        )}
        <div className="px-8 pb-10">{children}</div>
      </main>
      <Toasts />
    </div>
  )
}

export function Toasts() {
  const toasts = useToasts()
  return (
    <div className="pointer-events-none fixed right-6 bottom-6 z-[60] flex w-96 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            'pointer-events-auto rounded-xl border px-4 py-3 text-sm shadow-xl',
            t.tone === 'error' ? 'border-danger/40 bg-[#2a1416] text-red-100' : t.tone === 'info' ? 'border-line bg-elevated' : 'border-success/40 bg-[#0f2419] text-emerald-100'
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  )
}
