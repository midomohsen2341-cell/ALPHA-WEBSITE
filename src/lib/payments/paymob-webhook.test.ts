import crypto from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paymobHmacInput } from './paymob'
import { paymobSampleTransaction } from './paymob.fixtures'
import {
  callbackCents,
  classifyPaymobCallback,
  processPaymobCallback,
  toCents,
  type PaymobOrder,
  type PaymobWebhookDeps,
} from './paymob-webhook'

const SECRET = 'test_hmac_secret_alpha'

function delivery(obj: Record<string, unknown>) {
  const hmac = crypto.createHmac('sha512', SECRET).update(paymobHmacInput(obj)).digest('hex')
  return { body: { type: 'TRANSACTION', obj }, hmac }
}

function order(over: Partial<PaymobOrder> = {}): PaymobOrder {
  return {
    id: 'order-uuid-1',
    order_number: 'AEG-20261127-ABC123',
    status: 'pending',
    total: '1000.00',
    currency: 'EGP',
    customer_email: 'customer@example.com',
    locale: 'en',
    ...over,
  }
}

type Calls = {
  events: { eventKey: string; payload: Record<string, unknown> }[]
  attached: { eventKey: string; orderId: string }[]
  confirmed: string[]
  released: string[]
  flagged: { orderId: string; note: string }[]
  emails: string[]
}

function makeDeps(found: PaymobOrder[]) {
  const calls: Calls = { events: [], attached: [], confirmed: [], released: [], flagged: [], emails: [] }
  const state: { confirm: { ok: boolean; late?: boolean } } = { confirm: { ok: true } }
  const deps: PaymobWebhookDeps = {
    async recordEvent({ eventKey, payload }) {
      if (calls.events.some((e) => e.eventKey === eventKey)) return { duplicate: true }
      calls.events.push({ eventKey, payload })
      return {}
    },
    async attachEventToOrder(eventKey, orderId) {
      calls.attached.push({ eventKey, orderId })
    },
    async findOrders() {
      return found
    },
    async confirmPaid(_order, txId) {
      calls.confirmed.push(txId)
      return state.confirm
    },
    async releaseFailed(_order, txId) {
      calls.released.push(txId)
    },
    async flagForReview(target, note) {
      calls.flagged.push({ orderId: target.id, note })
    },
    async sendConfirmation(_target, txId) {
      calls.emails.push(txId)
    },
  }
  return { deps, calls, state }
}

