'use client'

import { useEffect, useRef, useState } from 'react'

type Props = {
  value: number
  /** BCP 47 tag used for grouping (ar-EG gives Arabic-Indic digits). */
  locale?: string
  suffix?: string
  className?: string
}

/**
 * Counts up to `value` the first time it scrolls into view.
 *
 * Runs one requestAnimationFrame loop and stops at the target; reduced motion
 * (or no IntersectionObserver) jumps straight to the final number. Arabic
 * formatting is left to `Intl`, so 4,500 reads ٤٬٥٠٠ in `ar-EG` as expected.
 */
export function CountUp({ value, locale = 'en-GB', suffix = '', className }: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    const node = ref.current
    if (!node) return

    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const settled = requestAnimationFrame(() => setCurrent(value))
      return () => cancelAnimationFrame(settled)
    }

    const duration = 1200
    let frame = 0
    let started = 0
    const step = (now: number) => {
      if (!started) started = now
      const progress = Math.min(1, (now - started) / duration)
      const eased = 1 - (1 - progress) ** 3
      setCurrent(Math.round(value * eased))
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
  }, [value])

  return (
    <span ref={ref} className={className} dir="ltr">
      {new Intl.NumberFormat(locale).format(current)}
      {suffix}
    </span>
  )
}
