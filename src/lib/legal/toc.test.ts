import { describe, expect, it } from 'vitest'
import { buildToc, headingText, slugifyHeading } from './toc'

describe('slugifyHeading', () => {
  it('lowercases Latin headings and joins words with dashes', () => {
    expect(slugifyHeading('How we use information')).toBe('how-we-use-information')
    expect(slugifyHeading('Payments (COD & cards)')).toBe('payments-cod-cards')
  })

  it('keeps Arabic letters instead of returning an empty anchor', () => {
    expect(slugifyHeading('البيانات التي نجمعها')).toBe('البيانات-التي-نجمعها')
  })

  it('falls back to "section" for headings with no letters or digits', () => {
    expect(slugifyHeading('— —')).toBe('section')
    expect(slugifyHeading('   ')).toBe('section')
  })

  it('strips inline markup and decodes entities', () => {
    expect(headingText('<strong>Prices</strong> &amp; fees')).toBe('Prices & fees')
    expect(slugifyHeading('<em>Prices</em> &amp; fees')).toBe('prices-fees')
  })
})

describe('buildToc', () => {
  const html =
    '<h2>What we collect</h2><p>Text.</p><h3>Order details</h3><p>More.</p><h2>What we collect</h2><h2>Contact</h2>'

  it('collects h2 and h3 in document order with their levels', () => {
    const { items } = buildToc(html)
    expect(items).toEqual([
      { id: 'what-we-collect', text: 'What we collect', level: 2 },
      { id: 'order-details', text: 'Order details', level: 3 },
      { id: 'what-we-collect-2', text: 'What we collect', level: 2 },
      { id: 'contact', text: 'Contact', level: 2 },
    ])
  })

  it('injects matching ids so every anchor resolves', () => {
    const { html: withIds, items } = buildToc(html)
    for (const item of items) expect(withIds).toContain(`id="${item.id}"`)
    expect(withIds).toContain('<h2 id="what-we-collect">What we collect</h2>')
    expect(withIds).toContain('<h3 id="order-details">Order details</h3>')
  })

  it('never emits duplicate ids', () => {
    const { items } = buildToc('<h2>Same</h2><h2>Same</h2><h2>Same</h2>')
    const ids = items.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(['same', 'same-2', 'same-3'])
  })

  it('leaves h1 and h4+ alone, so each page keeps one h1', () => {
    const input = '<h1>Title</h1><h4>Small</h4>'
    const { html: output, items } = buildToc(input)
    expect(output).toBe(input)
    expect(items).toHaveLength(0)
  })

  it('handles empty html and empty headings', () => {
    expect(buildToc('')).toEqual({ html: '', items: [] })
    expect(buildToc('<h2>   </h2>').items).toHaveLength(0)
  })

  it('works with Arabic headings', () => {
    const { html: output, items } = buildToc('<h2>ما نجمعه</h2>')
    expect(items[0].id).toBe('ما-نجمعه')
    expect(output).toContain('id="ما-نجمعه"')
  })
})
