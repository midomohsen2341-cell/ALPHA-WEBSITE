/**
 * Table-of-contents builder for legal pages.
 *
 * `sanitize-html` deliberately strips attributes, so heading ids cannot come
 * from the markdown renderer. Instead the sanitized HTML is post-processed here:
 * every `<h2>`/`<h3>` gets a stable, unique id derived from its text, and the
 * same ids are returned as TOC entries so the anchors always resolve.
 */

export type TocItem = { id: string; text: string; level: 2 | 3 }

export type TocResult = { html: string; items: TocItem[] }

const HEADING_RE = /<h([23])>([\s\S]*?)<\/h\1>/g

/** Visible text of a heading fragment: tags removed, basic entities decoded. */
export function headingText(fragment: string): string {
  return fragment
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * URL-safe id that keeps Arabic (and other letters) readable instead of
 * producing an empty anchor for non-Latin headings.
 */
export function slugifyHeading(text: string): string {
  const slug = headingText(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'section'
}

/** Adds `id` attributes to h2/h3 and collects the TOC, deduping repeated ids. */
export function buildToc(html: string): TocResult {
  if (!html) return { html: '', items: [] }

  const items: TocItem[] = []
  const used = new Map<string, number>()

  const withIds = html.replace(HEADING_RE, (match, level: string, inner: string) => {
    const text = headingText(inner)
    if (!text) return match
    const base = slugifyHeading(text)
    const seen = used.get(base) ?? 0
    used.set(base, seen + 1)
    const id = seen === 0 ? base : `${base}-${seen + 1}`
    items.push({ id, text, level: level === '3' ? 3 : 2 })
    return `<h${level} id="${id}">${inner}</h${level}>`
  })

  return { html: withIds, items }
}
