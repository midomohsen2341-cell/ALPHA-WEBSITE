import { describe, expect, it } from 'vitest'
import {
  draftToMarkdown,
  hasPlaceholderText,
  resolveLegalPage,
  rowToLegal,
  PLACEHOLDER_MARKERS,
  type LegalDraft,
  type LegalRow,
} from './content'

const draft: LegalDraft = {
  title: 'Privacy Policy',
  description: 'How we handle your information.',
  sections: [
    { heading: 'Who we are', body: 'Alpha Solutions supplies security equipment in Egypt.' },
    { heading: 'Payments', body: 'Card payments are processed by Paymob.' },
  ],
}

const realRow: LegalRow = {
  slug: 'privacy',
  title: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
  body: {
    description: { en: 'Real summary.', ar: 'ملخص حقيقي.' },
    sections: [
      { heading: { en: 'What we collect', ar: 'ما نجمعه' }, body: { en: 'Your name and phone.', ar: 'اسمك ورقمك.' } },
    ],
  },
  updated_at: '2026-11-08T23:39:15.314665+00:00',
}

describe('hasPlaceholderText', () => {
  it('detects English and Arabic seed markers anywhere in the tree', () => {
    expect(hasPlaceholderText({ en: 'Placeholder: this section will list…' })).toBe(true)
    expect(hasPlaceholderText([{ body: { ar: 'نص مؤقت: هذا القسم…' } }])).toBe(true)
    expect(hasPlaceholderText({ en: 'Alpha Solutions supplies equipment. (Seed placeholder — edit in admin.)' })).toBe(true)
    expect(hasPlaceholderText({ en: 'Lorem Ipsum dolor' })).toBe(true)
  })

  it('does not flag real legal copy', () => {
    const real = { sections: [{ heading: { en: 'Payments' }, body: { en: 'Card payments are processed by Paymob.' } }] }
    expect(hasPlaceholderText(real)).toBe(false)
    expect(hasPlaceholderText(null)).toBe(false)
    expect(hasPlaceholderText(42)).toBe(false)
  })

  it('every configured marker is matched case-insensitively', () => {
    for (const marker of PLACEHOLDER_MARKERS) {
      expect(hasPlaceholderText(marker.toUpperCase())).toBe(true)
    }
  })
})

describe('rowToLegal', () => {
  it('turns database sections into markdown with localised headings', () => {
    const result = rowToLegal(realRow, 'ar')
    expect(result?.markdown).toBe('## ما نجمعه\n\nاسمك ورقمك.')
    expect(result?.title).toBe('سياسة الخصوصية')
    expect(result?.description).toBe('ملخص حقيقي.')
  })

  it('returns null when the body has no usable sections', () => {
    expect(rowToLegal({ ...realRow, body: {} }, 'en')).toBeNull()
    expect(rowToLegal({ ...realRow, body: { sections: [] } }, 'en')).toBeNull()
    expect(rowToLegal({ ...realRow, body: 'plain string' }, 'en')).toBeNull()
    expect(rowToLegal(null, 'en')).toBeNull()
  })
})

describe('resolveLegalPage', () => {
  it('uses database content when it is real, keeping the row timestamp', () => {
    const page = resolveLegalPage({ row: realRow, draft, locale: 'en' })
    expect(page.source).toBe('db')
    expect(page.markdown).toContain('## What we collect')
    expect(page.updatedAt).toBe(realRow.updated_at)
  })

  it('falls back to the curated draft when the row still contains placeholders', () => {
    const seed: LegalRow = {
      ...realRow,
      body: {
        sections: [
          {
            heading: { en: 'Return window' },
            body: { en: 'Placeholder: unopened equipment can be returned…' },
          },
        ],
      },
    }
    const page = resolveLegalPage({ row: seed, draft, locale: 'en' })
    expect(page.source).toBe('fallback')
    expect(page.title).toBe(draft.title)
    expect(page.markdown).not.toContain('Placeholder')
    expect(page.markdown).toContain('Card payments are processed by Paymob.')
    // The row still exists, so its real timestamp is reported.
    expect(page.updatedAt).toBe(seed.updated_at)
  })

  it('falls back when no row exists and reports no date', () => {
    const page = resolveLegalPage({ row: null, draft, locale: 'ar' })
    expect(page.source).toBe('fallback')
    expect(page.updatedAt).toBeNull()
    expect(page.markdown).toContain('## Payments')
  })

  it('never emits placeholder text to the page', () => {
    const seed: LegalRow = {
      ...realRow,
      body: { sections: [{ heading: { en: 'Old' }, body: { en: 'TODO rewrite' } }] },
    }
    for (const locale of ['en', 'ar']) {
      const page = resolveLegalPage({ row: seed, draft, locale })
      expect(page.markdown.toLowerCase()).not.toContain('todo')
      expect(page.markdown.toLowerCase()).not.toContain('placeholder')
    }
  })
})

describe('draftToMarkdown', () => {
  it('produces one h2 per section and keeps paragraphs', () => {
    expect(draftToMarkdown(draft)).toBe(
      '## Who we are\n\nAlpha Solutions supplies security equipment in Egypt.\n\n## Payments\n\nCard payments are processed by Paymob.',
    )
  })

  it('omits the heading line when a section has none', () => {
    expect(draftToMarkdown({ title: 't', description: 'd', sections: [{ heading: '  ', body: 'Text.' }] })).toBe('Text.')
  })
})
