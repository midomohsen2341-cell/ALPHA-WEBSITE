/**
 * Pure helpers for the product form: the save intent ("Save as draft" /
 * "Save and publish") and the mapping of Zod issues to per-field messages.
 *
 * Kept out of `queries.ts`/`actions.ts` because the form is a client component:
 * this module must stay free of `server-only` imports.
 */

/** Mirrors `PRODUCT_STATUSES` in `queries.ts` for client use. */
export const PRODUCT_STATUSES_CLIENT = ['draft', 'published', 'archived'] as const

export type SaveIntent = 'draft' | 'publish'

/** Reads the submit button's `intent` value, ignoring anything unexpected. */
export function parseIntent(value: unknown): SaveIntent | null {
  return value === 'draft' || value === 'publish' ? value : null
}

/**
 * The button wins over the status select: "Save as draft" always stores
 * `draft`, "Save and publish" always stores `published`. Without an intent
 * (a plain submit) the selected status is kept, defaulting to `draft`.
 */
export function resolveStatus(intent: unknown, selected: string): string {
  const parsed = parseIntent(intent)
  if (parsed === 'draft') return 'draft'
  if (parsed === 'publish') return 'published'
  const value = (selected ?? '').trim()
  return (PRODUCT_STATUSES_CLIENT as readonly string[]).includes(value) ? value : 'draft'
}

/** Add `path`/`code`/`message` on the subset of a Zod issue this module needs. */
export type IssueLike = {
  path: readonly PropertyKey[]
  code: string
  message?: string
  origin?: string
}

const PASSTHROUGH = new Set(['slug'])

/**
 * Turns a Zod issue into a small message code that exists in
 * `admin.products.fieldErrors.*`. Our own schema messages (for example the
 * `slug` regex) are passed through unchanged.
 */
export function toFieldCode(issue: IssueLike): string {
  const message = String(issue.message ?? '')
  if (PASSTHROUGH.has(message)) return message
  switch (issue.code) {
    case 'invalid_type':
      return 'required'
    case 'too_small':
      return issue.origin === 'string' ? 'required' : 'outOfRange'
    case 'too_big':
      return issue.origin === 'string' ? 'tooLong' : 'outOfRange'
    case 'invalid_format':
    case 'invalid_string':
      return 'format'
    default:
      return 'invalid'
  }
}

export type ProductFieldErrors = Record<string, string>

/**
 * Maps a failed parse to `{ formFieldName: messageCode }`, keeping the first
 * issue per field so a single input never shows two messages.
 */
export function collectFieldErrors(issues: IssueLike[]): ProductFieldErrors {
  const errors: ProductFieldErrors = {}
  for (const issue of issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : ''
    if (!field || errors[field]) continue
    const code = toFieldCode(issue)
    // An empty select submits `''`, which Zod reports as a uuid format issue.
    errors[field] =
      field === 'categoryId' && (code === 'required' || code === 'format') ? 'categoryRequired' : code
  }
  return errors
}
