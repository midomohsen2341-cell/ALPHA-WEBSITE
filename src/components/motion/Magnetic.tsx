'use client'

import { useRef } from 'react'
import { cx } from '@/lib/cx'

type Props = {
  children: React.ReactNode
  className?: string
  /** How far the child drifts toward the pointer, in px. Keep it small. */
  strength?: number
}

/**
 * Pointer-magnetic wrapper: the child drifts a few pixels toward the cursor and
 * springs back on leave. Only `transform` changes, the listener is passive, and
 * the whole effect is dropped for coarse pointers (touch) and reduced motion —
 * on both of those the element simply never moves.
 */
export function Magnetic({ children, className, strength = 6 }: Props) {
  const ref = useRef<HTMLSpanElement>(null)

  const reset = () => {
    if (ref.current) ref.current.style.transform = ''
  }

  const onMove = (event: React.PointerEvent) => {
    if (event.pointerType !== 'mouse') {
      reset()
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const node = ref.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)
    const dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)
    node.style.transform = `translate3d(${(dx * strength).toFixed(2)}px, ${(dy * strength).toFixed(2)}px, 0)`
  }

  return (
    <span
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={reset}
      onPointerCancel={reset}
      onBlur={reset}
      className={cx('magnetic inline-flex', className)}
    >
      {children}
    </span>
  )
}
