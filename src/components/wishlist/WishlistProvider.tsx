'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  isWishlisted,
  mergeWishlists,
  parseWishlist,
  toggleWishlistItem,
  type WishlistItem,
} from '@/lib/wishlist/logic'

const STORAGE_KEY = 'alpha-eg.wishlist.v1'

type WishlistContextValue = {
  items: WishlistItem[]
  count: number
  /** False until localStorage has been read, so pages can show a skeleton. */
  hydrated: boolean
  has: (slug: string) => boolean
  toggle: (item: WishlistItem) => void
  remove: (slug: string) => void
  clear: () => void
}

const WishlistContext = createContext<WishlistContextValue | null>(null)

function load(): WishlistItem[] {
  if (typeof window === 'undefined') return []
  try {
    return parseWishlist(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'))
  } catch {
    return []
  }
}

function save(items: WishlistItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    /* storage full or blocked: the list still works for this visit */
  }
}

function pushToAccount(items: WishlistItem[]) {
  void import('@/lib/wishlist/actions').then(({ syncAccountWishlist }) =>
    syncAccountWishlist(items.map((item) => item.slug)),
  )
}

/**
 * Saved products.
 *
 * Guests keep the list in localStorage. On sign-in the local list and the account
 * list are merged (union, guest copy wins on duplicates) and the result is pushed
 * back to the `wishlist` table, so neither side loses a save and running the merge
 * twice changes nothing. Nothing renders saved state before localStorage has been
 * read, which is what keeps server and client markup identical.
 */
export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<WishlistItem[]>([])
  const [hydrated, setHydrated] = useState(false)
  const signedIn = useRef(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setItems(load())
      setHydrated(true)
    })
    return () => cancelAnimationFrame(id)
  }, [])

  // One merge per page load when an account session exists.
  useEffect(() => {
    if (!hydrated) return
    let cancelled = false
    ;(async () => {
      try {
        const { getAccountWishlist } = await import('@/lib/wishlist/actions')
        const account = await getAccountWishlist()
        if (cancelled || !account.signedIn) return
        signedIn.current = true
        const merged = mergeWishlists(load(), account.items)
        setItems(merged)
        save(merged)
        pushToAccount(merged)
      } catch {
        /* offline or unconfigured: the local list keeps working */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [hydrated])

  useEffect(() => {
    if (hydrated) save(items)
  }, [items, hydrated])

  const toggle = useCallback((item: WishlistItem) => {
    setItems((current) => {
      const next = toggleWishlistItem(current, item)
      if (signedIn.current) pushToAccount(next)
      return next
    })
  }, [])

  const remove = useCallback((slug: string) => {
    setItems((current) => {
      const next = current.filter((entry) => entry.slug !== slug)
      if (signedIn.current) pushToAccount(next)
      return next
    })
  }, [])

  const clear = useCallback(() => {
    setItems([])
    if (signedIn.current) pushToAccount([])
  }, [])

  const value = useMemo<WishlistContextValue>(
    () => ({
      items,
      count: items.length,
      hydrated,
      has: (slug: string) => isWishlisted(items, slug),
      toggle,
      remove,
      clear,
    }),
    [items, hydrated, toggle, remove, clear],
  )

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
}

export function useWishlist() {
  const ctx = useContext(WishlistContext)
  if (!ctx) throw new Error('useWishlist must be used within WishlistProvider')
  return ctx
}
