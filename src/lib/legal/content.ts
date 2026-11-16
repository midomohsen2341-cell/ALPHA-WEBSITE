/**
 * Legal page content resolution.
 *
 * POLICY: every page published under /privacy-policy, /terms-of-service,
 * /shipping-policy, /refund-policy and /warranty-terms must be true, reviewed
 * text. Anything that still looks like seed scaffolding is replaced with the
 * curated draft kept in `messages/*.json` — placeholder copy is never rendered
 * to a visitor, and no figure is invented.
 *
 * This text must be reviewed by a lawyer before go-live.
 */
import { localizedField } from '@/lib/blog/utils'

/** Case-insensitive markers that mean "not real content yet". */
export const PLACEHOLDER_MARKERS = [
  'placeholder',
  'seed text',
  'lorem ipsum',
  'نص مؤقت',
  'محتوى تجريبي',
  'محتوى مؤقت',
  'todo',
  'tbd',
] as const

export type LegalSectionDraft = { heading: string; body: string }

export type LegalDraft = {
  title: string
  description: string
  sections: LegalSectionDraft[]
}

/** The `pages` columns this renderer actually reads. */
export type LegalRow = {
  slug: string
  title: unknown
  body: unknown
  updated_at: string | null
}

export type LegalSource = 'db' | 'fallback'

export type ResolvedLegalPage = {
  title: string
  description: string
  /** Markdown source, rendered with the blog renderer (marked + sanitize-html). */
  markdown: string
  source: LegalSource
  /** ISO timestamp of the `pages` row, or null when no row exists. */
  updatedAt: string | null
}

/** True when any string inside `value` still contains seed/placeholder text. */
export function hasPlaceholderText(value: unknown): boolean {
  if (value == null) return false
  if (typeof value === 'string') {
    const lowered = value.toLowerCase()
    return PLACEHOLDER_MARKERS.some((marker) => lowered.includes(marker))
  }
  if (Array.isArray(value)) return value.some((entry) => hasPlaceholderText(entry))
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((entry) => hasPlaceholderText(entry))
  }
  return false
}

/** Message payload -> draft, tolerating a missing or malformed translation. */
export function coerceDraft(raw: unknown): LegalDraft {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const title = typeof record.title === 'string' ? record.title : ''
  const description = typeof record.description === 'string' ? record.description : ''
  const list = Array.isArray(record.sections) ? record.sections : []
  const sections = list
    .map((entry) => {
      const section = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {}
      return {
        heading: typeof section.heading === 'string' ? section.heading : '',
        body: typeof section.body === 'string' ? section.body : '',
      }
    })
    .filter((section) => section.heading.trim() || section.body.trim())
  return { title, description, sections }
}

/** Draft sections (from messages) as the same markdown shape as the database. */
export function draftToMarkdown(draft: LegalDraft): string {
  return sectionsToMarkdown(
    draft.sections.map((section) => ({ heading: section.heading, body: section.body })),
  )
}

function sectionsToMarkdown(sections: { heading: string; body: string }[]): string {
  return sections
    .map((section) => {
      const heading = section.heading.trim()
      const body = section.body.trim()
      if (!heading) return body
      // The database stores plain paragraphs; blank lines keep them as separate
      // paragraphs once marked parses them.
      return `## ${heading}\n\n${body}`
    })
    .filter(Boolean)
    .join('\n\n')
}

type RawSection = { heading?: unknown; body?: unknown }

/**
 * Database body -> markdown, or null when the row cannot be trusted.
 *
 * Real shape (verified against the live table):
 *   { description: { en, ar }, sections: [{ heading: { en, ar }, body: { en, ar } }] }
 * `pages` has no `description` column, so the summary lives inside `body`.
 */
export function rowToLegal(rows: LegalRow | null, locale: string): Omit<ResolvedLegalPage, 'updatedAt' | 'source'> | null {
  if (!rows) return null
  const body = rows.body as Record<string, unknown> | null
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null

  const rawSections = Array.isArray(body.sections) ? (body.sections as RawSection[]) : null
  if (!rawSections || rawSections.length === 0) return null

  const sections = rawSections
    .map((section) => ({
      heading: localizedField(section?.heading, locale).trim(),
      body: localizedField(section?.body, locale).trim(),
    }))
    .filter((section) => section.heading.length > 0 || section.body.length > 0)

  if (sections.length === 0) return null

  const markdown = sectionsToMarkdown(sections)
  if (!markdown.trim()) return null

  const title = localizedField(rows.title, locale).trim()
  const description = localizedField(body.description, locale).trim()

  return { title, description, markdown }
}

/**
 * Chooses database content when it exists and is real, and the curated draft
 * otherwise. `updatedAt` is reported whenever a row exists, because that is the
 * row's real timestamp — the page never shows an invented date.
 */
export function resolveLegalPage(input: {
  row: LegalRow | null
  draft: LegalDraft
  locale: string
}): ResolvedLegalPage {
  const { row, draft, locale } = input
  const fromDb = row && !hasPlaceholderText(row.body) ? rowToLegal(row, locale) : null

  if (row && fromDb && fromDb.markdown) {
    return {
      title: fromDb.title || draft.title,
      description: fromDb.description || draft.description,
      markdown: fromDb.markdown,
      source: 'db',
      updatedAt: row.updated_at ?? null,
    }
  }

  return {
    title: draft.title,
    description: draft.description,
    markdown: draftToMarkdown(draft),
    source: 'fallback',
    updatedAt: row?.updated_at ?? null,
  }
}
