import { Logo } from '../components/icons'
import { Spinner } from '../components/ui'

export default function Splash() {
  return (
    <div className="drag relative grid h-screen place-items-center overflow-hidden bg-app">
      <svg className="pointer-events-none absolute inset-x-0 bottom-0 w-full" viewBox="0 0 1440 400" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="sg" x1="0" x2="1">
            <stop offset="0" stopColor="#00d86f" stopOpacity="0.05" />
            <stop offset="1" stopColor="#00d86f" stopOpacity="0.5" />
          </linearGradient>
        </defs>
        <path d="M0 300 C 300 220, 600 380, 900 330 S 1300 160, 1440 60" stroke="url(#sg)" strokeWidth="3" fill="none" />
        <path d="M0 360 C 400 300, 700 400, 1000 360 S 1300 260, 1440 230" stroke="url(#sg)" strokeWidth="2" fill="none" opacity="0.6" />
      </svg>
      <div className="flex flex-col items-center text-center">
        <div className="grid size-36 place-items-center rounded-[32px] border border-accent/50 bg-card shadow-[0_0_60px_rgba(0,216,111,0.35)]">
          <Logo size={84} />
        </div>
        <h1 className="mt-8 text-6xl font-bold tracking-tight">
          InterviewPilot <span className="text-accent">AI</span>
        </h1>
        <p className="mt-4 text-lg tracking-[0.35em] text-muted">
          PREPARE <span className="text-accent">•</span> PRACTISE <span className="text-accent">•</span> PERFORM
        </p>
        <div className="mt-12 text-accent">
          <Spinner size={36} />
        </div>
        <p className="mt-4 text-muted">Starting InterviewPilot AI…</p>
      </div>
    </div>
  )
}
