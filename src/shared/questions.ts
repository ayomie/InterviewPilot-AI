/**
 * Heuristic question detection for interviewer turns. Fast and offline, so it can
 * run on every final transcript; the AI layer refines the classification later.
 */
import type { QuestionAnalysis, QuestionCategory } from './transcript'

const WH = /^(what|why|how|when|where|which|who|whom|whose)\b/i
const AUX =
  /^(can|could|would|will|do|does|did|is|are|was|were|have|has|had|should|shall|may|might|am)\s+(you|we|i|they|he|she|it|there|that|this|your)\b/i
const PROMPTS =
  /\b(tell (me|us)( a bit| a little)? about|talk (me|us) through|walk (me|us) through|describe|explain|give (me|us) an example|share an example|take (me|us) through|elaborate( on)?|expand on|outline|what would you say|i'?d like to (hear|know)|i'?m interested in|can you think of)\b/i
const FOLLOW_UP_START =
  /^(and|so|but|also|then|ok(ay)?,? (and|so)|right,? (and|so)|what about|how about|why (was|did|is|do)|how so|in what way|such as|for example|like what|can you (elaborate|expand|go deeper|say more)|could you (elaborate|expand|say more)|what happened|what was the (result|outcome|impact)|how did (that|it|you)|what did you (learn|do next)|tell me more)\b/i
const REFERENTIAL = /\b(that|this|it|those|them|there|then)\b/i
const NOT_QUESTION = /^(thank(s| you)|great|okay|ok|right|sure|perfect|lovely|brilliant|cool|good|nice|yeah|yes|no)[.!,]?$/i

