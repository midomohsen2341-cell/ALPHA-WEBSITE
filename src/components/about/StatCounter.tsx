'use client'

import { animate, useInView } from 'framer-motion'
import { useLocale } from 'next-intl'
import { useEffect, useRef, useState } from 'react'
import { pick } from '@/lib/catalog'
import type { Stat } from '@/lib/content'

/** Counts up once when scrolled into view. Values are placeholders. */
export function StatCounter({ stat }: { stat: Stat }) {
  const locale = useLocale()
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, margin: '-60px' })
  const [value, setValue] = useState(0)

  useEffect(() => {
    if (!inView) return
    const controls = animate(0, stat.value, {
      duration: 1.4,
      ease: 'easeOut',
      onUpdate: (latest) => setValue(Math.round(latest)),
    })
    return () => controls.stop()
  }, [inView, stat.value])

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
