'use client'

import Image from 'next/image'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { Fragment, useEffect, useRef, useState } from 'react'
import { CategoryIcon } from '@/components/brand/CategoryIcon'
import { Magnetic } from '@/components/motion/Magnetic'
import { ScanFrame } from '@/components/motion/ScanFrame'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { nextIndex, swipeDirection } from '@/lib/carousel'
import { pick } from '@/lib/catalog'
import { cx } from '@/lib/cx'
import type { Slide } from '@/lib/content'

const AUTOPLAY_MS = 7000

type Props = {
  slides: Slide[]
  /**
   * Owner artwork per slide from `public/hero/slide-N.jpg`, resolved on the
   * server. `null` means the slide keeps its drawn placeholder art.
   */
  images?: (string | null)[]
}

/**
 * Home hero.
 *
 * Autoplay stops in three cases, so the rotating content always has an off
 * switch (WCAG 2.2.2): the visitor presses the visible pause button, the pointer
 * or keyboard focus is inside the region, or the system asks for reduced motion
 * (in which case it never starts and the slide transition is instant).
 */
export function HeroCarousel({ slides, images = [] }: Props) {
  const t = useTranslations('hero')
  const locale = useLocale()
  const isRtl = locale === 'ar'
  /** Autoplay stays off when the system asks for reduced motion. */
  const [reduceMotion, setReduceMotion] = useState(false)
  const [index, setIndex] = useState(0)
  /** Set only by the pause button; hover/focus is tracked separately so leaving
   *  the region cannot restart a slideshow the visitor deliberately stopped. */
  const [userPaused, setUserPaused] = useState(false)
  const [interacting, setInteracting] = useState(false)
  const touchStartX = useRef<number | null>(null)
  const sectionRef = useRef<HTMLElement>(null)

  const total = slides.length
  const slide = slides[index] ?? slides[0]
  const autoPlaying = !userPaused && !interacting && !reduceMotion && total > 1

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduceMotion(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  // Depth: one rAF-throttled write of --hero-x / --hero-y on the section, so the
  // decorative layers and the artwork drift at different speeds without a
  // React render per pointer move. Off for reduced motion and touch pointers.
  useEffect(() => {
    const section = sectionRef.current
    if (!section || reduceMotion) return
    let frame = 0
    let nextX = 0
    let nextY = 0
    const apply = () => {
      frame = 0
      section.style.setProperty('--hero-x', nextX.toFixed(3))
      section.style.setProperty('--hero-y', nextY.toFixed(3))
    }
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(apply)
    }
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      nextX = (event.clientX / window.innerWidth - 0.5) * 2
      nextY = (event.clientY / window.innerHeight - 0.5) * 2
      queue()
    }
    const onScroll = () => {
      nextY = Math.max(-0.5, Math.min(0.5, window.scrollY / 900))
      queue()
    }
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [reduceMotion])

  useEffect(() => {
    if (!autoPlaying) return
    const timer = window.setInterval(() => setIndex((current) => nextIndex(current, 1, total)), AUTOPLAY_MS)
    return () => window.clearInterval(timer)
  }, [autoPlaying, total])

  if (!slide) return null

  const go = (direction: 1 | -1) => setIndex((current) => nextIndex(current, direction, total))

  const onTouchStart = (event: React.TouchEvent) => {
    touchStartX.current = event.touches[0]?.clientX ?? null
  }

  const onTouchEnd = (event: React.TouchEvent) => {
    const start = touchStartX.current
    touchStartX.current = null
    if (start === null) return
    const end = event.changedTouches[0]?.clientX ?? start
    const direction = swipeDirection(end - start, isRtl)
    if (direction !== 0) go(direction)
  }

  return (
    <section
      ref={sectionRef}
      aria-label={t('region')}
      aria-roledescription="carousel"
      className="relative overflow-hidden"
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocusCapture={() => setInteracting(true)}
      onBlurCapture={() => setInteracting(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div
        aria-hidden="true"
        className="brand-grid absolute inset-0"
        style={{ transform: 'translate3d(calc(var(--hero-x, 0) * -12px), calc(var(--hero-y, 0) * -8px), 0)' }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[560px] bg-gradient-to-b from-brand-tint/80 via-brand-tint/30 to-transparent"
      />
      {/* Two slow ambient lights: indigo behind the copy, cyan behind the art. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -start-24 top-4 size-[420px] rounded-full bg-[radial-gradient(circle,rgb(42_16_224/0.22),transparent_68%)] blur-2xl"
        style={{ transform: 'translate3d(calc(var(--hero-x, 0) * 16px), calc(var(--hero-y, 0) * 12px), 0)' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-20 bottom-0 size-[380px] rounded-full bg-[radial-gradient(circle,rgb(0_194_255/0.24),transparent_70%)] blur-2xl"
        style={{ transform: 'translate3d(calc(var(--hero-x, 0) * -22px), calc(var(--hero-y, 0) * -14px), 0)' }}
      />

      <Container className="relative grid gap-10 py-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-20">
        <div aria-live={autoPlaying ? 'off' : 'polite'} aria-atomic="true">
          <div key={slide.key} className="hero-enter">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand/15 bg-surface px-3 py-1.5 text-xs font-semibold text-brand shadow-card">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-fill" />
              {pick(slide.eyebrow, locale)}
            </span>

            <h1 className="mt-6 text-4xl font-bold leading-[1.12] tracking-tight text-ink sm:text-5xl lg:text-[3.35rem]">
              {/* Word by word, 55ms apart: the headline lands instead of
                  appearing all at once. Spaces stay inside the spans so the
                  sentence still reads as one string. */}
              {pick(slide.title, locale)
                .split(' ')
                .map((word, wordIndex, words) => (
                  <Fragment key={`${word}-${wordIndex}`}>
                    <span
                      className="hero-word"
                      style={{ '--word-index': wordIndex } as React.CSSProperties}
                    >
                      {word}
                    </span>
                    {/* The space sits outside the span: a trailing space inside an
                        inline-block is trimmed, which glued the words together. */}
                    {wordIndex < words.length - 1 ? ' ' : null}
                  </Fragment>
                ))}
              {' '}
              <span
                className="hero-word text-brand"
                style={{ '--word-index': pick(slide.title, locale).split(' ').length } as React.CSSProperties}
              >
                {pick(slide.accent, locale)}
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-sm leading-relaxed text-ink-soft sm:text-base">
              {pick(slide.description, locale)}
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Magnetic>
                <Link
                  href={slide.primary.href}
                  className="brand-gradient inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold text-white shadow-[0_18px_40px_-20px_rgb(42_16_224/0.9)] transition hover:brightness-110"
                >
                  {pick(slide.primary.label, locale)}
                  <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
                </Link>
              </Magnetic>
              <Link
                href={slide.secondary.href}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-6 py-3.5 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
              >
                {pick(slide.secondary.label, locale)}
              </Link>
            </div>
          </div>

          <div className="mt-9 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              {slides.map((item, dot) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setIndex(dot)}
                  data-slide-dot=""
                  aria-label={t('slide', { current: dot + 1, total })}
                  aria-current={dot === index ? 'true' : undefined}
                  className={cx(
                    'h-1.5 rounded-full transition-all',
                    dot === index ? 'w-6 bg-brand-fill' : 'w-2 bg-ink/15 hover:bg-ink/30',
                  )}
                />
              ))}
            </div>

            <p className="text-xs font-medium text-ink-soft">
              {t('slide', { current: index + 1, total })}
            </p>

            <div className="ms-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUserPaused((value) => !value)}
                aria-label={userPaused ? t('play') : t('pause')}
                aria-pressed={userPaused}
                className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-soft transition hover:text-brand"
              >
                {userPaused ? (
                  <Play className="size-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="size-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label={t('previous')}
                className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-soft transition hover:text-brand"
              >
                <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label={t('next')}
                className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-soft transition hover:text-brand"
              >
                <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <SlideArt slide={slide} index={index} total={total} locale={locale} image={images[index] ?? null} />
      </Container>
    </section>
  )
}

/**
 * Original artwork: no photography, just the category icon on an indigo panel.
 * Once the owner drops `public/hero/slide-N.jpg` in, that file is shown instead
 * — decorative (`alt=""`), inside a fixed 4:3 frame so nothing shifts, and
 * `priority` only on the first slide, which is the largest paint on the page.
 */
function SlideArt({
  slide,
  index,
  total,
  locale,
  image,
}: {
  slide: Slide
  index: number
  total: number
  locale: string
  image: string | null
}) {
  const counter = `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`

  return (
    <div key={`art-${slide.key}`} className="hero-art-enter relative mx-auto w-full max-w-md">
      <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-brand-tint/70 blur-2xl" />

      {image ? (
        <ScanFrame
          replayKey={slide.key}
          className="relative aspect-[4/3] rounded-[2rem] bg-brand shadow-soft"
        >
          <Image
            src={image}
            alt=""
            fill
            priority={index === 0}
            sizes="(min-width: 1024px) 480px, 92vw"
            className="object-cover"
          />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4">
            <span className="grid size-8 place-items-center rounded-lg bg-surface">
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                <path d="M12 4 20 19h-4.2L12 11.4 8.2 19H4L12 4Z" fill="#1A00A8" />
              </svg>
            </span>
            <span
              dir="ltr"
              className="rounded-full bg-black/60 px-2 py-1 text-[10px] font-medium text-white"
            >
              {counter}
            </span>
          </div>
        </ScanFrame>
      ) : (
        <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-brand via-brand to-brand-dark p-6 shadow-soft">
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                'radial-gradient(circle at 18% 12%, #ffffff 0, transparent 42%), radial-gradient(circle at 85% 88%, #9c8bff 0, transparent 38%)',
            }}
          />
          <div aria-hidden="true" className="absolute inset-4 rounded-[1.5rem] border border-white/10" />

          <div className="relative flex items-center justify-between">
            <div className="flex items-center gap-2 text-white">
              <span className="grid size-8 place-items-center rounded-lg bg-surface">
                <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                  <path d="M12 4 20 19h-4.2L12 11.4 8.2 19H4L12 4Z" fill="#1A00A8" />
                </svg>
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em]">ALPHA SOLUTIONS</span>
            </div>
            <span dir="ltr" className="text-[10px] font-medium text-on-inverse-soft">
              {counter}
            </span>
          </div>

          <div className="relative mt-10 grid place-items-center">
            <div aria-hidden="true" className="absolute size-44 rounded-full border border-white/15" />
            <div aria-hidden="true" className="absolute size-32 rounded-full border border-white/10" />
            <span className="relative grid size-20 place-items-center rounded-3xl bg-white/15 text-white backdrop-blur-sm">
              <CategoryIcon slug={slide.category} className="size-10" />
            </span>
          </div>

          <div className="relative mt-10 space-y-2">
            <div aria-hidden="true" className="h-2 w-3/4 rounded-full bg-white/25" />
            <div aria-hidden="true" className="h-2 w-1/2 rounded-full bg-white/15" />
          </div>

          <div className="relative mt-6 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/10 px-4 py-3 backdrop-blur-sm">
            <span className="text-[11px] font-medium text-on-inverse">{pick(slide.eyebrow, locale)}</span>
            <span className="text-[10px] text-on-inverse-soft">Cairo · EG</span>
          </div>
        </div>
      )}
    </div>
  )
}
