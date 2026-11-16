'use client'

import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@/i18n/navigation'
import { useCart } from '@/components/cart/CartProvider'
import { effectiveUnitPrice } from '@/lib/commerce/types'
import { formatPrice, pick } from '@/lib/catalog'
import { cx } from '@/lib/cx'
import { normalizeImageSrc } from '@/lib/images'

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

export type CartDrawerProps = {
  open: boolean
  onClose: () => void
  /** Free-shipping threshold in EGP, resolved on the server from settings. */
  freeShippingThreshold: number
  /** The header cart button, so focus can return to it on close. */
  returnFocusRef?: RefObject<HTMLElement | null>
}

/**
 * Modal behaviour: body scroll lock, Escape to close, Tab focus trap and focus
 * restored to the trigger. Runs only while the panel is mounted and open, so a
 * closed drawer costs nothing at runtime.
 */
function useDialog(
  active: boolean,
  panelRef: RefObject<HTMLElement | null>,
  onCloseRef: RefObject<() => void>,
  returnFocusRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!active) return
    const panel = panelRef.current
    if (!panel) return

    const trigger =
      returnFocusRef?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
    const html = document.documentElement
    const body = document.body
    const scrollbarGap = window.innerWidth - html.clientWidth
    const prevOverflow = body.style.overflow
    const prevPaddingRight = body.style.paddingRight

    body.style.overflow = 'hidden'
    if (scrollbarGap > 0) body.style.paddingRight = `${scrollbarGap}px`

    const focusables = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0)

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = list[0]
      const last = list[list.length - 1]
      const current = document.activeElement
      if (event.shiftKey && (current === first || !panel.contains(current))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && current === last) {
        event.preventDefault()
        first.focus()
      }
    }

    const raf = requestAnimationFrame(() => {
      const list = focusables()
      ;(list[0] ?? panel).focus()
    })
    document.addEventListener('keydown', onKeyDown, true)

    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onKeyDown, true)
      body.style.overflow = prevOverflow
      body.style.paddingRight = prevPaddingRight
      if (trigger?.isConnected) trigger.focus()
    }
  }, [active, panelRef, onCloseRef, returnFocusRef])
}

