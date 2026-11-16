'use client'

import { MessageCircle } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { usePathname } from '@/i18n/navigation'
import { buildWhatsAppMessage, whatsappHref } from '@/lib/whatsapp'

/**
 * Floating WhatsApp button.
 *
 * Layer: `--z-fab` (110) — above the cart drawer (100) and toasts (105), below
 * the fullscreen product lightbox (130). The scale lives in `globals.css`.
 *
 * Placement uses the logical `end` inset, so it sits bottom-right in English and
 * bottom-left in Arabic without a direction branch, and the bottom offset adds
 * `env(safe-area-inset-bottom)` for phones with a home indicator.
 *
 * The message is rebuilt after hydration and on every route change, because the
 * page title and absolute URL are client-only facts; the server-rendered href is
 * the same chat without a message so the control still works before hydration.
 *
 * Hidden on minimal screens where a floating control would sit on top of the
 * task: checkout, the order-confirmation payment return, and the auth screens.
 * The printable invoice lives outside this layout, so it never renders there.
 */
const HIDDEN_PREFIXES = ['/checkout', '/order-confirmation', '/login', '/signup', '/forgot-password', '/reset-password']

export function WhatsAppFab({ number }: { number: string }) {
  const t = useTranslations('whatsapp')
  const locale = useLocale()
  const pathname = usePathname()
  const [href, setHref] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const url = `${window.location.origin}${window.location.pathname}`
      setHref(whatsappHref(number, buildWhatsAppMessage({ locale, title: document.title, url })))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [pathname, locale, number])

  const hidden = HIDDEN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  const fallback = whatsappHref(number)
  if (hidden || !fallback) return null

  return (
    <a
      href={href ?? fallback}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('ariaLabel')}
      data-whatsapp-fab=""
      className="whatsapp-fab-pulse fixed bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] end-4 z-[var(--z-fab)] inline-flex items-center gap-2 rounded-full bg-whatsapp px-4 py-3 text-sm font-semibold text-white shadow-[0_18px_35px_-18px_rgba(10,10,10,0.6)] transition-colors hover:bg-whatsapp-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:end-5 print:hidden"
    >
      <MessageCircle className="size-5" aria-hidden="true" />
      <span className="hidden sm:inline">{t('name')}</span>
    </a>
  )
}
