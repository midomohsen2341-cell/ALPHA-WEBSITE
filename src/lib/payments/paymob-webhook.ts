import { verifyPaymobHmac } from './paymob'

/**
 * Decision logic for the Paymob transaction-processed callback.
 *
 * Deliberately free of Supabase calls: the route supplies a small port
 * (`PaymobWebhookDeps`) and the tests drive the same logic with an in-memory
 * fake. Field meanings follow Paymob's callback documentation
 * (https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/transaction-callbacks):
 *   is_refunded  the transaction has been refunded (a refund also re-delivers the
 *                parent transaction with is_refunded: true)
 *   is_voided    the transaction has been voided
 *   is_capture / is_captured  a capture of a prior authorization. Both are kept
 *                because Paymob documents both: `is_capture` is in the HMAC
 *                field list, and `is_captured` is listed under "Main keys to
 *                observe" (with `captured_amount`) on
 *                https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/transaction-callbacks
 *   is_auth      an authorization only (funds held, not taken)
 *   pending      not settled yet
 */

export type PaymobCallbackKind =
  | 'refunded'
  | 'voided'
  | 'capture'
  | 'authorization'
  | 'pending'
  | 'success'
  | 'failed'

export type PaymobOrder = {
  id: string
  order_number: string
  status: string
  total: unknown
  currency: string | null
  customer_email?: string | null
  locale?: string | null
  notes?: string | null
}

export type PaymobWebhookDeps = {
  recordEvent(input: { eventKey: string; payload: Record<string, unknown> }): Promise<{
    duplicate?: boolean
    error?: string
  }>
  attachEventToOrder(eventKey: string, orderId: string): Promise<void>
  findOrders(refs: { merchantOrderId: string; paymobOrderId: string }): Promise<PaymobOrder[]>
  confirmPaid(order: PaymobOrder, txId: string): Promise<{ ok: boolean; late?: boolean }>
  releaseFailed(order: PaymobOrder, txId: string): Promise<void>
  flagForReview(order: PaymobOrder, note: string): Promise<void>
  sendConfirmation(order: PaymobOrder, txId: string): Promise<void> | void
}

export type PaymobWebhookResult = { status: number; body: Record<string, unknown> }

type Json = Record<string, unknown>

function field(obj: Json, path: string): unknown {
  const parts = path.split('.')
  let cur: unknown = obj
  for (const p of parts) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = (cur as Json)[p]
  }
  return cur
}

function isTrue(value: unknown): boolean {
  return value === true || value === 'true'
}

/**
 * A callback is only treated as a "special" money event when it reports
 * success. A failed authorization, capture or refund attempt keeps the old
 * failure handling (release the hold, mark the payment failed).
 */
export function classifyPaymobCallback(obj: Json): PaymobCallbackKind {
  if (!isTrue(field(obj, 'success'))) return 'failed'
  if (isTrue(field(obj, 'is_refunded'))) return 'refunded'
  if (isTrue(field(obj, 'is_voided'))) return 'voided'
  if (isTrue(field(obj, 'is_capture')) || isTrue(field(obj, 'is_captured'))) return 'capture'
  if (isTrue(field(obj, 'is_auth'))) return 'authorization'
  if (isTrue(field(obj, 'pending'))) return 'pending'
  return 'success'
}

const DECIMAL = /^(\d+)(?:\.(\d{1,2}))?$/

/**
 * Convert a decimal money value (order total, numeric from the DB) to integer
 * cents without ever multiplying a float: parse the decimal string, pad the
 * fraction to two digits and add.
 */
export function toCents(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null
    return toCents(value.toFixed(2))
  }
  if (typeof value !== 'string') return null
  const match = DECIMAL.exec(value.trim())
  if (!match) return null
  const whole = Number(match[1])
  const fraction = match[2] ? Number(match[2].padEnd(2, '0')) : 0
  if (!Number.isSafeInteger(whole)) return null
  return whole * 100 + fraction
}

/** `amount_cents` is already an integer; reject decimals and anything unsafe. */
export function callbackCents(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? value : null
  }
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) ? parsed : null
}

export function normalizeCurrency(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().toUpperCase()
  return trimmed || null
}

/**
 * What we keep in `payment_events.payload`: an allowlist for audit and
 * idempotency only. No customer name, phone or email; no masked PAN; no
 * billing/shipping block; no merchant credentials or payment-key claims.
 */
export function paymobEventPayload(obj: Json): Json {
  const source = (field(obj, 'source_data') ?? {}) as Json
  const order = (field(obj, 'order') ?? {}) as Json
  return {
    transaction_id: field(obj, 'id') ?? null,
    order: {
      id: order.id ?? null,
      merchant_order_id: order.merchant_order_id ?? null,
    },
    amount_cents: field(obj, 'amount_cents') ?? null,
    currency: field(obj, 'currency') ?? null,
    success: isTrue(field(obj, 'success')),
    pending: isTrue(field(obj, 'pending')),
    is_refunded: isTrue(field(obj, 'is_refunded')),
    is_voided: isTrue(field(obj, 'is_voided')),
    is_capture: isTrue(field(obj, 'is_capture')),
    is_captured: isTrue(field(obj, 'is_captured')),
    is_auth: isTrue(field(obj, 'is_auth')),
    is_3d_secure: isTrue(field(obj, 'is_3d_secure')),
    is_standalone_payment: isTrue(field(obj, 'is_standalone_payment')),
    has_parent_transaction: isTrue(field(obj, 'has_parent_transaction')),
    parent_transaction: field(obj, 'parent_transaction') ?? null,
    refunded_amount_cents: field(obj, 'refunded_amount_cents') ?? null,
    captured_amount: field(obj, 'captured_amount') ?? null,
    created_at: field(obj, 'created_at') ?? null,
    integration_id: field(obj, 'integration_id') ?? null,
    source_data: {
      type: source.type ?? null,
      sub_type: source.sub_type ?? null,
    },
  }
}

