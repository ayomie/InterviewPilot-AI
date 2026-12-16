import { describe, expect, it } from 'vitest'
import { analyseQuestion, similarity } from '@shared/questions'

describe('analyseQuestion', () => {
  it.each([
    'Tell me about a time you led a project under a tight deadline.',
    'What is the difference between a left join and an inner join?',
    'Can you walk me through your experience with Pandas',
    'Why do you want to work for us?',
    'So, how would you handle a disagreement with a colleague?'
  ])('detects: %s', (q) => {
    expect(analyseQuestion(q).isQuestion).toBe(true)
  })

  it.each(['Thank you.', 'Great, okay.', 'I worked at Brightlane for two years.', 'Right.'])('ignores: %s', (t) => {
    expect(analyseQuestion(t).isQuestion).toBe(false)
  })

  it('categorises', () => {
    expect(analyseQuestion('Tell me about a time you resolved a conflict.').category).toBe('behavioural')
    expect(analyseQuestion('How would you approach a situation where the data was incomplete?').category).toBe('situational')
    expect(analyseQuestion('Why do you want this role?').category).toBe('motivational')
    expect(analyseQuestion('Explain how a SQL index works.').category).toBe('technical')
    expect(analyseQuestion('Do you have any questions for us?').category).toBe('closing')
  })

  it('splits multi-part questions', () => {
    const q = analyseQuestion('What did you build at JobBridge? And how did you test it?')
    expect(q.parts).toHaveLength(2)
    const q2 = analyseQuestion('What tools did you use and why did you choose them?')
    expect(q2.parts).toHaveLength(2)
  })

  it('recognises follow-ups only with a recent previous question', () => {
    expect(analyseQuestion('And what was the outcome?', 'Tell me about a project.', 30).isFollowUp).toBe(true)
    expect(analyseQuestion('Why did you choose that?', 'What stack did you use?', 20).isFollowUp).toBe(true)
    expect(analyseQuestion('And what was the outcome?', 'Tell me about a project.', 600).isFollowUp).toBe(false)
    expect(analyseQuestion('And what was the outcome?').isFollowUp).toBe(false)
  })
})

describe('similarity', () => {
  it('is 1 for same words and low for different text', () => {
    expect(similarity('Hello, World!', 'hello world')).toBe(1)
    expect(similarity('tell me about pandas', 'what is your name')).toBeLessThan(0.2)
  })
})
