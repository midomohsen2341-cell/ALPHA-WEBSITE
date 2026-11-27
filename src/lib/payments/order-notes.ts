/**
 * `orders.notes` is the single free-text column the store also uses for
 * customer-visible notes, so a flag written by the Paymob webhook must never
 * replace what is already there. Every flag is one line; appending keeps the
 * history readable and lets the admin list filter on a substring.
 */

/** Longest value the admin UI and the DB column are comfortable showing. */
export const ORDER_NOTES_MAX_LENGTH = 1000

/**
 * Append `note` to `existing` on its own line.
 *
 * - an identical line is never added twice (Paymob re-delivers callbacks);
 * - blank lines and surrounding whitespace are normalised away;
 * - when the result would exceed `maxLength`, the oldest lines are dropped
 *   first, because the new flag is the one a human has to act on.
 */
export function appendOrderNote(
  existing: string | null | undefined,
  note: string,
  maxLength = ORDER_NOTES_MAX_LENGTH,
): string {
  const next = note.trim()
  const lines = (existing ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  if (!next) return lines.join('\n')
  if (lines.includes(next)) return lines.join('\n')

  lines.push(next)
  while (lines.length > 1 && lines.join('\n').length > maxLength) lines.shift()

  const joined = lines.join('\n')
  return joined.length <= maxLength ? joined : joined.slice(0, maxLength).trimEnd()
}
