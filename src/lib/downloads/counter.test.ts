import { describe, expect, it } from 'vitest'
import {
  DOWNLOAD_DEDUPE_WINDOW_MS,
  downloadDedupeKey,
  isDownloadId,
  rememberAttempt,
  shouldCountDownload,
} from './counter'

const FILE_ID = '3f6b7c1e-0a9d-4e2b-9f55-1c2d3e4f5a6b'

describe('downloadDedupeKey', () => {
  it('is scoped per visitor and per file', () => {
    expect(downloadDedupeKey('abc', FILE_ID)).toBe(`download:abc:${FILE_ID}`)
    expect(downloadDedupeKey('abc', FILE_ID)).not.toBe(downloadDedupeKey('def', FILE_ID))
    expect(downloadDedupeKey('abc', FILE_ID)).not.toBe(downloadDedupeKey('abc', 'other'))
  })

  it('never collapses unknown visitors into one another', () => {
    expect(downloadDedupeKey('', FILE_ID)).toBe(`download:unknown:${FILE_ID}`)
  })
})

describe('shouldCountDownload', () => {
  const now = 1_700_000_000_000

  it('counts the first attempt', () => {
    expect(shouldCountDownload([], now)).toBe(true)
  })

  it('does not count a quick refresh or double click', () => {
    const first = rememberAttempt([], now)
    expect(shouldCountDownload(first, now + 300)).toBe(false)
    expect(shouldCountDownload(first, now + 5_000)).toBe(false)
    expect(shouldCountDownload(first, now + DOWNLOAD_DEDUPE_WINDOW_MS - 1)).toBe(false)
  })

  it('counts again once the window has passed', () => {
    const first = rememberAttempt([], now)
    expect(shouldCountDownload(first, now + DOWNLOAD_DEDUPE_WINDOW_MS)).toBe(true)
  })

  it('treats a clock-skewed future attempt as recent', () => {
    expect(shouldCountDownload([now + 5_000], now)).toBe(false)
  })

  it('prunes stale attempts so the list cannot grow forever', () => {
    let attempts: number[] = []
    for (let i = 0; i < 20; i += 1) attempts = rememberAttempt(attempts, now + i * 100, 1_000)
    expect(attempts.length).toBeLessThanOrEqual(8)
    expect(attempts.every((at) => Number.isFinite(at))).toBe(true)
  })
})

describe('rememberAttempt', () => {
  it('appends the counted attempt', () => {
    expect(rememberAttempt([], 1000, 500)).toEqual([1000])
  })

  it('drops attempts older than the window', () => {
    expect(rememberAttempt([1000], 2000, 500)).toEqual([2000])
  })
})

describe('isDownloadId', () => {
  it('accepts only UUID row ids', () => {
    expect(isDownloadId(FILE_ID)).toBe(true)
    expect(isDownloadId(FILE_ID.toUpperCase())).toBe(true)
    expect(isDownloadId('1')).toBe(false)
    expect(isDownloadId('../../etc/passwd')).toBe(false)
    expect(isDownloadId('')).toBe(false)
    expect(isDownloadId(null)).toBe(false)
    expect(isDownloadId(undefined)).toBe(false)
  })
})
