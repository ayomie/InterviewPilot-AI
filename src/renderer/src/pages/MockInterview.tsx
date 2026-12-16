import { useEffect, useState } from 'react'
import { invoke } from '../api'
import { AnswerCard } from '../components/AnswerPanel'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Chips, cx, Empty, formatDuration, LevelBars, Notice, PageHeader, Progress, Select, Spinner, Tabs, TextArea, Toggle } from '../components/ui'
import { pauseInterview, resumeInterview, startInterview, stopInterview, useInterview } from '../hooks/useInterview'
import { act, navigate, toast, useLoad, useRoute, useSettings } from '../lib/store'
import { useCaptureLevels, useTicker } from './LiveInterview'
import { CoachPanel, ViewModeBar } from '../components/FocusLayout'

type Q = { question: string; category: string }

function speak(text: string) {
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'en-GB'
    u.rate = 1
    window.speechSynthesis.speak(u)
  } catch {
    /* speech not available */
  }
}

export default function MockInterview() {
  const route = useRoute()
  const settings = useSettings()
  const iv = useInterview()
  const levels = useCaptureLevels()
  const now = useTicker()
  const jobs = useLoad(() => invoke('jobs:list'))
  const [focus, setFocus] = useState<string>((route.params?.['focus'] as string) ?? 'mixed')
  const [count, setCount] = useState(6)
  const [readAloud, setReadAloud] = useState(true)
  const [questions, setQuestions] = useState<Q[] | null>(null)
  const [idx, setIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<'notes' | 'mine'>('mine')
  const [notes, setNotes] = useState('')
  const [qStart, setQStart] = useState(0)
  const running = iv.state.status !== 'idle' && iv.state.kind === 'mock'
  const otherRunning = iv.state.status !== 'idle' && iv.state.kind !== 'mock'
  const activeJob = jobs.data?.find((j) => j.isActive) ?? null

  useEffect(() => {
    if (!running && questions && !busy) setQuestions(null)
  }, [running, questions, busy])

  async function present(q: Q, i: number) {
    await invoke('interview:addPrompt', { text: q.question, index: i })
    setQStart(Date.now())
    setTab('mine')
    if (readAloud) speak(q.question)
  }

  async function begin() {
    if (!settings) return
    setBusy(true)
    const focusText = focus === 'technical' ? 'technical and experience questions' : focus === 'behavioural' ? 'behavioural and competency (STAR) questions' : focus === 'motivation' ? 'motivation and role-fit questions' : 'a balanced mix of behavioural, technical and motivation questions'
    const r = await act(() => invoke('ai:mockQuestions', { count, focus: focusText }))
    if (!r || r.value.length === 0) {
      setBusy(false)
      return
    }
    const ok = await startInterview(
      { kind: 'mock', jobProfileId: activeJob?.id ?? null, title: `Mock: ${activeJob ? activeJob.title : 'General practice'}`, consent: { participants: true, employer: true }, sources: ['mic'] },
      settings
    )
    if (ok) {
      setQuestions(r.value)
      setIdx(0)
      setNotes('')
      await present(r.value[0]!, 0)
    }
    setBusy(false)
  }

  async function next() {
    if (!questions) return
    const i = idx + 1
    if (i >= questions.length) return end()
    setIdx(i)
    await present(questions[i]!, i)
  }

  async function end() {
    window.speechSynthesis.cancel()
    setBusy(true)
    const id = await stopInterview()
    setBusy(false)
    setQuestions(null)
    if (id) navigate('summary', { id })
  }

  if (!settings || !jobs.data) return <div className="grid h-96 place-items-center text-accent"><Spinner size={28} /></div>
  const q = questions?.[idx]
  const myTurns = iv.turns.filter((t) => t.speaker === 'me' && t.startMs >= (qStart && iv.state.startedAt ? qStart - iv.state.startedAt - 500 : 0))
  const suggestion = iv.answers.filter((a) => a.question === q?.question).at(-1)

  return (
    <>
      <PageHeader
        icon="chat"
        title="Mock Interview"
        subtitle="AI-led interview practice tailored to your profile, experience and target role."
        actions={
          <div className="w-80">
            <Select
              disabled={running}
              value={activeJob?.id ?? ''}
              onChange={async (e) => {
                await act(() => invoke('jobs:setActive', { id: e.target.value ? Number(e.target.value) : null }))
                void jobs.reload()
              }}
            >
              <option value="">Role: General practice</option>
              {jobs.data.map((j) => <option key={j.id} value={j.id}>Role: {j.title} – {j.company}</option>)}
            </Select>
          </div>
        }
      />
      {otherRunning && <div className="mb-4"><Notice tone="warn">A live interview is running. Stop it before starting a mock interview.</Notice></div>}
      {iv.error && <div className="mb-4"><Notice tone="error">{iv.error}</Notice></div>}
      {!running || !q ? (
        <div className="grid grid-cols-[1fr_360px] gap-6">
          <Card title="Set up your practice" icon="sliders">
            <div className="space-y-5">
              <div>
                <div className="mb-2 text-sm font-medium text-muted">Question focus</div>
                <Chips value={focus} onChange={setFocus} options={[{ id: 'mixed', label: 'Balanced mix' }, { id: 'behavioural', label: 'Behavioural (STAR)' }, { id: 'technical', label: 'Technical' }, { id: 'motivation', label: 'Motivation & fit' }]} />
              </div>
              <div>
                <div className="mb-2 text-sm font-medium text-muted">Number of questions</div>
                <Chips value={String(count)} onChange={(v) => setCount(Number(v))} options={['4', '6', '8', '10'].map((n) => ({ id: n, label: n }))} />
              </div>
              <Toggle checked={readAloud} onChange={setReadAloud} label="Read questions aloud" description="Uses your computer's built-in voice. Wear headphones so it is not transcribed as your answer." />
              <Toggle checked={settings['audio.micEnabled']} onChange={() => navigate('audio')} label="Microphone answers" description="Your spoken answers are transcribed so they can be evaluated. Manage devices in Audio Configuration." />
              <Button size="lg" icon="play" loading={busy} disabled={otherRunning || !settings['audio.micEnabled']} onClick={begin}>Start Mock Interview</Button>
              {!settings['audio.micEnabled'] && <p className="text-sm text-warning">Turn on the microphone in Audio Configuration to answer aloud.</p>}
            </div>
          </Card>
          <Card title="How it works" icon="info">
            <ol className="space-y-3 text-sm text-ink/85">
              <li>1. Claude writes questions for {activeJob ? <b>{activeJob.title}</b> : 'a general interview'}.</li>
              <li>2. Answer each question aloud. Your answer is transcribed live.</li>
              <li>3. Open AI Guidance for a suggested structure or a model answer built only from your verified evidence.</li>
              <li>4. When you finish, you get feedback on each answer based on what you actually said.</li>
            </ol>
            <p className="mt-4 text-xs text-muted">Uses Deepgram (microphone audio) and Claude. Nothing is recorded to disk.</p>
          </Card>
        </div>
      ) : (
        <div className="relative min-h-[calc(100vh-12rem)]">
          <div className="w-[58%] space-y-5">
            <div className="flex items-center gap-4 rounded-2xl border border-line bg-card px-5 py-4">
              <span className="font-semibold">Interview Progress</span>
              <Progress value={((idx + 1) / questions!.length) * 100} className="flex-1" />
              <span className="text-sm text-muted">{idx + 1} of {questions!.length} questions</span>
            </div>
            <Card>
              <div className="mb-4 flex gap-2">
                <Badge tone="accent">Question {idx + 1} of {questions!.length}</Badge>
                <Badge>{q.category}</Badge>
              </div>
              <h2 className="text-[26px] leading-snug font-bold" data-selectable>{q.question}</h2>
              <div className="mt-5 flex items-start gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-primary/20 text-accent"><Icon name="sparkles" /></span>
                <div className="text-sm">
                  <div className="font-semibold">AI Interviewer</div>
                  <div className="text-muted">Take your time and answer aloud. {q.category === 'behavioural' ? 'The STAR method (Situation, Task, Action, Result) works well here.' : ''}</div>
                  <button className="mt-1 text-accent" onClick={() => speak(q.question)}>Repeat question</button>
                </div>
              </div>
              <div className="mt-6 flex items-center gap-6 rounded-2xl border border-line bg-panel px-6 py-5">
                <span className={cx('grid size-16 place-items-center rounded-full border-2', iv.state.status === 'active' ? 'border-accent text-accent' : 'border-line text-muted')}><Icon name="mic" size={28} /></span>
                <div className="flex-1">
                  <div className="font-semibold">{iv.state.status === 'active' ? 'Listening…' : 'Paused'}</div>
                  <LevelBars rms={levels.mic?.rms} bars={32} className="mt-2" />
                </div>
                <span className="flex items-center gap-2 font-mono text-2xl"><span className="size-2.5 rounded-full bg-danger" />{formatDuration(now - qStart)}</span>
              </div>
              <div className="mt-5 flex justify-center gap-3">
                {iv.state.status === 'active' ? <Button variant="secondary" icon="pause" onClick={pauseInterview}>Pause</Button> : <Button variant="secondary" icon="play" onClick={resumeInterview}>Resume</Button>}
                <Button icon="arrowRight" onClick={next}>{idx + 1 >= questions!.length ? 'Finish' : 'Next question'}</Button>
                <Button variant="danger" icon="stop" loading={busy} onClick={end}>End Interview</Button>
              </div>
            </Card>
            <div className="flex justify-end"><ViewModeBar /></div>
            <Tabs value={tab} onChange={setTab} tabs={[{ id: 'mine', label: 'My Answer', icon: 'mic' }, { id: 'notes', label: 'Notes', icon: 'edit' }]} />
            {tab === 'notes' && (
              <Card title="Notes" icon="edit">
                <TextArea rows={10} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Jot down points to remember. Notes are not saved after the session." />
              </Card>
            )}
            {tab === 'mine' && (
              <Card title="What you said" icon="mic">
                {myTurns.length === 0 ? <Empty icon="mic" title="Nothing transcribed yet">Speak your answer; it appears here.</Empty> : <div className="space-y-2 text-[15px] leading-relaxed" data-selectable>{myTurns.map((t) => <p key={t.turnKey} className={t.status === 'final' ? '' : 'text-muted'}>{t.text}</p>)}</div>}
              </Card>
            )}
          </div>
            <CoachPanel status={iv.state.status} title="AI Guidance" variant="mock">
                {suggestion ? (
                  <AnswerCard a={suggestion} fontSize={settings?.['ui.coachFont']} />
                ) : (
                  <div className="space-y-3 text-sm text-muted">
                    <p>Try answering first. When you want help, generate a suggested answer built only from your verified evidence.</p>
                    <Button
                      icon="sparkles"
                      onClick={async () => {
                        const r = await act(() => invoke('ai:ask', { question: q.question, mode: settings?.['ui.coachBullets'] ? 'talking_points' : q.category === 'behavioural' ? 'star' : q.category === 'technical' ? 'technical' : 'talking_points' }))
                        if (r && !r.value.answerId) toast('Already answered', 'info')
                      }}
                    >
                      Show suggested answer
                    </Button>
                  </div>
                )}
            </CoachPanel>
        </div>
      )}
    </>
  )
}
