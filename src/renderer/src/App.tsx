import { useEffect, useState } from 'react'
import { Shell } from './components/Shell'
import { invoke } from './api'
import { loadSettings, useRoute, useSettings } from './lib/store'
import Splash from './pages/Splash'
import Onboarding from './pages/Onboarding'
import Dashboard from './pages/Dashboard'
import MyCV from './pages/MyCV'
import Experience from './pages/Experience'
import Projects from './pages/Projects'
import KnowledgeBase from './pages/KnowledgeBase'
import JobProfiles from './pages/JobProfiles'
import InterviewSetup from './pages/InterviewSetup'
import LiveInterview from './pages/LiveInterview'
import MockInterview from './pages/MockInterview'
import History from './pages/History'
import SessionSummary from './pages/SessionSummary'
import SettingsPage from './pages/Settings'
import AudioConfiguration from './pages/AudioConfiguration'
import Compact from './pages/Compact'

function Page() {
  const route = useRoute()
  switch (route.page) {
    case 'dashboard':
      return <Dashboard />
    case 'cv':
      return <MyCV />
    case 'experience':
      return <Experience />
    case 'projects':
      return <Projects />
    case 'knowledge':
      return <KnowledgeBase />
    case 'jobs':
      return <JobProfiles />
    case 'setup':
      return <InterviewSetup />
    case 'live':
      return <LiveInterview />
    case 'mock':
      return <MockInterview />
    case 'history':
      return <History />
    case 'summary':
      return <SessionSummary />
    case 'settings':
      return <SettingsPage />
    case 'audio':
      return <AudioConfiguration />
  }
}

/** Engine readiness from real key status (refreshed every few seconds). */
function useEngineStatus() {
  const [s, setS] = useState({ ready: false, detail: 'Checking API keys…' })
  useEffect(() => {
    let alive = true
    const tick = async () => {
      const st = await invoke('secrets:status')
      if (!alive) return
      const { deepgram, anthropic } = st.configured
      setS(
        deepgram && anthropic
          ? { ready: true, detail: 'Transcription (Deepgram) and answers (Claude) keys are saved.' }
          : { ready: false, detail: `Add your ${[!deepgram && 'Deepgram', !anthropic && 'Anthropic'].filter(Boolean).join(' and ')} key in Settings.` }
      )
    }
    void tick()
    const id = setInterval(tick, 5000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])
  return s
}

/** Reflect appearance settings on <html> so CSS can switch surfaces to RGBA. */
function useAppearance(isCompact: boolean) {
  const settings = useSettings()
  useEffect(() => {
    if (!settings) return
    const el = document.documentElement
    const seeThrough = isCompact || settings['ui.viewMode'] === 'transparent'
    if (seeThrough) el.setAttribute('data-see-through', '')
    else el.removeAttribute('data-see-through')
    el.style.setProperty('--panel-alpha', String(settings['ui.panelOpacity']))
    el.style.setProperty('--coach-alpha', String(settings['ui.coachOpacity']))
  }, [isCompact, settings])
}

export default function App() {
  const isCompact = window.location.hash === '#compact'
  const settings = useSettings()
  useAppearance(isCompact)
  const [splashDone, setSplashDone] = useState(isCompact)
  const engine = useEngineStatus()
  useEffect(() => {
    if (isCompact) return
    const min = new Promise((r) => setTimeout(r, 900))
    void Promise.all([loadSettings(), min]).then(() => setSplashDone(true))
  }, [isCompact])

  if (isCompact) return <Compact />
  if (!splashDone || !settings) return <Splash />
  if (!settings['onboarding.completed']) return <Onboarding />
  return (
    <Shell engine={engine}>
      <Page />
    </Shell>
  )
}
