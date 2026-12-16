import { describe, expect, it } from 'vitest'
import { wordContainment } from '../src/shared/questions'

const answer =
  "I'm an AI application developer at Northwind Health, where I build cloud hosted web applications and integrate AI into products. Before that I worked as a UX designer and as a data analyst using Python, SQL, Tableau and Power BI."

describe('candidate reading a suggested answer', () => {
  it('matches a fragment of the answer read aloud, even with recognition errors', () => {
    expect(wordContainment("I'm an AI application developer at Northwind Health, where I build cloud hosted web apps", answer)).toBeGreaterThanOrEqual(0.5)
    expect(wordContainment('and as a data analyst using Python, SQL, Tableau, and Power BI.', answer)).toBeGreaterThanOrEqual(0.5)
  })

  it('does not match a real interviewer question or short phrases', () => {
    expect(wordContainment('Tell us about yourself, your professional background, and why you are interested in this role', answer)).toBeLessThan(0.5)
    expect(wordContainment('Thank you very much.', answer)).toBe(0)
    expect(wordContainment('Can you tell me more about your time at Northwind Health?', answer)).toBeLessThan(0.5)
  })
})
