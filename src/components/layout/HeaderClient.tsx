'use client'

import {
  ArrowRight,
  ChevronDown,
  Heart,
  Menu,
  MessageCircle,
  Phone,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { CategoryIcon } from '@/components/brand/CategoryIcon'
import { Logo } from '@/components/brand/Logo'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { formatPrice, pick, type CategorySlug, type LocalizedText } from '@/lib/catalog'
import { useCart } from '@/components/cart/CartProvider'
import { cx } from '@/lib/cx'
import type { SearchItem } from '@/lib/data'
import { site, whatsappLink } from '@/lib/site'
import { LanguageSwitcher } from './LanguageSwitcher'

type NavCategory = { slug: CategorySlug; name: LocalizedText }
type Panel = 'cart' | 'wishlist' | 'account' | null

const navItems = [
  { key: 'offers', href: '/offers' },
  { key: 'blog', href: '/blog' },
  { key: 'downloads', href: '/downloads' },
  { key: 'about', href: '/about' },
  { key: 'support', href: '/support' },
  { key: 'contact', href: '/contact' },
] as const

const iconButton =
  'relative grid size-9 place-items-center rounded-full border border-line text-ink-soft transition hover:border-brand/30 hover:text-brand'

export function HeaderClient({
  categories,
  searchItems,
}: {
  categories: NavCategory[]
  searchItems: SearchItem[]
}) {
  const t = useTranslations('nav')
  const th = useTranslations('header')
  const ta = useTranslations('actions')
  const locale = useLocale()
  const { items: cartItems, count: cartCount, subtotal: cartSubtotal } = useCart()

  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [panel, setPanel] = useState<Panel>(null)
  const searchInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Focus the field when the search layer opens; no state updates here.
  useEffect(() => {
    if (searchOpen) searchInput.current?.focus()
  }, [searchOpen])

  const closeAll = () => {
    setMenuOpen(false)
    setPanel(null)
  }

  const normalized = query.trim().toLowerCase()
  const results = normalized
    ? searchItems
        .filter(
          (item) =>
            item.name.en.toLowerCase().includes(normalized) ||
            item.name.ar.includes(query.trim()) ||
            item.categoryName.en.toLowerCase().includes(normalized) ||
            item.categoryName.ar.includes(query.trim()),
        )
        .slice(0, 8)
    : []

  const panelCopy = {
    cart: { title: th('cartTitle'), body: th('cartEmpty') },
    wishlist: { title: th('wishlistTitle'), body: th('wishlistEmpty') },
    account: { title: th('accountTitle'), body: th('accountNote') },
  }

  return (
    <header
      className={cx(
        'sticky top-0 z-40 border-b transition-colors duration-300',
        scrolled || menuOpen
          ? 'border-line bg-white/95 backdrop-blur-md'
          : 'border-line/70 bg-white/85 backdrop-blur',
      )}
    >
      <Container className="flex h-16 items-center gap-3 lg:h-[4.5rem]">
        <Logo />

        <nav aria-label={t('main')} className="ms-4 hidden items-center gap-0.5 lg:flex">
          <div className="group relative">
            <Link
              href="/categories"
              className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-ink-soft transition group-hover:bg-brand-tint group-hover:text-brand group-focus-within:bg-brand-tint group-focus-within:text-brand"
            >
              {t('products')}
              <ChevronDown className="size-3.5 transition group-hover:rotate-180" aria-hidden="true" />
            </Link>

            <div className="invisible absolute start-0 top-full z-50 w-[32rem] rounded-card border border-line bg-white p-3 opacity-0 shadow-soft transition-all duration-200 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
              <ul className="grid grid-cols-2 gap-1">
                {categories.map((category) => (
                  <li key={category.slug}>
                    <Link
                      href={`/categories/${category.slug}`}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-ink-soft transition hover:bg-brand-tint hover:text-brand"
                    >
                      <CategoryIcon slug={category.slug} className="size-4 text-brand" />
                      {pick(category.name, locale)}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-1 border-t border-line pt-1">
                <Link
                  href="/categories"
                  className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold text-brand transition hover:bg-brand-tint"
                >
                  {ta('allCategories')}
                  <ArrowRight className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          {navItems.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className="rounded-full px-3 py-2 text-sm font-medium text-ink-soft transition hover:bg-brand-tint hover:text-brand"
            >
              {t(item.key)}
            </Link>
          ))}
        </nav>

        <div className="ms-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSearchOpen(true)
              setMenuOpen(false)
            }}
            aria-label={th('search')}
            className={iconButton}
          >
            <Search className="size-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setPanel('wishlist')}
            aria-label={th('wishlist')}
            className={cx(iconButton, 'hidden sm:grid')}
          >
            <Heart className="size-[18px]" aria-hidden="true" />
            <span className="absolute -top-1 -end-1 grid size-4 place-items-center rounded-full bg-brand text-[9px] font-bold text-white">
              0
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPanel('cart')}
            aria-label={th('cart')}
            className={iconButton}
          >
            <ShoppingBag className="size-[18px]" aria-hidden="true" />
            <span className="absolute -top-1 -end-1 grid size-4 place-items-center rounded-full bg-brand text-[9px] font-bold text-white">
              {cartCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPanel('account')}
            aria-label={th('account')}
            className={cx(iconButton, 'hidden md:grid')}
          >
            <UserRound className="size-[18px]" aria-hidden="true" />
          </button>

          <LanguageSwitcher onSwitch={closeAll} />

          <button
            type="button"
            onClick={() => setMenuOpen((value) => !value)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? t('closeMenu') : t('openMenu')}
            className="grid size-9 place-items-center rounded-full border border-line text-ink lg:hidden"
          >
            {menuOpen ? (
              <X className="size-5" aria-hidden="true" />
            ) : (
              <Menu className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </Container>

      {menuOpen ? (
        <div
          id="mobile-nav"
          className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-line bg-white lg:hidden"
        >
          <Container className="flex flex-col gap-1 py-4">
            <details className="group rounded-xl border border-line/70">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-ink">
                {t('products')}
                <ChevronDown
                  className="size-4 text-ink-soft transition group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <ul className="grid gap-0.5 px-2 pb-3">
                {categories.map((category) => (
                  <li key={category.slug}>
                    <Link
                      href={`/categories/${category.slug}`}
                      onClick={closeAll}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-soft transition hover:bg-brand-tint hover:text-brand"
                    >
                      <CategoryIcon slug={category.slug} className="size-4 text-brand" />
                      {pick(category.name, locale)}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>

            {navItems.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                onClick={closeAll}
                className="rounded-xl px-4 py-3 text-sm font-medium text-ink-soft transition hover:bg-brand-tint hover:text-brand"
              >
                {t(item.key)}
              </Link>
            ))}

            <div className="mt-2 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPanel('wishlist')
                  setMenuOpen(false)
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-line px-2 py-2.5 text-[11px] font-semibold text-ink-soft"
              >
                <Heart className="size-3.5" aria-hidden="true" />
                {th('wishlist')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanel('cart')
                  setMenuOpen(false)
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-line px-2 py-2.5 text-[11px] font-semibold text-ink-soft"
              >
                <ShoppingBag className="size-3.5" aria-hidden="true" />
                {th('cart')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPanel('account')
                  setMenuOpen(false)
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-full border border-line px-2 py-2.5 text-[11px] font-semibold text-ink-soft"
              >
                <UserRound className="size-3.5" aria-hidden="true" />
                {th('account')}
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <a
                href={site.phoneHref}
                onClick={closeAll}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-line px-4 py-3 text-xs font-semibold text-ink"
              >
                <Phone className="size-4" aria-hidden="true" />
                <span dir="ltr">{site.phone}</span>
              </a>
              <a
                href={whatsappLink()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={closeAll}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand px-4 py-3 text-xs font-semibold text-white"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {ta('whatsapp')}
              </a>
            </div>
          </Container>
        </div>
      ) : null}

      {searchOpen ? (
        <div
          className="fixed inset-0 z-50"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setSearchOpen(false)
          }}
        >
          <button
            type="button"
            aria-label={th('close')}
            onClick={() => setSearchOpen(false)}
            className="absolute inset-0 cursor-default bg-ink/40 backdrop-blur-sm"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={th('searchTitle')}
            className="relative mx-auto mt-20 w-[min(92vw,42rem)] overflow-hidden rounded-card bg-white shadow-soft"
          >
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <Search className="size-5 shrink-0 text-brand" aria-hidden="true" />
              <input
                ref={searchInput}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={th('searchPlaceholder')}
                aria-label={th('searchTitle')}
                className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/60"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label={th('close')}
                className="grid size-8 place-items-center rounded-full border border-line text-ink-soft"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-4">
              {normalized ? (
                results.length > 0 ? (
                  <>
                    <p className="px-1 pb-2 text-[11px] font-medium uppercase tracking-wide text-ink-soft/70">
                      {th('results', { count: results.length })}
                    </p>
                    <ul className="space-y-1">
                      {results.map((item) => (
                        <li key={item.slug}>
                          <Link
                            href={`/categories/${item.categorySlug}`}
                            onClick={() => setSearchOpen(false)}
                            className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition hover:bg-brand-tint"
                          >
                            <span className="text-sm font-medium text-ink">
                              {pick(item.name, locale)}
                            </span>
                            <span className="text-[11px] text-ink-soft">
                              {pick(item.categoryName, locale)}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="px-1 py-6 text-center text-sm text-ink-soft">{th('searchEmpty')}</p>
                )
              ) : (
                <>
                  <p className="px-1 pb-2 text-sm text-ink-soft">{th('searchHint')}</p>
                  <ul className="flex flex-wrap gap-1.5 px-1">
                    {categories.map((category) => (
                      <li key={category.slug}>
                        <Link
                          href={`/categories/${category.slug}`}
                          onClick={() => setSearchOpen(false)}
                          className="inline-block rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-ink-soft transition hover:bg-brand-tint hover:text-brand"
                        >
                          {pick(category.name, locale)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {panel ? (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label={th('close')}
            onClick={() => setPanel(null)}
            className="absolute inset-0 cursor-default bg-ink/40 backdrop-blur-sm"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={panelCopy[panel].title}
            className="absolute inset-y-0 end-0 flex w-[min(90vw,23rem)] flex-col bg-white p-6 shadow-soft"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold text-ink">{panelCopy[panel].title}</h2>
              <button
                type="button"
                onClick={() => setPanel(null)}
                aria-label={th('close')}
                className="grid size-9 place-items-center rounded-full border border-line text-ink-soft"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {panel === 'cart' ? (
              cartItems.length ? (
                <>
                  <ul className="mt-4 max-h-72 space-y-2 overflow-auto text-sm">
                    {cartItems.slice(0, 6).map((it) => (
                      <li key={it.slug} className="flex justify-between gap-3"><span className="line-clamp-1 text-ink">{pick(it.name, locale)}</span><span className="shrink-0 text-ink-soft">×{it.quantity}</span></li>
                    ))}
                  </ul>
                  <p className="mt-3 text-sm font-semibold text-ink">{th('cartTotal')}: {formatPrice(cartSubtotal, locale)}</p>
                  <div className="mt-4 grid gap-2">
                    <Link href="/cart" onClick={()=>setPanel(null)} className="inline-flex items-center justify-center rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-ink hover:border-brand/30">{th('viewCart')}</Link>
                    <Link href="/checkout" onClick={()=>setPanel(null)} className="inline-flex items-center justify-center rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">{th('checkout')}</Link>
                  </div>
                </>
              ) : <p className="mt-4 text-sm leading-relaxed text-ink-soft">{th('cartEmpty')}</p>
            ) : <p className="mt-4 text-sm leading-relaxed text-ink-soft">{panelCopy[panel].body}</p>}

            {panel !== 'cart' ? (
            <a
              href={whatsappLink()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setPanel(null)}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              {ta('whatsapp')}
            </a>
            ) : null}

            <div className="mt-auto border-t border-line pt-4 text-xs text-ink-soft">
              <a href={site.phoneHref} dir="ltr" className="font-medium transition hover:text-brand">
                {site.phone}
              </a>
            </div>
          </aside>
        </div>
      ) : null}
    </header>
  )
}