describe('Paymob webhook processing', () => {
  beforeEach(() => {
    process.env.PAYMOB_HMAC_SECRET = SECRET
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('confirms a matching successful payment', async () => {
    const found = [order()]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(paymobSampleTransaction({ merchantOrderId: found[0].order_number }))

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result).toEqual({ status: 200, body: { ok: true } })
    expect(calls.events.map((e) => e.eventKey)).toEqual(['transaction:192036465:success'])
    expect(calls.attached).toEqual([{ eventKey: 'transaction:192036465:success', orderId: found[0].id }])
    expect(calls.confirmed).toEqual(['192036465'])
    expect(calls.emails).toEqual(['192036465'])
    expect(calls.flagged).toEqual([])
  })

  it('does not confirm or mark paid when the amount differs, and flags for review', async () => {
    const found = [order({ total: '900.00' })]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(paymobSampleTransaction({ merchantOrderId: found[0].order_number }))

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result.status).toBe(200)
    expect(result.body.manual_review).toBe('amount_mismatch')
    expect(calls.confirmed).toEqual([])
    expect(calls.emails).toEqual([])
    expect(calls.released).toEqual([])
    expect(calls.flagged).toHaveLength(1)
    expect(calls.flagged[0].note).toContain('manual_review:amount_mismatch')
    expect(calls.flagged[0].note).toContain('callback_cents=100000')
    expect(calls.flagged[0].note).toContain('order_cents=90000')
  })

  it('does not confirm when the currency differs, and flags for review', async () => {
    const found = [order({ currency: 'USD' })]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(paymobSampleTransaction({ merchantOrderId: found[0].order_number }))

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result.status).toBe(200)
    expect(result.body.manual_review).toBe('currency_mismatch')
    expect(calls.confirmed).toEqual([])
    expect(calls.flagged[0].note).toBe(
      `manual_review:currency_mismatch callback_currency=EGP order_currency=USD tx=192036465`,
    )
  })

  it('never runs the paid branch for a refund callback and leaves stock alone', async () => {
    const found = [order({ status: 'confirmed' })]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(
      paymobSampleTransaction({
        merchantOrderId: found[0].order_number,
        isRefunded: true,
      }),
    )

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result.status).toBe(200)
    expect(result.body.manual_review).toBe('refunded')
    expect(calls.events.map((e) => e.eventKey)).toEqual(['transaction:192036465:refunded'])
    expect(calls.confirmed).toEqual([])
    expect(calls.released).toEqual([])
    expect(calls.flagged[0].note).toContain('manual_review:paymob_refund')
  })

  it('flags a void callback instead of treating it as paid or failed', async () => {
    const found = [order({ status: 'confirmed' })]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(
      paymobSampleTransaction({ merchantOrderId: found[0].order_number, isVoided: true }),
    )

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result.body.manual_review).toBe('voided')
    expect(calls.events.map((e) => e.eventKey)).toEqual(['transaction:192036465:voided'])
    expect(calls.confirmed).toEqual([])
    expect(calls.released).toEqual([])
    expect(calls.flagged[0].note).toContain('manual_review:paymob_void')
  })

  it('flags a capture callback (auth/capture is not a flow the app starts)', async () => {
    const found = [order()]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(
      paymobSampleTransaction({ merchantOrderId: found[0].order_number, isCapture: true }),
    )

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result.body.manual_review).toBe('capture')
    expect(calls.confirmed).toEqual([])
    expect(calls.flagged[0].note).toContain('manual_review:paymob_capture')
  })

  it('flags a successful-but-pending callback instead of confirming it', async () => {
    const found = [order()]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(
      paymobSampleTransaction({ merchantOrderId: found[0].order_number, pending: true }),
    )

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result.body.manual_review).toBe('pending')
    expect(calls.confirmed).toEqual([])
    expect(calls.flagged[0].note).toContain('manual_review:paymob_pending')
  })

  it('absorbs a duplicate delivery without a second confirmation', async () => {
    const found = [order()]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(paymobSampleTransaction({ merchantOrderId: found[0].order_number }))

    const first = await processPaymobCallback({ body, hmac, deps })
    const second = await processPaymobCallback({ body, hmac, deps })

    expect(first.status).toBe(200)
    expect(second).toEqual({ status: 200, body: { ok: true, duplicate: true } })
    expect(calls.events).toHaveLength(1)
    expect(calls.confirmed).toEqual(['192036465'])
    expect(calls.emails).toEqual(['192036465'])
  })

  it('rejects a bad signature before storing anything', async () => {
    const found = [order()]
    const { deps, calls } = makeDeps(found)
    const { body } = delivery(paymobSampleTransaction({ merchantOrderId: found[0].order_number }))

    const result = await processPaymobCallback({ body, hmac: 'deadbeef', deps })

    expect(result).toEqual({ status: 401, body: { ok: false, error: 'invalid_hmac' } })
    expect(calls.events).toEqual([])
    expect(calls.confirmed).toEqual([])
  })

  it('still honours a late confirmation and reports it', async () => {
    const found = [order()]
    const { deps, calls, state } = makeDeps(found)
    state.confirm = { ok: true, late: true }
    const { body, hmac } = delivery(paymobSampleTransaction({ merchantOrderId: found[0].order_number }))

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result).toEqual({ status: 200, body: { ok: true } })
    expect(calls.confirmed).toEqual(['192036465'])
    expect(calls.emails).toEqual(['192036465'])
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('late stock confirmation order=order-uuid-1'))
  })

  it('flags every candidate when the order reference is ambiguous', async () => {
    const found = [order({ id: 'order-a' }), order({ id: 'order-b' })]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(paymobSampleTransaction())

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result).toEqual({ status: 200, body: { ok: true, manual_review: 'ambiguous_order' } })
    expect(calls.flagged.map((f) => f.orderId)).toEqual(['order-a', 'order-b'])
    expect(calls.flagged[0].note).toContain('manual_review:ambiguous_order_ref ref=217503754')
    expect(calls.confirmed).toEqual([])
  })

  it('ignores a callback for an unknown order', async () => {
    const { deps, calls } = makeDeps([])
    const { body, hmac } = delivery(paymobSampleTransaction())

    const result = await processPaymobCallback({ body, hmac, deps })

    expect(result).toEqual({ status: 200, body: { ok: true, ignored: true } })
    expect(calls.events).toHaveLength(1)
    expect(calls.attached).toEqual([])
  })

  it('stores only the audit allowlist — no name, phone, email or masked PAN', async () => {
    const found = [order()]
    const { deps, calls } = makeDeps(found)
    const { body, hmac } = delivery(paymobSampleTransaction({ merchantOrderId: found[0].order_number }))

    await processPaymobCallback({ body, hmac, deps })

    const payload = calls.events[0].payload
    const serialized = JSON.stringify(payload)
    expect(serialized).not.toContain('2346')
    expect(serialized).not.toContain('+201125773493')
    expect(serialized).not.toContain('dumy@dumy.com')
    expect(serialized).not.toContain('pan')
    expect(payload).toMatchObject({
      transaction_id: 192036465,
      amount_cents: 100000,
      currency: 'EGP',
      success: true,
      is_refunded: false,
      order: { id: 217503754, merchant_order_id: found[0].order_number },
    })
    expect(payload).not.toHaveProperty('payment_key_claims')
    expect(payload).not.toHaveProperty('order.shipping_data')
  })
})

describe('Paymob callback helpers', () => {
  it('classifies outcomes from the documented flags', () => {
    expect(classifyPaymobCallback(paymobSampleTransaction())).toBe('success')
    expect(classifyPaymobCallback(paymobSampleTransaction({ isRefunded: true }))).toBe('refunded')
    expect(classifyPaymobCallback(paymobSampleTransaction({ isVoided: true }))).toBe('voided')
    expect(classifyPaymobCallback(paymobSampleTransaction({ isCaptured: true }))).toBe('capture')
    expect(classifyPaymobCallback(paymobSampleTransaction({ isAuth: true }))).toBe('authorization')
    expect(classifyPaymobCallback(paymobSampleTransaction({ pending: true }))).toBe('pending')
    expect(classifyPaymobCallback(paymobSampleTransaction({ success: false }))).toBe('failed')
    // A failed refund attempt is a failure, not a refund.
    expect(classifyPaymobCallback(paymobSampleTransaction({ success: false, isRefunded: true }))).toBe('failed')
  })

  it('converts order totals to integer cents without float maths', () => {
    expect(toCents('1000.00')).toBe(100000)
    expect(toCents('1000')).toBe(100000)
    expect(toCents('99.9')).toBe(9990)
    expect(toCents(1234.56)).toBe(123456)
    expect(toCents(0)).toBe(0)
    expect(toCents('100.005')).toBeNull()
    expect(toCents('-1.00')).toBeNull()
    expect(toCents(null)).toBeNull()
    expect(callbackCents(100000)).toBe(100000)
    expect(callbackCents('100000')).toBe(100000)
    expect(callbackCents('1000.00')).toBeNull()
    expect(callbackCents(-5)).toBeNull()
  })
})
