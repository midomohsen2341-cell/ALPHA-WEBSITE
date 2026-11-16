import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './PostBody'

describe('renderMarkdown', () => {
  it('renders paragraphs and emphasis from markdown', () => {
    const html = renderMarkdown('First **bold** paragraph.\n\nSecond paragraph.')
    expect(html).toContain('<p>First <strong>bold</strong> paragraph.</p>')
    expect(html).toContain('<p>Second paragraph.</p>')
  })

  it('drops script tags and their content', () => {
    const html = renderMarkdown('Safe text.\n\n<script>alert("xss")</script>')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('alert')
  })

  it('strips event handlers and keeps ordinary links', () => {
    const html = renderMarkdown('<a href="https://example.com" onclick="steal()">link</a>')
    expect(html).not.toContain('onclick')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('drops javascript: URLs', () => {
    const html = renderMarkdown('[click](javascript:alert(1))')
    expect(html).not.toContain('javascript:')
  })

  it('returns an empty string for empty input', () => {
    expect(renderMarkdown('')).toBe('')
    expect(renderMarkdown('   ')).toBe('')
  })
})
