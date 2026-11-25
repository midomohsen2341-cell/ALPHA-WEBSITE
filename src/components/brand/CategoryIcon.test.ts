import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  BatteryCharging,
  Cable,
  Camera,
  Fingerprint,
  KeyRound,
  Network,
  Radio,
  ScanBarcode,
  Speaker,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { CategoryIcon, FALLBACK_CATEGORY_ICON } from './CategoryIcon'

const props = { className: 'size-6', strokeWidth: 1.5, 'aria-hidden': true } as const

const render = (slug: string) => renderToStaticMarkup(createElement(CategoryIcon, { slug, className: 'size-6' }))
const renderIcon = (Icon: LucideIcon) => renderToStaticMarkup(createElement(Icon, props))

/** The ten slugs the icon map knows, with the icon each one must keep. */
const known: Record<string, LucideIcon> = {
  surveillance: Camera,
  networks: Network,
  intercoms: Video,
  pos: ScanBarcode,
  attendance: Fingerprint,
  'access-control': KeyRound,
  sound: Speaker,
  communication: Radio,
  ups: BatteryCharging,
  accessories: Cable,
}

describe('CategoryIcon', () => {
  it.each(Object.entries(known))('renders the existing icon for the known slug %s', (slug, Icon) => {
    expect(render(slug)).toBe(renderIcon(Icon))
  })

  it('renders the fallback for a slug that is not in the icon map', () => {
    const markup = render('stg-test')
    expect(markup).toBe(renderIcon(FALLBACK_CATEGORY_ICON))
    expect(markup).toContain('<svg')
  })

  it('never renders nothing for an empty slug', () => {
    expect(render('')).toBe(renderIcon(FALLBACK_CATEGORY_ICON))
  })
})
