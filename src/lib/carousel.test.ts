import { describe, expect, it } from 'vitest'
import { nextIndex, swipeDirection, tabIndexForKey, SWIPE_THRESHOLD } from './carousel'

describe('nextIndex', () => {
  it('steps forward and backward with wrap-around', () => {
    expect(nextIndex(0, 1, 3)).toBe(1)
    expect(nextIndex(2, 1, 3)).toBe(0)
    expect(nextIndex(0, -1, 3)).toBe(2)
  })

  it('is safe for an empty list', () => {
    expect(nextIndex(0, 1, 0)).toBe(0)
  })
})

describe('swipeDirection', () => {
  it('advances on a leftward drag in English', () => {
    expect(swipeDirection(-120, false)).toBe(1)
    expect(swipeDirection(120, false)).toBe(-1)
  })

  it('mirrors the direction in Arabic', () => {
    expect(swipeDirection(120, true)).toBe(1)
    expect(swipeDirection(-120, true)).toBe(-1)
  })

  it('ignores a drag shorter than the threshold', () => {
    expect(swipeDirection(SWIPE_THRESHOLD - 1, false)).toBe(0)
    expect(swipeDirection(0, true)).toBe(0)
  })
})

describe('tabIndexForKey', () => {
  it('moves with arrows and wraps in English', () => {
    expect(tabIndexForKey('ArrowRight', 0, 3, false)).toBe(1)
    expect(tabIndexForKey('ArrowRight', 2, 3, false)).toBe(0)
    expect(tabIndexForKey('ArrowLeft', 0, 3, false)).toBe(2)
  })

  it('mirrors the arrows in Arabic', () => {
    expect(tabIndexForKey('ArrowRight', 0, 3, true)).toBe(2)
    expect(tabIndexForKey('ArrowLeft', 0, 3, true)).toBe(1)
  })

  it('jumps to the ends and ignores other keys', () => {
    expect(tabIndexForKey('Home', 2, 3, false)).toBe(0)
    expect(tabIndexForKey('End', 0, 3, false)).toBe(2)
    expect(tabIndexForKey('Enter', 1, 3, false)).toBeNull()
    expect(tabIndexForKey('ArrowRight', 0, 0, false)).toBeNull()
  })
})
