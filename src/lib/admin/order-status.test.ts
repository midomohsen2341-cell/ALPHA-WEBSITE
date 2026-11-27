import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A no-op status change must answer "unchanged" without asking for a reason.
 *
 * With the ledger on, a cancel that has to return sold units normally needs a
 * note (`reasonRequired`). When the operator re-submits the status the order
 * already has, that rule must not apply: the short-circuit has to come first.
 */
const h = vi.hoisted(() => {
  const state: {
    current: { status: string; order_number: string; payment_status: string; stock_committed: boolean } | null
  } = { current: null }
  const calls = { returnStock: 0, releaseStock: 0, statusWrites: 0 }
  return { state, calls }
})

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: table === 'orders' ? h.state.current : null, error: null }),
        }),
      }),
      update: () => {
        h.calls.statusWrites += 1
        return {
          eq: () => ({
            select: () => ({
              maybeSingle: async () => ({ data: { id: 'order-1', status: 'written' }, error: null }),
            }),
          }),
        }
      },
      insert: async () => ({ error: null }),
    }),
  }),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }),
}))

vi.mock('./auth', () => ({
  authorize: async () => ({
    ok: true,
    session: { role: 'admin', email: 'admin@example.test', userId: 'user-1' },
  }),
}))

vi.mock('./audit', () => ({ logAdminAction: async () => undefined }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('next/navigation', () => ({ redirect: () => undefined }))

vi.mock('@/lib/inventory/server', () => ({
  adjustStock: async () => ({ ok: true }),
  releaseOrderStock: async () => {
    h.calls.releaseStock += 1
    return { ok: true }
  },
  returnOrderStock: async () => {
    h.calls.returnStock += 1
    return { ok: true }
  },
}))

const { updateOrderStatusAction } = await import('./actions')

const ORDER_ID = '11111111-1111-4111-8111-111111111111'

function statusForm(status: string, note?: string): FormData {
  const form = new FormData()
  form.set('orderId', ORDER_ID)
  form.set('status', status)
  if (note) form.set('note', note)
  return form
}

beforeEach(() => {
  h.state.current = null
  h.calls.returnStock = 0
  h.calls.releaseStock = 0
  h.calls.statusWrites = 0
  // The strictest setting: with the ledger on, cancelling sold units needs a reason.
  process.env.INVENTORY_LEDGER = '1'
})

afterAll(() => {
  delete process.env.INVENTORY_LEDGER
})

describe('updateOrderStatusAction', () => {
  it('answers "unchanged" for a no-op, before the reason-required check', async () => {
    // Cancelled, units committed, ledger on, and no note: only the early
    // "same status" return keeps this from being refused with reasonRequired.
    h.state.current = {
      status: 'cancelled',
      order_number: 'A-1001',
      payment_status: 'paid',
      stock_committed: true,
    }

    const result = await updateOrderStatusAction(null, statusForm('cancelled'))

    expect(result).toEqual({ ok: true, message: 'unchanged' })
    expect(h.calls.statusWrites).toBe(0)
    expect(h.calls.returnStock).toBe(0)
    expect(h.calls.releaseStock).toBe(0)
  })

  it('still requires a reason when the status actually changes', async () => {
    h.state.current = {
      status: 'confirmed',
      order_number: 'A-1002',
      payment_status: 'paid',
      stock_committed: true,
    }

    const result = await updateOrderStatusAction(null, statusForm('refunded'))

    expect(result).toEqual({ ok: false, error: 'reasonRequired' })
    expect(h.calls.statusWrites).toBe(0)
  })
})
