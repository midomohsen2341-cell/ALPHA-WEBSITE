'use client'

import { useEffect, useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { cx } from '@/lib/cx'

type Props = {
  children: ReactNode
  delay?: number
  className?: string
}

/**
 * Fades content in once as it scrolls into view.
 *
 * Same 18px rise over 0.5s as before, but driven by one IntersectionObserver
 * flipping `data-shown` and a CSS transition in `globals.css`: this wrapper sits
 * on almost every page, and the motion runtime it used to import was the
 * largest shared chunk on the site. Reduced motion is handled in CSS as well.
 */
export function Reveal({ children, delay = 0, className }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      node.dataset.shown = 'true'
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        node.dataset.shown = 'true'
        observer.disconnect()
      },
      // Matches the old `viewport={{ once: true, margin: '-80px' }}`.
      { rootMargin: '0px 0px -80px 0px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={cx('reveal', className)}
      style={{ '--reveal-delay': `${delay}s` } as CSSProperties}
    >
      {children}
    </div>
  )
}
