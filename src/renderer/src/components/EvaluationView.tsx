import { Icon } from './icons'
import { Badge, Card, Progress, Ring } from './ui'
import { CATEGORIES, questionScore, scores, type Evaluation } from '../lib/evaluation'

export function verdict(overall: number | null): string {
  if (overall === null) return 'Not scored'
  if (overall >= 85) return 'Strong performance'
  if (overall >= 70) return 'Good performance'
  if (overall >= 55) return 'Developing'
  return 'Needs practice'
}

export function ScoreCards({ e }: { e: Evaluation }) {
  const s = scores(e)
  return (
    <div className="grid grid-cols-[1fr_1.2fr] gap-6">
      <Card title="Overall Score" icon="info">
        <div className="flex items-center gap-6">
          <Ring value={s.overall} size={150} sub={s.overall === null ? 'no answers' : undefined} />
          <div className="border-l border-line pl-6">
            <div className="text-lg font-semibold text-accent">{verdict(s.overall)}</div>
            <p className="mt-1 text-sm leading-relaxed text-ink/85">{e.overview}</p>
            {s.overall === null && <p className="mt-2 text-xs text-warning">Your own answers were not captured (for example the microphone was off), so answers could not be scored.</p>}
          </div>
        </div>
      </Card>
      <Card title="Category Performance" icon="bars">
        <ul className="space-y-4">
          {CATEGORIES.map((c) => {
            const v = s.byCategory[c.key]
            return (
              <li key={c.key} className="grid grid-cols-[1fr_160px_44px] items-center gap-4 text-sm">
                <span className="flex items-center gap-2"><Icon name={c.icon} size={16} className="text-accent" />{c.label}</span>
                <Progress value={v ?? 0} />
                <span className="text-right font-semibold">{v === null ? '–' : `${v}%`}</span>
              </li>
            )
          })}
        </ul>
        <p className="mt-4 text-xs text-muted">Scores are Claude's 1–5 ratings of {s.answered} answered question{s.answered === 1 ? '' : 's'}, shown as percentages. They are coaching feedback, not a prediction of the outcome.</p>
      </Card>
    </div>
  )
}

export function StrengthsCards({ e }: { e: Evaluation }) {
  return (
    <div className="grid grid-cols-2 gap-6">
      <Card title="Key Strengths" icon="trophy">
        <ul className="space-y-2.5 text-sm">{e.strengths.map((x, i) => <li key={i} className="flex gap-2.5"><Icon name="checkCircle" size={18} className="text-success" />{x}</li>)}{e.strengths.length === 0 && <li className="text-muted">None identified.</li>}</ul>
      </Card>
      <Card title="Improvement Areas" icon="bars">
        <ul className="space-y-2.5 text-sm">{e.improvements.map((x, i) => <li key={i} className="flex gap-2.5"><span className="mt-0.5 size-4 shrink-0 rounded-full border-2 border-warning" />{x}</li>)}</ul>
        {e.nextSteps.length > 0 && (
          <>
            <div className="mt-4 mb-2 text-sm font-semibold">Next steps</div>
            <ul className="space-y-1.5 text-sm text-ink/85">{e.nextSteps.map((x, i) => <li key={i} className="flex gap-2"><Icon name="arrowRight" size={15} className="mt-0.5 text-accent" />{x}</li>)}</ul>
          </>
        )}
      </Card>
    </div>
  )
}

export function QuestionReview({ e }: { e: Evaluation }) {
  return (
    <Card title="Question Review" icon="chat">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-muted">
            <th className="w-8 py-2">#</th>
            <th className="py-2">Question and feedback</th>
            <th className="w-24 py-2 text-right">Score</th>
          </tr>
        </thead>
        <tbody>
          {e.questions.map((q, i) => {
            const sc = questionScore(q)
            return (
              <tr key={i} className="border-b border-line/60 align-top">
                <td className="py-3">{i + 1}</td>
                <td className="py-3">
                  <div className="font-medium">{q.question}</div>
                  <div className="mt-1 text-muted">{q.feedback}</div>
                </td>
                <td className="py-3 text-right">{sc === null ? <Badge>Not answered</Badge> : <Badge tone={sc >= 75 ? 'success' : sc >= 55 ? 'warning' : 'danger'}>{sc}%</Badge>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Card>
  )
}