export function CartDrawer({ open, onClose, freeShippingThreshold, returnFocusRef }: CartDrawerProps) {
  const locale = useLocale()
  const t = useTranslations('header')
  const tc = useTranslations('cart')
  const { items, count, subtotal, hydrated, updateQty, removeItem } = useCart()

  const panelRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)

  // Keep the newest onClose for the document-level key handler without writing
  // to a ref during render.
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState(false)

  // Mount one frame before the slide-in and unmount after the slide-out, so the
  // CSS transition always has a frame to animate from. State changes happen in
  // frame/timeout callbacks, never synchronously in the effect body.
  useEffect(() => {
    if (open) {
      let inner = 0
      const outer = requestAnimationFrame(() => {
        setMounted(true)
        inner = requestAnimationFrame(() => setShown(true))
      })
      return () => {
        cancelAnimationFrame(outer)
        cancelAnimationFrame(inner)
      }
    }

    let timer = 0
    const outer = requestAnimationFrame(() => {
      setShown(false)
      timer = window.setTimeout(() => setMounted(false), 220)
    })
    return () => {
      cancelAnimationFrame(outer)
      window.clearTimeout(timer)
    }
  }, [open])

  useDialog(open && mounted, panelRef, onCloseRef, returnFocusRef)
  const close = useCallback(() => onCloseRef.current(), [])

  if (!mounted || typeof document === 'undefined') return null

  const threshold = freeShippingThreshold > 0 ? freeShippingThreshold : 5000
  const remaining = Math.max(0, threshold - subtotal)
  const percent = Math.min(100, Math.round((subtotal / threshold) * 100))

  // Rendered into <body>: the sticky header applies `backdrop-filter`, which would
  // otherwise become the containing block for this fixed layer and trap the
  // backdrop inside the header box instead of covering the viewport.
  return createPortal(
    <div className="fixed inset-0 z-[var(--z-drawer)]">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('close')}
        onClick={close}
        className={cx(
          'absolute inset-0 cursor-default bg-black/50 transition-opacity duration-200 motion-reduce:transition-none',
          shown ? 'opacity-100' : 'opacity-0',
        )}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={tc('title')}
        tabIndex={-1}
        className={cx(
          'absolute inset-y-0 end-0 flex h-[100dvh] w-full max-w-[420px] flex-col bg-surface text-ink outline-none',
          'shadow-2xl transition-transform duration-200 ease-out motion-reduce:transition-none',
          shown ? 'translate-x-0' : 'translate-x-full rtl:-translate-x-full',
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="size-5 text-brand" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-ink">{tc('title')}</h2>
            {hydrated && count > 0 ? (
              <span className="grid size-6 place-items-center rounded-full bg-brand-tint text-xs font-semibold text-brand">
                {count}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t('close')}
            className="grid size-9 place-items-center rounded-full border border-line text-ink-soft transition hover:border-brand/30 hover:text-brand"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!hydrated ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6" aria-hidden="true">
              <div className="size-16 animate-pulse rounded-full bg-muted" />
              <div className="h-3.5 w-36 animate-pulse rounded-full bg-muted" />
              <div className="h-3 w-48 animate-pulse rounded-full bg-muted/70" />
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-10 text-center">
              <div className="grid size-16 place-items-center rounded-full bg-brand-tint">
                <ShoppingBag className="size-7 text-brand" aria-hidden="true" />
              </div>
              <p className="text-base font-semibold text-ink">{tc('empty')}</p>
              <p className="max-w-[16rem] text-sm leading-relaxed text-ink-soft">{tc('emptyNote')}</p>
              <Link
                href="/products"
                onClick={close}
                className="mt-2 inline-flex items-center justify-center rounded-full bg-brand-fill px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-fill-hover"
              >
                {tc('continue')}
              </Link>
            </div>
          ) : (
            <>
              <div className="border-b border-line bg-muted/50 px-5 py-3">
                <p className="text-xs font-medium text-ink-soft">
                  {remaining > 0
                    ? tc('freeShippingRemaining', { amount: formatPrice(remaining, locale) })
                    : tc('freeShippingQualified')}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-brand-fill transition-[width] duration-300 motion-reduce:transition-none"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
              <ul className="divide-y divide-line">
                {items.map((item) => (
                  <li key={item.slug} className="flex gap-3 px-5 py-4">
                    <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-[#F5F5F7]">
                      {item.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={normalizeImageSrc(item.image)}
                          alt={pick(item.name, locale)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ShoppingBag className="size-6 text-ink-soft/50" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/products/${item.slug}`}
                          onClick={close}
                          className="line-clamp-2 text-sm font-medium text-ink transition hover:text-brand"
                        >
                          {pick(item.name, locale)}
                        </Link>
                        <button
                          type="button"
                          onClick={() => removeItem(item.slug)}
                          aria-label={tc('remove')}
                          className="grid size-7 shrink-0 place-items-center rounded-full text-ink-soft transition hover:bg-brand-tint hover:text-brand"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-0.5 rounded-full border border-line">
                          <button
                            type="button"
                            onClick={() => updateQty(item.slug, item.quantity - 1)}
                            aria-label={tc('decreaseQty')}
                            className="grid size-7 place-items-center rounded-full text-ink-soft transition hover:text-brand"
                          >
                            <Minus className="size-3" aria-hidden="true" />
                          </button>
                          <span className="min-w-6 text-center text-xs font-semibold text-ink" aria-live="polite">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.slug, item.quantity + 1)}
                            aria-label={tc('increaseQty')}
                            className="grid size-7 place-items-center rounded-full text-ink-soft transition hover:text-brand"
                          >
                            <Plus className="size-3" aria-hidden="true" />
                          </button>
                        </div>
                        <p className="text-sm font-semibold text-brand">
                          {formatPrice(effectiveUnitPrice(item) * item.quantity, locale)}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {hydrated && items.length > 0 ? (
          <div className="border-t border-line px-5 py-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-soft">{tc('subtotal')}</span>
              <span className="text-base font-semibold text-ink">{formatPrice(subtotal, locale)}</span>
            </div>
            <div className="mt-3 grid gap-2">
              <Link
                href="/cart"
                onClick={close}
                className="inline-flex items-center justify-center rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-ink transition hover:border-brand/40 hover:text-brand"
              >
                {t('viewCart')}
              </Link>
              <Link
                href="/checkout"
                onClick={close}
                className="inline-flex items-center justify-center rounded-full bg-brand-fill px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-fill-hover"
              >
                {t('checkout')}
              </Link>
            </div>
          </div>
        ) : null}
      </aside>
    </div>,
    document.body,
  )
}
