'use client'

import { useLocale } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { pick } from '@/lib/catalog'
import type { Stat } from '@/lib/content'

/** Counts up once when scrolled into view. Values are placeholders. */
export function StatCounter({ stat }: { stat: Stat }) {
  const locale = useLocale()
  const ref = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState(0)

  // One number, one requestAnimationFrame loop — it does not need an animation
  // library on the page. Reduced motion (or no observer) jumps to the value.
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const target = stat.value
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      // Scheduled rather than set during the effect body: the value still lands
      // in the same frame, without a cascading render during setup.
      const settled = requestAnimationFrame(() => setValue(target))
      return () => cancelAnimationFrame(settled)
    }

    const duration = 1400
    let frame = 0
    let started = 0
    const step = (now: number) => {
      if (!started) started = now
      const progress = Math.min(1, (now - started) / duration)
      const eased = 1 - (1 - progress) ** 3
      setValue(Math.round(target * eased))
      if (progress < 1) frame = requestAnimationFrame(step)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        frame = requestAnimationFrame(step)
      },
      { rootMargin: '0px 0px -60px 0px' },
    )
    observer.observe(node)

    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [stat.value])

  return (
    <div ref={ref} className="text-center">
      <p dir="ltr" className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
        {new Intl.NumberFormat('en-US').format(value)}
        {stat.suffix}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-on-inverse-soft">{pick(stat.label, locale)}</p>
    </div>
  )
}
