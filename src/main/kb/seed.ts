/**
 * Starter items naming the background the user told us about. They contain the
 * names only, are flagged needs_details, and cannot be verified until the user
 * fills them in, so the AI never treats them as evidence.
 */
import type { KbKind, ProfileKey } from '@shared/kb'

export const STARTER_ITEMS: { kind: KbKind; title: string; profiles: ProfileKey[]; tags?: string[] }[] = [
  { kind: 'education', title: 'MSc Data Science', profiles: ['technology', 'general'] },
  { kind: 'education', title: 'BSc Computer Science', profiles: ['technology', 'general'] },
  { kind: 'experience', title: 'Northwind Health', profiles: ['technology'] },
  { kind: 'experience', title: 'Brightlane', profiles: ['technology'] },
  { kind: 'experience', title: 'Acme Analytics', profiles: ['technology'] },
  { kind: 'experience', title: 'JobBridge', profiles: ['technology'] },
  { kind: 'experience', title: 'StudyHub', profiles: ['technology'] },
  { kind: 'leadership', title: 'Student Tech Society leadership', profiles: ['leadership', 'technology'] },
  { kind: 'experience', title: 'Healthcare experience', profiles: ['healthcare'] },
  ...['Python', 'SQL', 'Pandas', 'NumPy', 'Tableau', 'Power BI', 'Firebase', 'Google Cloud', 'Anthropic API integration', 'UX design', 'Software development', 'Application testing'].map(
    (t) => ({ kind: 'skill' as KbKind, title: t, profiles: ['technology' as ProfileKey] })
  )
]
