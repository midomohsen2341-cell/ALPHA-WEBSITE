'use client'

import { RotateCcw } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { whatsappLink } from '@/lib/site'

/**
 * Locale-level error boundary. Shows a localized recovery screen instead of the
 * framework's default overlay, keeps the message honest ("we could not load this
 * page") and offers a retry plus three ways on: home, the catalogue and
 * WhatsApp (the number comes from `site`, the same source the FAB uses). The
 * underlying error is logged for the server; no message, digest or stack is
 * rendered to the visitor.
 */
export default function LocaleError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('errorPage')
  const tn = useTranslations('nav')

  useEffect(() => {
    console.error('[error-boundary]', error.message)
  }, [error])

  return (
    <Container className="py-20 sm:py-28">
      <div className="mx-auto max-w-lg rounded-card border border-line bg-surface p-8 text-center shadow-card">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{t('eyebrow')}</p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink">{t('title')}</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">{t('body')}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-full bg-brand-fill px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-fill-hover"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {t('retry')}
          </button>
          <Link
            href="/"
            className="inline-flex items-center rounded-full border border-line px-5 py-3 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
          >
            {t('home')}
          </Link>
          <Link
            href="/products"
            className="inline-flex items-center rounded-full border border-line px-5 py-3 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
          >
            {tn('products')}
          </Link>
          <a
            href={whatsappLink()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-full border border-whatsapp px-5 py-3 text-sm font-semibold text-whatsapp transition hover:bg-whatsapp hover:text-white"
          >
            WhatsApp
          </a>
        </div>
      </div>
    </Container>
  )
}
