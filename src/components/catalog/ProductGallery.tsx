'use client'

import dynamic from 'next/dynamic'
import Image from 'next/image'
import { ChevronLeft, ChevronRight, Expand } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCallback, useRef, useState } from 'react'
import { MissingShot } from '@/components/catalog/ProductShot'
import { cx } from '@/lib/cx'
import { normalizeImageSrc, PRODUCT_PLACEHOLDER } from '@/lib/images'

/**
 * The zoom overlay arrives on the first click instead of with the page: it is
 * the only gallery code that needs a dialog and a key handler, and most
 * visitors never open it.
 */
const ProductLightbox = dynamic(
  () => import('@/components/catalog/ProductLightbox').then((mod) => mod.ProductLightbox),
  { ssr: false },
)

type Props = {
  /** Image paths as stored in the catalogue (either `/public/...` or `/...`). */
  images: string[]
  /** Product name, used for alt text on real photos. */
  name: string
}

/**
 * Product image gallery: one large frame, thumbnails, previous/next buttons,
 * arrow-key navigation, horizontal swipe on touch devices and a zoom overlay.
 * Images that are missing fall back to the neutral placeholder rather than a
 * misleading photo. All controls are real buttons with labels, so the gallery
 * works without a mouse.
 */
export function ProductGallery({ images, name }: Props) {
  const t = useTranslations('products.detail.gallery')
  const locale = useLocale()
  const rtl = locale === 'ar'

  const list = images.length > 0 ? images.map(normalizeImageSrc) : [PRODUCT_PLACEHOLDER]
  const total = list.length
  const [index, setIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  // Files can be missing before the owner supplies photography; track each failure
  // and show the neutral panel instead of a broken-image icon.
  const [failed, setFailed] = useState<string[]>([])
  const frameRef = useRef<HTMLDivElement>(null)
  const touchStart = useRef<number | null>(null)

  const safeIndex = Math.min(index, total - 1)
  const current = list[safeIndex]
  const isPlaceholder = current === PRODUCT_PLACEHOLDER || failed.includes(current)
  const markFailed = (src: string) => setFailed((prev) => (prev.includes(src) ? prev : [...prev, src]))

  const go = useCallback(
    (direction: 1 | -1) => setIndex((prev) => (prev + direction + total) % total),
    [total],
  )

  // Closing the overlay returns focus to the frame that opened it.
  const close = useCallback(() => {
    setZoomed(false)
    frameRef.current?.focus()
  }, [])

  // Same button semantics as the other carousels: the arrows swap sides in RTL
  // through `rtl:-scale-x-100`, so "previous" always walks back in the list.
  const prev = useCallback(() => go(-1), [go])
  const next = useCallback(() => go(1), [go])

  const onFrameKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      go(rtl ? -1 : 1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      go(rtl ? 1 : -1)
    }
  }

  const onTouchStart = (event: React.TouchEvent) => {
    touchStart.current = event.touches[0]?.clientX ?? null
  }

  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    if (start === null) return
    const end = event.changedTouches[0]?.clientX ?? start
    const delta = end - start
    if (Math.abs(delta) < 40 || total < 2) return
    // A swipe to the left advances in LTR; RTL reverses the meaning.
    go(delta < 0 ? (rtl ? -1 : 1) : rtl ? 1 : -1)
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <div
          ref={frameRef}
          role="group"
          aria-roledescription="carousel"
          aria-label={t('label')}
          tabIndex={0}
          onKeyDown={onFrameKeyDown}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          className="group/frame relative aspect-square overflow-hidden rounded-card border border-line bg-white"
        >
          {isPlaceholder ? (
            <MissingShot className="absolute inset-0" label={t('missing')} />
          ) : (
            <Image
              key={current}
              src={current}
              alt={name}
              fill
              priority={safeIndex === 0}
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-contain p-3 transition-transform duration-500 ease-out motion-safe:group-hover/frame:scale-[1.03]"
              onError={() => markFailed(current)}
            />
          )}
          <span className="sr-only" aria-live="polite">
            {t('counter', { current: safeIndex + 1, total })}
          </span>
        </div>

        <div className="pointer-events-none absolute inset-x-3 top-1/2 flex -translate-y-1/2 items-center justify-between">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={total < 2}
            aria-label={t('previous')}
            className="pointer-events-auto grid size-9 place-items-center rounded-full border border-line bg-surface/90 text-ink shadow-card backdrop-blur transition hover:text-brand disabled:opacity-0"
          >
            <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            disabled={total < 2}
            aria-label={t('next')}
            className="pointer-events-auto grid size-9 place-items-center rounded-full border border-line bg-surface/90 text-ink shadow-card backdrop-blur transition hover:text-brand disabled:opacity-0"
          >
            <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setZoomed(true)}
          disabled={isPlaceholder}
          aria-label={t('zoom')}
          className="absolute end-3 top-3 grid size-9 place-items-center rounded-full border border-line bg-surface/90 text-ink shadow-card backdrop-blur transition hover:text-brand disabled:hidden"
        >
          <Expand className="size-4" aria-hidden="true" />
        </button>
      </div>

      {total > 1 ? (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
          {list.map((src, i) => {
            const thumbPlaceholder = src === PRODUCT_PLACEHOLDER
            return (
              <li key={`${src}-${i}`}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={t('thumbnail', { index: i + 1, total })}
                  aria-current={i === safeIndex ? 'true' : undefined}
                  className={cx(
                    'relative block aspect-square w-full overflow-hidden rounded-xl border bg-white transition',
                    i === safeIndex
                      ? 'border-brand ring-2 ring-brand/25'
                      : 'border-line opacity-80 hover:opacity-100',
                  )}
                >
                  {thumbPlaceholder || failed.includes(src) ? (
                    <MissingShot className="absolute inset-0" compact label={t('missing')} />
                  ) : (
                    <Image
                      src={src}
                      alt={`${name} — ${i + 1}`}
                      fill
                      sizes="120px"
                      className="object-contain p-1"
                      onError={() => markFailed(src)}
                    />
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}

      {zoomed ? (
        <ProductLightbox
          src={isPlaceholder ? null : current}
          name={name}
          index={safeIndex}
          total={total}
          onClose={close}
          onPrev={prev}
          onNext={next}
        />
      ) : null}
    </div>
  )
}
