'use client'

import { useLocale, useTranslations } from 'next-intl'
import { Search } from 'lucide-react'
import { Logo } from '@/components/brand/Logo'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { categories } from '@/data/categories'
import { pick } from '@/lib/catalog'

/**
 * 404 page.
 *
 * Client component so it can translate without the route params (Next renders
 * not-found outside the page's own params). It offers three ways out — a real
 * search that submits to the listing's `q` filter, the main categories, and
 * WhatsApp — plus the two links a lost visitor usually wants. The HTTP status is
 * 404, set by `notFound()` in the routes and by the catch-all segment.
 */
export default function NotFound() {
  const t = useTranslations('notFound')
  const tn = useTranslations('nav')
  const th = useTranslations('header')
  const locale = useLocale()

  return (
    <Container className="py-20 sm:py-28">
      <div className="mx-auto flex max-w-lg flex-col items-center text-center">
        <Logo variant="stacked" fit="width" className="w-[200px]" href={null} />
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-brand">404</p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('title')}</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">{t('body')}</p>

        <form action={`/${locale}/products`} method="get" role="search" className="mt-8 w-full">
          <label htmlFor="not-found-search" className="sr-only">
            {th('search')}
          </label>
          <div className="flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 focus-within:border-brand">
            <Search className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <input
              id="not-found-search"
              name="q"
              type="search"
              placeholder={th('searchPlaceholder')}
              className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-ink outline-none placeholder:text-ink-muted"
            />
            <button
              type="submit"
              className="rounded-full bg-brand-fill px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-fill-hover"
            >
              {th('search')}
            </button>
          </div>
        </form>

        <div className="mt-6 w-full">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">{tn('categories')}</p>
          <ul className="mt-3 flex flex-wrap justify-center gap-2">
            {categories.slice(0, 6).map((category) => (
              <li key={category.slug}>
                <Link
                  href={`/products?category=${category.slug}`}
                  className="inline-flex rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink-soft transition hover:border-brand/40 hover:bg-brand-tint hover:text-brand"
                >
                  {pick(category.name, locale)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center rounded-full bg-brand-fill px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-fill-hover"
          >
            {t('home')}
          </Link>
          <Link
            href="/products"
            className="inline-flex items-center rounded-full border border-line px-6 py-3 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
          >
            {tn('products')}
          </Link>
          <a
            href={`https://wa.me/201203361381?text=${encodeURIComponent(locale === 'ar' ? 'مرحبًا، محتاج مساعدة' : 'Hello, I need help')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-full border border-whatsapp px-6 py-3 text-sm font-semibold text-whatsapp transition hover:bg-whatsapp hover:text-white"
          >
            WhatsApp
          </a>
        </div>
      </div>
    </Container>
  )
}
