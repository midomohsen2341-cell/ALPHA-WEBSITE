'use client'

import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { motion } from 'framer-motion'
import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { CategoryIcon } from '@/components/brand/CategoryIcon'
import { Container } from '@/components/ui/Container'
import { Link } from '@/i18n/navigation'
import { pick } from '@/lib/catalog'
import { cx } from '@/lib/cx'
import type { Slide } from '@/lib/content'

const AUTOPLAY_MS = 7000

export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const t = useTranslations('hero')
  const locale = useLocale()
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  const total = slides.length
  const slide = slides[index] ?? slides[0]

  useEffect(() => {
    if (paused || total < 2) return
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % total), AUTOPLAY_MS)
    return () => window.clearInterval(timer)
  }, [paused, total])

  if (!slide) return null

  const go = (direction: 1 | -1) => setIndex((current) => (current + direction + total) % total)

  return (
    <section
      className="relative overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div aria-hidden="true" className="brand-grid absolute inset-0" />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[560px] bg-gradient-to-b from-brand-tint/80 via-brand-tint/30 to-transparent"
      />

      <Container className="relative grid gap-10 py-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-20">
        <div aria-live="polite" aria-atomic="true">
          <motion.div
            key={slide.key}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-brand/15 bg-white px-3 py-1.5 text-xs font-semibold text-brand shadow-card">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-brand" />
              {pick(slide.eyebrow, locale)}
            </span>

            <h1 className="mt-6 text-4xl font-bold leading-[1.12] tracking-tight text-ink sm:text-5xl lg:text-[3.35rem]">
              {pick(slide.title, locale)} <span className="text-brand">{pick(slide.accent, locale)}</span>
            </h1>

            <p className="mt-5 max-w-xl text-sm leading-relaxed text-ink-soft sm:text-base">
              {pick(slide.description, locale)}
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={slide.primary.href}
                className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3.5 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-dark"
              >
                {pick(slide.primary.label, locale)}
                <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              </Link>
              <Link
                href={slide.secondary.href}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-6 py-3.5 text-sm font-semibold text-ink transition hover:border-brand/30 hover:text-brand"
              >
                {pick(slide.secondary.label, locale)}
              </Link>
            </div>
          </motion.div>

          <div className="mt-9 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              {slides.map((item, dot) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setIndex(dot)}
                  aria-label={t('slide', { current: dot + 1, total })}
                  aria-current={dot === index ? 'true' : undefined}
                  className={cx(
                    'h-1.5 rounded-full transition-all',
                    dot === index ? 'w-6 bg-brand' : 'w-2 bg-ink/15 hover:bg-ink/30',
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
                onClick={() => setPaused((value) => !value)}
                aria-label={paused ? t('play') : t('pause')}
                className="grid size-9 place-items-center rounded-full border border-line bg-white text-ink-soft transition hover:text-brand"
              >
                {paused ? (
                  <Play className="size-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="size-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => go(-1)}
                aria-label={t('previous')}
                className="grid size-9 place-items-center rounded-full border border-line bg-white text-ink-soft transition hover:text-brand"
              >
                <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                aria-label={t('next')}
                className="grid size-9 place-items-center rounded-full border border-line bg-white text-ink-soft transition hover:text-brand"
              >
                <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <SlideArt slide={slide} index={index} total={total} locale={locale} />
      </Container>
    </section>
  )
}

/** Original artwork: no photography, just the category icon on an indigo panel. */
function SlideArt({
  slide,
  index,
  total,
  locale,
}: {
  slide: Slide
  index: number
  total: number
  locale: string
}) {
  return (
    <motion.div
      key={`art-${slide.key}`}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="relative mx-auto w-full max-w-md"
    >
      <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-brand-tint/70 blur-2xl" />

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
            <span className="grid size-8 place-items-center rounded-lg bg-white">
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                <path d="M12 4 20 19h-4.2L12 11.4 8.2 19H4L12 4Z" fill="#1A00A8" />
              </svg>
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em]">ALPHA SOLUTIONS</span>
          </div>
          <span dir="ltr" className="text-[10px] font-medium text-white/60">
            {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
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
          <span className="text-[11px] font-medium text-white/85">{pick(slide.eyebrow, locale)}</span>
          <span className="text-[10px] text-white/60">Cairo · EG</span>
        </div>
      </div>
    </motion.div>
  )
}
