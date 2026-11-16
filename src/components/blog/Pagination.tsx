import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'

type Props = {
  page: number
  totalPages: number
}

function hrefFor(page: number): string {
  return page <= 1 ? '/blog' : `/blog?page=${page}`
}

/** Previous/next links with the current page count; hidden when there is one page. */
export async function BlogPagination({ page, totalPages }: Props) {
  const t = await getTranslations('blog')
  if (totalPages <= 1) return null

  const hasPrev = page > 1
  const hasNext = page < totalPages

  return (
    <nav aria-label={t('pagination')} className="mt-12 flex items-center justify-between gap-4">
      {hasPrev ? (
        <Link
          href={hrefFor(page - 1)}
          rel="prev"
          className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2.5 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
        >
          <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          {t('previousPage')}
        </Link>
      ) : (
        <span aria-hidden="true" />
      )}

      <p className="text-xs font-medium text-ink-soft">{t('pageOf', { page, total: totalPages })}</p>

      {hasNext ? (
        <Link
          href={hrefFor(page + 1)}
          rel="next"
          className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2.5 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
        >
          {t('nextPage')}
          <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      ) : (
        <span aria-hidden="true" />
      )}
    </nav>
  )
}
