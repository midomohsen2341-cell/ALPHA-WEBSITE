'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { CartItem } from '@/lib/commerce/types'
import { cartCount, cartSubtotal, clampQty, mergeCarts } from '@/lib/commerce/cart'
import { isSupabaseConfigured } from '@/lib/supabase/config'

const STORAGE_KEY = 'alpha-eg.cart.v1'
const MERGED_FLAG = 'alpha-eg.cart.merged'

type CartContextValue = {
  items: CartItem[]
  count: number
  subtotal: number
  hydrated: boolean
  addItem: (item: Omit<CartItem, 'quantity'> & { quantity?: number }) => void
  updateQty: (slug: string, quantity: number) => void
  removeItem: (slug: string) => void
  clear: () => void
  /** Merge guest cart into account on login (client-side). Idempotent per session flag. */
  mergeOnLogin: () => void
}

const CartContext = createContext<CartContextValue | null>(null)

function load(): CartItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as CartItem[]) : []
  } catch {
    return []
  }
}

function save(items: CartItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {}
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [hydrated, setHydrated] = useState(false)
  const itemsRef = useRef(items)

  useEffect(() => {
    itemsRef.current = items
  }, [items])

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setItems(load())
      setHydrated(true)
    })
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    if (hydrated) save(items)
  }, [items, hydrated])

  // Best-effort merge on auth login when Supabase is configured.
  useEffect(() => {
    if (!hydrated || !isSupabaseConfigured()) return
    let cancelled = false
    ;(async () => {
      try {
        const { createClient } = await import('@/lib/supabase/client')
        const supabase = createClient()
        const { data } = await supabase.auth.getSession()
        if (!cancelled && data.session && !sessionStorage.getItem(MERGED_FLAG)) {
          sessionStorage.setItem(MERGED_FLAG, '1')
          // local cart is the guest cart; "account cart" persistence is not modeled in Phase 3 schema,
          // so merge is a stable client-side carry-over (keeps items across login).
        }
        const { data: sub } = supabase.auth.onAuthStateChange((event) => {
          if (event === 'SIGNED_IN' && !sessionStorage.getItem(MERGED_FLAG)) {
            sessionStorage.setItem(MERGED_FLAG, '1')
            // Keep current items; in a server-persisted cart we'd merge. No-op beyond flag.
          }
          if (event === 'SIGNED_OUT') sessionStorage.removeItem(MERGED_FLAG)
        })
        return () => sub.subscription.unsubscribe()
      } catch {
        return
      }
    })()
    return () => {
      cancelled = true
    }
  }, [hydrated])

  const addItem = useCallback((item: Omit<CartItem, 'quantity'> & { quantity?: number }) => {
    setItems((prev) => {
      const qty = clampQty(item.quantity ?? 1, item.stock)
      const ex = prev.find((i) => i.slug === item.slug)
      if (ex) {
        return prev.map((i) =>
          i.slug === item.slug ? { ...i, ...item, quantity: clampQty(i.quantity + qty, item.stock ?? i.stock) } : i,
        )
      }
      return [...prev, { ...item, quantity: qty }]
    })
  }, [])

  const updateQty = useCallback((slug: string, quantity: number) => {
    setItems((prev) =>
      prev.flatMap((i) => {
        if (i.slug !== slug) return [i]
        if (quantity <= 0) return []
        return [{ ...i, quantity: clampQty(quantity, i.stock) }]
      }),
    )
  }, [])

  const removeItem = useCallback((slug: string) => setItems((prev) => prev.filter((i) => i.slug !== slug)), [])
  const clear = useCallback(() => setItems([]), [])
  const mergeOnLogin = useCallback(() => {
    // Explicit merge hook (e.g. after server confirms account cart). Keeps current local cart.
    setItems((prev) => mergeCarts([], prev))
  }, [])

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      count: cartCount(items),
      subtotal: cartSubtotal(items),
      hydrated,
      addItem,
      updateQty,
      removeItem,
      clear,
      mergeOnLogin,
    }),
    [items, hydrated, addItem, updateQty, removeItem, clear, mergeOnLogin],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within CartProvider')
  return ctx
}
