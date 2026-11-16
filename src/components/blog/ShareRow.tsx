'use client'

import { Check, Link2, MessageCircle } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

/** Share strip for a post: WhatsApp with a prefilled message, plus copy-link. */
export function ShareRow({ url, title }: { url: string; title: string }) {
  const t = useTranslations('blog')
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  function announceCopied() {
    setCopied(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2500)
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      announceCopied()
      return
    } catch {
      // Fall through to the selection-based fallback.
    }
    try {
      const field = document.createElement('textarea')
      field.value = url
      field.setAttribute('readonly', '')
      field.style.position = 'fixed'
      field.style.opacity = '0'
      document.body.appendChild(field)
      field.select()
      document.execCommand('copy')
      document.body.removeChild(field)
      announceCopied()
    } catch {
      // Nothing copied: the URL is still visible in the address bar.
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(`${title} — ${url}`)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        {t('shareWhatsapp')}
      </a>
      <button
        type="button"
        onClick={copyLink}
        className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink transition hover:border-brand/30 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Link2 className="size-4" aria-hidden="true" />}
        {copied ? t('copied') : t('copyLink')}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? t('copied') : ''}
      </span>
    </div>
  )
}