function reviewNote(kind: PaymobCallbackKind, obj: Json, txId: string): string {
  const refunded = field(obj, 'refunded_amount_cents')
  switch (kind) {
    case 'refunded':
      return `manual_review:paymob_refund refunded_amount_cents=${refunded ?? 'null'} tx=${txId}`
    case 'voided':
      return `manual_review:paymob_void tx=${txId}`
    case 'capture':
      return `manual_review:paymob_capture tx=${txId}`
    case 'authorization':
      return `manual_review:paymob_authorization tx=${txId}`
    case 'pending':
      return `manual_review:paymob_pending tx=${txId}`
    default:
      return `manual_review:${kind} tx=${txId}`
  }
}

/**
 * Process one verified-or-not callback. Never throws on business conditions;
 * every branch answers 200 once the event is stored so Paymob stops retrying,
 * except storage/signature failures.
 */
export async function processPaymobCallback(input: {
  body: unknown
  hmac: string
  deps: PaymobWebhookDeps
}): Promise<PaymobWebhookResult> {
  const { body, hmac, deps } = input
  const raw = body as Json | null
  if (!raw || typeof raw !== 'object') return { status: 400, body: { ok: false, error: 'bad_payload' } }
  const obj = (raw.obj ?? raw.transaction ?? raw) as Json
  if (!obj || typeof obj !== 'object') return { status: 400, body: { ok: false, error: 'bad_payload' } }

  if (!verifyPaymobHmac(obj, hmac)) return { status: 401, body: { ok: false, error: 'invalid_hmac' } }

  const txId = String(field(obj, 'id') ?? '').trim()
  if (!txId) return { status: 400, body: { ok: false, error: 'bad_payload' } }

  const kind = classifyPaymobCallback(obj)
  // The outcome is part of the key: a refund or void re-delivers the parent
  // transaction, whose `transaction:<id>:success` row already exists, and it
  // must not be swallowed as a duplicate of that success.
  const eventKey = `transaction:${txId}:${kind}`
  const recorded = await deps.recordEvent({ eventKey, payload: paymobEventPayload(obj) })
  if (recorded.duplicate) return { status: 200, body: { ok: true, duplicate: true } }
  if (recorded.error) return { status: 500, body: { ok: false, error: 'event_store' } }

  const merchantOrderId = String(field(obj, 'order.merchant_order_id') ?? '').trim()
  const paymobOrderId = String(field(obj, 'order.id') ?? '').trim()
  const orders = await deps.findOrders({ merchantOrderId, paymobOrderId })

  if (orders.length === 0) return { status: 200, body: { ok: true, ignored: true } }

  if (orders.length > 1) {
    // The reference is ambiguous: confirming any of them could mark the wrong
    // order paid, so flag every candidate and leave payment state untouched.
    const ref = merchantOrderId || paymobOrderId
    for (const candidate of orders) {
      await deps.flagForReview(candidate, `manual_review:ambiguous_order_ref ref=${ref} tx=${txId}`)
    }
    console.warn(`[paymob] ambiguous order reference ref=${ref} tx=${txId} candidates=${orders.length}`)
    return { status: 200, body: { ok: true, manual_review: 'ambiguous_order' } }
  }

  const order = orders[0]
  await deps.attachEventToOrder(eventKey, order.id)

  if (kind !== 'success' && kind !== 'failed') {
    // Refunds, voids, captures, authorizations and pending payments never
    // confirm an order and never move stock. The admin refund action is the
    // only path that returns units (it asks for a reason).
    console.warn(`[paymob] manual review order=${order.id} tx=${txId} reason=${kind}`)
    await deps.flagForReview(order, reviewNote(kind, obj, txId))
    return { status: 200, body: { ok: true, manual_review: kind } }
  }

  if (kind === 'failed') {
    await deps.releaseFailed(order, txId)
    return { status: 200, body: { ok: true } }
  }

  const amountCents = callbackCents(field(obj, 'amount_cents'))
  const orderCents = toCents(order.total)
  if (amountCents === null || orderCents === null || amountCents !== orderCents) {
    console.warn(`[paymob] amount mismatch order=${order.id} tx=${txId}`)
    await deps.flagForReview(
      order,
      `manual_review:amount_mismatch callback_cents=${amountCents ?? 'unparsable'} order_cents=${
        orderCents ?? 'unparsable'
      } tx=${txId}`,
    )
    return { status: 200, body: { ok: true, manual_review: 'amount_mismatch' } }
  }

  const callbackCurrency = normalizeCurrency(field(obj, 'currency'))
  const orderCurrency = normalizeCurrency(order.currency ?? 'EGP')
  if (callbackCurrency === null || callbackCurrency !== orderCurrency) {
    console.warn(`[paymob] currency mismatch order=${order.id} tx=${txId}`)
    await deps.flagForReview(
      order,
      `manual_review:currency_mismatch callback_currency=${
        callbackCurrency ?? 'unparsable'
      } order_currency=${orderCurrency ?? 'unknown'} tx=${txId}`,
    )
    return { status: 200, body: { ok: true, manual_review: 'currency_mismatch' } }
  }

  const commit = await deps.confirmPaid(order, txId)
  if (commit.late) console.warn(`[paymob] late stock confirmation order=${order.id} tx=${txId}`)
  await deps.sendConfirmation(order, txId)
  return { status: 200, body: { ok: true } }
}
