import crypto from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { verifyPaymobHmac } from './paymob'

const SECRET = 'test_hmac_secret_alpha'

function makeObj(over: Record<string, unknown> = {}) {
  return {
    amount_cents: '10000',
    created_at: '2026-05-01T00:00:00Z',
    currency: 'EGP',
    error_occured: false,
    has_parent_transaction: false,
    id: 123456,
    integration_id: 999,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: 777 },
    owner: 1,
    pending: false,
    source_data: { pan: '1234', sub_type: 'MasterCard', type: 'card' },
    success: true,
    ...over,
  }
}

const fields = [
  'amount_cents','created_at','currency','error_occured','has_parent_transaction','id',
  'integration_id','is_3d_secure','is_auth','is_capture','is_refunded','is_standalone_payment',
  'is_voided','order.id','owner','pending','source_data.pan','source_data.sub_type','source_data.type','success',
]

function sign(obj: Record<string, unknown>) {
  const get = (path: string) => {
    const parts = path.split('.')
    let cur: unknown = obj
    for (const p of parts) cur = (cur as Record<string, unknown> | null)?.[p]
    if (cur === true) return 'true'
    if (cur === false) return 'false'
    return cur == null ? '' : String(cur)
  }
  return crypto.createHmac('sha512', SECRET).update(fields.map(get).join('')).digest('hex')
}

describe('Paymob HMAC verification', () => {
  beforeEach(() => {
    process.env.PAYMOB_HMAC_SECRET = SECRET
  })

  it('accepts a valid HMAC', () => {
    const obj = makeObj()
    expect(verifyPaymobHmac(obj, sign(obj))).toBe(true)
  })

  it('rejects an invalid HMAC', () => {
    const obj = makeObj()
    expect(verifyPaymobHmac(obj, 'deadbeef')).toBe(false)
  })

  it('rejects a tampered payload (replay with altered success/amount is not valid)', () => {
    const obj = makeObj()
    const hmac = sign(obj)
    const tampered = makeObj({ success: false })
    expect(verifyPaymobHmac(tampered, hmac)).toBe(false)
    const tamperedAmount = makeObj({ amount_cents: '999999' })
    expect(verifyPaymobHmac(tamperedAmount, hmac)).toBe(false)
  })

  it('accepts the same valid signed payload again (signature is deterministic); webhook replay side-effects are prevented by payment_events idempotency in the handler/DB', () => {
    const obj = makeObj()
    const hmac = sign(obj)
    expect(verifyPaymobHmac(obj, hmac)).toBe(true)
    expect(verifyPaymobHmac(obj, hmac)).toBe(true)
  })

  it('rejects when secret is missing', () => {
    process.env.PAYMOB_HMAC_SECRET = ''
    const obj = makeObj()
    expect(verifyPaymobHmac(obj, sign(obj))).toBe(false)
  })
})
