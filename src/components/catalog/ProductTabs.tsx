'use client'

import { useLocale } from 'next-intl'
import { useId, useRef, useState, type ReactNode } from 'react'
import { tabIndexForKey } from '@/lib/carousel'
import { cx } from '@/lib/cx'

export type ProductTab = {
  /** Stable slug, used to build element ids. */
  id: string
  label: string
  content: ReactNode
}

/**
 * Filter tabs for the home product row.
 *
 * Each panel is rendered on the server and handed in as a node, so the products
 * inside keep their server-rendered cards (wishlist heart, cart button) and the
 * first panel is selected on both sides of hydration.
 *
 * Keyboard follows the ARIA tabs pattern: arrow keys move and wrap, Home/End jump
 * to the ends, and the arrows mirror in Arabic because the tab strip is mirrored.
 */
export function ProductTabs({ tabs }: { tabs: ProductTab[] }) {
  const locale = useLocale()
  const isRtl = locale === 'ar'
  const baseId = useId()
  const [selected, setSelected] = useState(0)
  const buttons = useRef<Array<HTMLButtonElement | null>>([])

  if (tabs.length === 0) return null

  const select = (next: number) => {
    setSelected(next)
    buttons.current[next]?.focus()
  }

  const tabId = (tab: ProductTab) => `${baseId}-tab-${tab.id}`
  const panelId = (tab: ProductTab) => `${baseId}-panel-${tab.id}`

  return (
    <>
      <div
        role="tablist"
        aria-label={tabs.map((tab) => tab.label).join(', ')}
        className="mt-8 flex flex-wrap justify-center gap-2"
        onKeyDown={(event) => {
          const next = tabIndexForKey(event.key, selected, tabs.length, isRtl)
          if (next === null) return
          event.preventDefault()
          select(next)
        }}
      >
        {tabs.map((tab, index) => {
          const active = index === selected
          return (
            <button
              key={tab.id}
              ref={(node) => {
                buttons.current[index] = node
              }}
              type="button"
              role="tab"
              id={tabId(tab)}
              aria-selected={active}
              aria-controls={panelId(tab)}
              tabIndex={active ? 0 : -1}
              onClick={() => setSelected(index)}
              className={cx(
                'rounded-full border px-4 py-2 text-xs font-semibold transition',
                active
                  ? 'border-brand-fill bg-brand-fill text-white'
                  : 'border-line bg-surface text-ink-soft hover:border-brand/30 hover:text-brand',
              )}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={panelId(tab)}
          aria-labelledby={tabId(tab)}
          hidden={index !== selected}
          tabIndex={0}
          className="mt-8 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        >
          {tab.content}
        </div>
      ))}
    </>
  )
}
