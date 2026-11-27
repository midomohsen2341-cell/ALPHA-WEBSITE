import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createTranslator } from 'next-intl'
import { describe, expect, it } from 'vitest'

/**
 * `Pagination` (the admin one) substitutes `{total}`, `{page}` and `{pages}`
 * itself, so its labels must be the raw templates. Passing them through `t()`
 * formats the string with next-intl and raises FORMATTING_ERROR because the
 * placeholders are unfilled — that is the bug these tests pin down.
 */
const root = process.cwd()

function loadMessages(locale: 'en' | 'ar'): Record<string, unknown> {
  return JSON.parse(readFileSync(join(root, 'messages', `${locale}.json`), 'utf8'))
}

function translator(locale: 'en' | 'ar', onError?: (error: unknown) => void) {
  const messages = loadMessages(locale) as Parameters<typeof createTranslator>[0]['messages']
  return createTranslator({ locale, messages, namespace: 'admin' as never, onError })
}

/** Every admin list page that renders the shared pagination. */
const listPages = [
  'src/app/[locale]/admin/(dashboard)/orders/page.tsx',
  'src/app/[locale]/admin/(dashboard)/products/page.tsx',
  'src/app/[locale]/admin/(dashboard)/audit/page.tsx',
]

describe('admin pagination labels', () => {
  for (const locale of ['en', 'ar'] as const) {
    it(`${locale}: total and pageInfo carry the placeholders the component fills`, () => {
      const t = translator(locale)

      expect(String(t.raw('pagination.total'))).toContain('{total}')
      expect(String(t.raw('pagination.pageInfo'))).toContain('{page}')
      expect(String(t.raw('pagination.pageInfo'))).toContain('{pages}')

      // The component's substitution — the reason raw templates are required.
      expect(String(t.raw('pagination.total')).replace('{total}', '42')).toContain('42')
      const pageInfo = String(t.raw('pagination.pageInfo'))
        .replace('{page}', '2')
        .replace('{pages}', '5')
      expect(pageInfo).toContain('2')
      expect(pageInfo).toContain('5')
      expect(pageInfo).not.toContain('{')
    })

    it(`${locale}: formatting those templates through t() reports FORMATTING_ERROR`, () => {
      const errors: { code?: string }[] = []
      const t = translator(locale, (error) => errors.push(error as { code?: string }))

      // No values are supplied here on purpose: this is what the pages used to
      // do, and next-intl reports it (it does not throw, so it has to be caught
      // through onError).
      t('pagination.total')
      t('pagination.pageInfo')

      expect(errors.map((error) => error.code)).toEqual(['FORMATTING_ERROR', 'FORMATTING_ERROR'])
    })
  }

  for (const path of listPages) {
    it(`${path} passes raw pagination templates`, () => {
      const source = readFileSync(join(root, path), 'utf8')

      expect(source).toMatch(/total:\s*t\.raw\('pagination\.total'\)/)
      expect(source).toMatch(/pageInfo:\s*t\.raw\('pagination\.pageInfo'\)/)
    })
  }
})
