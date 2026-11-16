import { marked } from 'marked'
import sanitizeHtml from 'sanitize-html'
import { cx } from '@/lib/cx'

/**
 * Blog body renderer.
 *
 * Markdown is parsed with `marked` and then sanitized with `sanitize-html`
 * against an allow-list: only paragraph/list/heading/emphasis/link/code tags
 * survive, no attributes except links and no non-http(s)/mailto schemes. Raw
 * HTML in a post is therefore escaped or dropped, never executed, and the
 * result is the only thing passed to `dangerouslySetInnerHTML`.
 */
const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'p',
    'br',
    'hr',
    'h2',
    'h3',
    'h4',
    'strong',
    'em',
    'del',
    'ul',
    'ol',
    'li',
    'blockquote',
    'code',
    'pre',
    'a',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'rel'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        rel: 'noopener noreferrer',
      },
    }),
  },
  disallowedTagsMode: 'discard',
}

export function renderMarkdown(markdown: string): string {
  if (!markdown?.trim()) return ''
  const html = marked.parse(markdown, { async: false, gfm: true, breaks: false }) as string
  return sanitizeHtml(html, SANITIZE_OPTIONS)
}

/**
 * Body typography shared by the blog and the legal pages, so a rendered
 * markdown body looks identical in both places.
 */
export const bodyClassName = cx(
  'text-[15px] leading-8 text-ink-soft',
  '[&_p]:mt-5 [&_p]:leading-8',
  '[&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-ink',
  '[&_h3]:mt-8 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-ink',
  '[&_h4]:mt-6 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:text-ink',
  '[&_ul]:mt-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:ps-6',
  '[&_ol]:mt-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:ps-6',
  '[&_li]:leading-7',
  '[&_strong]:font-semibold [&_strong]:text-ink',
  '[&_a]:font-medium [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-brand-dark',
  '[&_blockquote]:mt-6 [&_blockquote]:border-s-2 [&_blockquote]:border-brand/30 [&_blockquote]:ps-5 [&_blockquote]:text-ink-soft/90',
  '[&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[13px] [&_code]:text-ink',
  '[&_pre]:mt-6 [&_pre]:overflow-x-auto [&_pre]:rounded-card [&_pre]:bg-muted [&_pre]:p-4 [&_pre]:text-[13px] [&_pre]:leading-6',
  '[&_hr]:my-10 [&_hr]:border-line',
)

export function PostBody({ markdown, className }: { markdown: string; className?: string }) {
  const html = renderMarkdown(markdown)
  if (!html) return null
  return <div className={cx(bodyClassName, className)} dangerouslySetInnerHTML={{ __html: html }} />
}
