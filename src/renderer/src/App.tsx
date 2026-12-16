import { useState } from 'react'
import Dashboard from './pages/Dashboard'
import LiveInterview from './pages/LiveInterview'
import Settings from './pages/Settings'
import { Page, NotYetBuilt } from './components/ui'

const PAGES = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'cv', label: 'My CV' },
  { id: 'experience', label: 'My Experience' },
  { id: 'projects', label: 'My Projects' },
  { id: 'jobs', label: 'Job Profiles' },
  { id: 'live', label: 'Live Interview' },
  { id: 'mock', label: 'Mock Interview' },
  { id: 'history', label: 'Interview History' },
  { id: 'settings', label: 'Settings' }
] as const
export type PageId = (typeof PAGES)[number]['id']

function render(id: PageId, go: (p: PageId) => void) {
  switch (id) {
    case 'dashboard':
      return <Dashboard go={go} />
    case 'live':
      return <LiveInterview />
    case 'settings':
      return <Settings />
    case 'cv':
      return <Page title="My CV"><NotYetBuilt phase={5} what="PDF and DOCX CV upload with text extraction" /></Page>
    case 'experience':
      return <Page title="My Experience"><NotYetBuilt phase={5} what="Editing roles, responsibilities and achievements" /></Page>
    case 'projects':
      return <Page title="My Projects"><NotYetBuilt phase={5} what="Project portfolio management" /></Page>
    case 'jobs':
      return <Page title="Job Profiles"><NotYetBuilt phase={5} what="Job descriptions and the active target role" /></Page>
    case 'mock':
      return <Page title="Mock Interview"><NotYetBuilt phase={7} what="AI-led mock interviews with feedback" /></Page>
    case 'history':
      return <Page title="Interview History"><NotYetBuilt phase={7} what="Saved transcripts and answers" /></Page>
  }
}

export default function App() {
  const [page, setPage] = useState<PageId>('dashboard')
  return (
    <div className="flex h-screen">
      <nav className="w-56 shrink-0 border-r border-slate-800 bg-slate-900 p-4">
        <div className="mb-6 px-2 text-lg font-semibold">InterviewPilot AI</div>
        <ul className="space-y-1">
          {PAGES.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => setPage(p.id)}
                className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${
                  page === p.id ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800/60'
                }`}
              >
                {p.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <main className="flex-1 overflow-y-auto">{render(page, setPage)}</main>
    </div>
  )
}
