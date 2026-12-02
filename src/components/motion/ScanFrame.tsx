'use client'

import { useEffect, useRef } from 'react'
import { cx } from '@/lib/cx'

type Props = {
  children: React.ReactNode
  className?: string
  /** Extra classes for the element that receives the focus pull. */
  mediaClassName?: string
  /** Replays the sweep whenever this changes (e.g. a carousel index). */
  replayKey?: string | number
}

/**
 * The brand's signature motion: media starts slightly blurred and oversized,
 * then pulls into focus while a cyan scan line sweeps over it once.
 *
 * Both effects are CSS, switched by `data-shown` / `data-scan` attributes that
 * the IntersectionObserver writes on the nodes — no React state and no rAF loop
 * stays alive. `prefers-reduced-motion` is handled entirely in `globals.css`:
 * the observer still marks the media shown, so it is never left blurred.
 */
export function ScanFrame({ children, className, mediaClassName, replayKey }: Props) {
  const frameRef = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const frame = frameRef.current
    const media = mediaRef.current
    if (!frame || !media) return

    const show = () => {
      media.dataset.shown = 'true'
      frame.dataset.scan = 'true'
    }

    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      show()
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        show()
      },
      { rootMargin: '0px 0px -60px 0px' },
    )
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  // A new slide sweeps again: clearing the attribute and restoring it on the
  // next frame restarts the animation without re-rendering the subtree.
  useEffect(() => {
    const frame = frameRef.current
    if (!frame || replayKey === undefined) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    frame.dataset.scan = 'false'
    const handle = requestAnimationFrame(() => {
      frame.dataset.scan = 'true'
    })
    return () => cancelAnimationFrame(handle)
  }, [replayKey])

  return (
    <div ref={frameRef} className={cx('lens-media', className)}>
      <div ref={mediaRef} className={cx('lens-focus h-full w-full', mediaClassName)}>
        {children}
      </div>
      <span aria-hidden="true" className="lens-media__beam" />
    </div>
  )
}
