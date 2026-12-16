/** Knowledge base types and validation, shared by main and renderer. */
import { z } from 'zod'

export const KB_KINDS = [
  'employment',
  'education',
  'qualification',
  'skill',
  'achievement',
  'project',
  'leadership',
  'prepared_answer',
  'star_example',
  'evidence',
  'employer_research',
  'experience' // unclassified starter item: user must set the real kind
] as const
export type KbKind = (typeof KB_KINDS)[number]

export const KB_KIND_LABELS: Record<KbKind, string> = {
  employment: 'Employment',
  education: 'Education',
  qualification: 'Qualification',
  skill: 'Technical skill',
  achievement: 'Achievement',
  project: 'Project',
  leadership: 'Leadership',
  prepared_answer: 'Prepared answer',
  star_example: 'STAR example',
  evidence: 'Professional evidence',
  employer_research: 'Employer research',
  experience: 'Unclassified'
}

export const PROFILES = ['technology', 'healthcare', 'leadership', 'general'] as const
export type ProfileKey = (typeof PROFILES)[number]
export const PROFILE_LABELS: Record<ProfileKey, string> = {
  technology: 'Technology',
  healthcare: 'Healthcare',
  leadership: 'Leadership',
  general: 'General professional'
}

/** practical = done it for real; theoretical = studied/knows about it. */
export const ExperienceType = z.enum(['practical', 'theoretical', 'unspecified'])
export type ExperienceType = z.infer<typeof ExperienceType>
export const KbStatus = z.enum(['pending', 'verified', 'rejected'])
export type KbStatus = z.infer<typeof KbStatus>

export const StarSchema = z.object({
  situation: z.string().max(4000).default(''),
  task: z.string().max(4000).default(''),
  action: z.string().max(4000).default(''),
  result: z.string().max(4000).default('')
})

export const ExtraSchema = z.object({
  /** Projects: what the user did. */
  responsibilities: z.array(z.string().max(500)).max(30).default([]),
  /** Projects: outcomes the user can evidence. */
  outcomes: z.array(z.string().max(500)).max(30).default([]),
  links: z.array(z.object({ label: z.string().max(80), url: z.string().url().max(500).refine((u) => /^https:\/\//.test(u), 'Use an https:// link') })).max(10).default([]),
  /** Projects: free category used for filtering, e.g. Software, Data, UX. */
  category: z.string().max(40).default(''),
  /** Prepared answers / STAR: the question it answers. */
  question: z.string().max(1000).default('')
})
export type Extra = z.output<typeof ExtraSchema>

export const KbItemInput = z.object({
  kind: z.enum(KB_KINDS),
  title: z.string().trim().min(1).max(300),
  organisation: z.string().max(300).default(''),
  role: z.string().max(300).default(''),
  startDate: z.string().max(40).default(''),
  endDate: z.string().max(40).default(''),
  body: z.string().max(20000).default(''),
  star: StarSchema.nullable().default(null),
  tags: z.array(z.string().max(60)).max(40).default([]),
  experienceType: ExperienceType.default('unspecified'),
  profiles: z.array(z.enum(PROFILES)).max(4).default(['general']),
  jobProfileId: z.number().int().positive().nullable().default(null),
  extra: ExtraSchema.default({ responsibilities: [], outcomes: [], links: [], category: '', question: '' })
})
export type KbItemInput = z.input<typeof KbItemInput>
export type KbItemData = z.output<typeof KbItemInput>

export interface KbItem extends KbItemData {
  id: number
  status: KbStatus
  sourceDocumentId: number | null
  /** Seeded starter item that still needs the user's own details. */
  needsDetails: boolean
  createdAt: string
  updatedAt: string
}

export const DOC_KINDS = ['cv', 'job_description', 'person_spec', 'evidence', 'other'] as const
export type DocKind = (typeof DOC_KINDS)[number]

export interface KbDocument {
  id: number
  fileName: string
  mimeType: string
  kind: DocKind
  sizeBytes: number
  sha256: string
  textLength: number
  isPrimary: boolean
  createdAt: string
}

export const JobProfileInput = z.object({
  company: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(200),
  sector: z.enum(PROFILES).default('technology'),
  description: z.string().max(40000).default(''),
  personSpec: z.string().max(40000).default(''),
  employerResearch: z.string().max(40000).default(''),
  notes: z.string().max(20000).default(''),
  interviewDate: z.string().max(40).default(''),
  stage: z.string().max(80).default(''),
  location: z.string().max(120).default(''),
  band: z.string().max(80).default(''),
  deadline: z.string().max(40).default(''),
  status: z.enum(['draft', 'preparing', 'applied', 'interviewing', 'offer', 'closed']).default('preparing')
})
export type JobProfileInput = z.input<typeof JobProfileInput>
export interface JobProfile extends z.output<typeof JobProfileInput> {
  id: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface RetrievedEvidence {
  id: number
  kind: KbKind
  title: string
  organisation: string
  role: string
  dates: string
  experienceType: ExperienceType
  text: string
  score: number
}

export interface JobMatch {
  /** Requirement keywords found in the job text. */
  keywords: string[]
  /** Keywords covered by verified evidence. */
  covered: { keyword: string; items: string[] }[]
  /** Keywords with no verified evidence. */
  gaps: string[]
  /** covered / keywords, 0..100, or null when the job has no recognisable keywords. */
  coveragePct: number | null
}
