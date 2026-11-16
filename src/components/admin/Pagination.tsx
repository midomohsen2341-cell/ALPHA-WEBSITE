import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from '@/i18n/navigation'
import { cx } from '@/lib/cx'

type Props = {
  page: number
  pages: number
  total: number
  /** Current query string parameters other than `page`. */
  query: Record<string, string | undefined>
  basePath: string
  labels: { prev: string; next: string; pageInfo: string; total: string }
}

function href(basePath: string, query: Record<string, string | undefined>, page: number) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value)
  }
  if (page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `${basePath}?${qs}` : basePath
}

/**
 * Server-rendered pagination that preserves the active filters in the URL. The
 * chevrons follow the writing direction (`rtl:-scale-x-100`), so "previous"
 * points right in Arabic.
 */
export function Pagination({ page, pages, total, query, basePath, labels }: Props) {
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 pt-4 text-xs text-ink-soft" aria-label="Pagination">
      <span>
        {labels.total.replace('{total}', String(total))} · {labels.pageInfo.replace('{page}', String(page)).replace('{pages}', String(pages))}
      </span>
      <div className="flex gap-2">
        <Link
          href={href(basePath, query, Math.max(1, page - 1))}
          aria-disabled={page <= 1}
          className={cx(
            'inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 font-semibold transition',
            page <= 1 ? 'pointer-events-none opacity-40' : 'hover:border-brand/30 hover:text-brand',
          )}
        >
          <ChevronLeft className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
          {labels.prev}
        </Link>
        <Link
          href={href(basePath, query, Math.min(pages, page + 1))}
          aria-disabled={page >= pages}
          className={cx(
            'inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 font-semibold transition',
            page >= pages ? 'pointer-events-none opacity-40' : 'hover:border-brand/30 hover:text-brand',
          )}
        >
          {labels.next}
          <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      </div>
    </nav>
  )
}