const CATEGORY_RULES: [QuestionCategory, RegExp][] = [
  ['closing', /\b(any questions for (me|us)|anything (else )?you'?d like to ask|questions for us)\b/i],
  ['behavioural', /\b(a time (when|you)|an example of|describe a situation|tell me about a (time|situation|challenge|conflict|mistake|failure)|how did you (handle|deal|manage|resolve))\b/i],
  ['situational', /\b(what would you do|how would you (handle|approach|deal|respond)|imagine|suppose|if you (were|had)|hypothetically)\b/i],
  ['motivational', /\b(why (do you want|are you interested|this role|this company|us|did you apply)|what (attracts|motivates) you|where do you see yourself|career goals?)\b/i],
  ['technical', /\b(how (does|do|would you implement|would you design)|difference between|what is (a|an|the)?\s*\w+|explain (how|what|the)|algorithm|complexity|sql|python|pandas|api|database|architecture|machine learning|model|cloud|testing|debug|data (pipeline|model|cleaning)|regression|classification|deploy)\b/i],
  ['experience', /\b(your (experience|background|role|responsibilities|cv|degree|msc|bsc)|tell me about yourself|walk me through your|current role|previous role|worked (with|on))\b/i]
]

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[?.!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function isQuestionSentence(s: string): boolean {
  const t = s.replace(/^(so|and|okay|ok|right|well|now|um|uh|great|thanks|thank you)[,\s]+/i, '').trim()
  return /\?$/.test(t) || WH.test(t) || AUX.test(t) || PROMPTS.test(t)
}

export function categorise(text: string): QuestionCategory {
  for (const [cat, re] of CATEGORY_RULES) if (re.test(text)) return cat
  return 'general'
}

/**
 * Analyse one completed interviewer turn.
 * @param previousQuestion the last detected question in this interview, if any.
 * @param secondsSincePrevious time since that question ended.
 */
export function analyseQuestion(text: string, previousQuestion?: string, secondsSincePrevious = Infinity): QuestionAnalysis {
  const clean = text.trim()
  const words = clean.split(/\s+/).filter(Boolean)
  if (words.length < 2 || NOT_QUESTION.test(clean)) {
    return { isQuestion: false, confidence: 0, parts: [], isFollowUp: false, category: 'general' }
  }
  const sentences = splitSentences(clean)
  const parts = sentences.filter(isQuestionSentence)
  // A trailing prompt without punctuation ("tell me about your last project") still counts.
  const isQuestion = parts.length > 0
  let confidence = 0
  if (isQuestion) {
    confidence = 0.6
    if (parts.some((p) => p.endsWith('?'))) confidence += 0.25
    if (parts.some((p) => PROMPTS.test(p) || WH.test(p))) confidence += 0.1
    if (words.length < 4) confidence -= 0.2
    confidence = Math.max(0, Math.min(1, confidence))
  }
  // Multi-part: several question sentences, or "and/also" joining two interrogatives in one sentence.
  let finalParts = parts
  if (parts.length === 1) {
    const sub = parts[0]!.split(/,?\s+(?:and|also|as well as)\s+(?=(?:what|why|how|when|where|which|who|can|could|would|do|did|is|are)\b)/i)
    if (sub.length > 1) finalParts = sub.map((s) => s.trim())
  }
  const isFollowUp =
    isQuestion &&
    !!previousQuestion &&
    secondsSincePrevious < 180 &&
    (FOLLOW_UP_START.test(clean) || (words.length <= 10 && REFERENTIAL.test(clean)))
  return {
    isQuestion,
    confidence,
    parts: isQuestion ? finalParts : [],
    isFollowUp,
    category: isQuestion ? categorise(clean) : 'general'
  }
}

/** Normalised text for duplicate detection. */
export function normaliseForCompare(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim()
}

/**
 * Dice coefficient over character bigrams of the normalised text with spaces
 * removed, 0..1. Robust to ASR splitting words differently ("Brightlane" vs
 * "bright lane").
 */
function bigrams(t: string) {
  const s = normaliseForCompare(t).replace(/ /g, '')
  const m = new Map<string, number>()
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    m.set(g, (m.get(g) ?? 0) + 1)
  }
  return { m, n: Math.max(0, s.length - 1) }
}

/**
 * Share of `part`'s bigrams that also occur in `whole`, 0..1. Detects a fragment of a
 * sentence (e.g. the mic hearing half of the interviewer's question). Fragments under
 * 12 characters return 0 so short replies like "yes, exactly" are never discarded.
 */
export function containment(part: string, whole: string): number {
  const P = bigrams(part)
  if (P.n < 12) return 0
  const W = bigrams(whole)
  let inter = 0
  for (const [g, c] of P.m) inter += Math.min(c, W.m.get(g) ?? 0)
  return inter / P.n
}

/**
 * Share of `part`'s word trigrams that appear in `whole`, 0..1. Unlike character bigrams
 * this does not drift towards 1 against a long text. Under 4 trigrams (about 6 words)
 * returns 0, so short phrases are never matched.
 */
export function wordContainment(part: string, whole: string): number {
  const tri = (t: string) => {
    const w = normaliseForCompare(t).split(' ').filter(Boolean)
    const out: string[] = []
    for (let i = 0; i + 2 < w.length; i++) out.push(`${w[i]} ${w[i + 1]} ${w[i + 2]}`)
    return out
  }
  const P = tri(part)
  if (P.length < 4) return 0
  const W = new Set(tri(whole))
  return P.filter((g) => W.has(g)).length / P.length
}

export function similarity(a: string, b: string): number {
  const grams = (t: string) => {
    const s = normaliseForCompare(t).replace(/ /g, '')
    const m = new Map<string, number>()
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2)
      m.set(g, (m.get(g) ?? 0) + 1)
    }
    return { m, n: Math.max(0, s.length - 1) }
  }
  const A = grams(a)
  const B = grams(b)
  if (A.n === 0 && B.n === 0) return normaliseForCompare(a) === normaliseForCompare(b) ? 1 : 0
  let inter = 0
  for (const [g, c] of A.m) inter += Math.min(c, B.m.get(g) ?? 0)
  return (2 * inter) / (A.n + B.n)
}
