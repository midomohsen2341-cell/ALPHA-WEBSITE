'use client'

import Image from 'next/image'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useRef } from 'react'
import { MissingShot } from '@/components/catalog/ProductShot'

type Props = {
  /** Normalised photo path, or `null` when the frame shows the placeholder. */
  src: string | null
  name: string
  index: number
  total: number
  onClose: () => void
  onPrev: () => void
  onNext: () => void
}

/**
 * Full-screen zoom overlay for the product gallery.
 *
 * Loaded on demand (see `ProductGallery`): it is the only gallery code that
 * needs a dialog, a scroll lock and a key handler, and most visitors never open
 * it, so it should not be paid for on first load. Behaviour is unchanged —
 * Escape closes and returns focus to the frame, arrow keys walk the photos in
 * the reading direction, and the backdrop closes it.
 */
export function ProductLightbox({ src, name, index, total, onClose, onPrev, onNext }: Props) {
  const t = useTranslations('products.detail.gallery')
  const locale = useLocale()
  const rtl = locale === 'ar'
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
      // A swipe or arrow towards the end of the reading direction advances.
      if (event.key === 'ArrowRight') {
        if (rtl) onPrev()
        else onNext()
      }
      if (event.key === 'ArrowLeft') {
        if (rtl) onNext()
        else onPrev()
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [onClose, onPrev, onNext, rtl])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('label')}
      className="fixed inset-0 z-[var(--z-lightbox)] flex items-center justify-center bg-black/85 p-4"
      onClick={onClose}
    >
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label={t('close')}
        className="absolute end-4 top-4 grid size-10 place-items-center rounded-full bg-surface text-ink shadow-soft"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
      <div className="relative max-h-full w-full max-w-4xl" onClick={(event) => event.stopPropagation()}>
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-surface">
          {src ? (
            <Image src={src} alt={name} fill sizes="90vw" className="object-contain" />
          ) : (
            <MissingShot className="absolute inset-0" label={t('missing')} />
          )}
        </div>
        {total > 1 ? (
          <div className="mt-3 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onPrev}
              aria-label={t('previous')}
              className="grid size-10 place-items-center rounded-full bg-surface text-ink"
            >
              <ChevronLeft className="size-5 rtl:-scale-x-100" aria-hidden="true" />
            </button>
            <span className="text-xs font-medium text-white/80">{t('counter', { current: index + 1, total })}</span>
            <button
              type="button"
              onClick={onNext}
              aria-label={t('next')}
              className="grid size-10 place-items-center rounded-full bg-surface text-ink"
            >
              <ChevronRight className="size-5 rtl:-scale-x-100" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
