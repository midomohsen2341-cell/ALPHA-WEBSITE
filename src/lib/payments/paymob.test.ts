import crypto from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { paymobHmacFields, paymobHmacInput, verifyPaymobHmac } from './paymob'
import { paymobSampleTransaction } from './paymob.fixtures'

const SECRET = 'test_hmac_secret_alpha'

/**
 * Paymob's published worked example
 * (https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback):
 * the sample transaction backing `paymobSampleTransaction()` must produce this
 * exact concatenated string. Paymob also publishes a digest for it
 * (fa8ac0b7…d2e79930) but the secret behind it is not published, so the string
 * is what we can pin; the digest below is computed with our own test secret.
 */
const PUBLISHED_INPUT =
  '1000002024-06-13T11:33:44.592345EGPfalsefalse1920364654097558truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue'

function sign(obj: Record<string, unknown>, secret = SECRET) {
  return crypto.createHmac('sha512', secret).update(paymobHmacInput(obj)).digest('hex')
}

describe('Paymob HMAC verification', () => {
  beforeEach(() => {
    process.env.PAYMOB_HMAC_SECRET = SECRET
  })

  it("builds Paymob's published HMAC input byte for byte from the published sample", () => {
    expect(paymobHmacFields).toHaveLength(20)
    expect(paymobHmacInput(paymobSampleTransaction())).toBe(PUBLISHED_INPUT)
  })

  it('accepts a callback signed with the configured secret over that sample', () => {
    const obj = paymobSampleTransaction()
    expect(verifyPaymobHmac(obj, sign(obj))).toBe(true)
  })

  it('rejects an invalid HMAC', () => {
    expect(verifyPaymobHmac(paymobSampleTransaction(), 'deadbeef')).toBe(false)
  })

  it('rejects a tampered payload (altered success or amount)', () => {
    const obj = paymobSampleTransaction()
    const hmac = sign(obj)
    expect(verifyPaymobHmac(paymobSampleTransaction({ success: false }), hmac)).toBe(false)
    expect(verifyPaymobHmac(paymobSampleTransaction({ amountCents: 999999 }), hmac)).toBe(false)
    expect(verifyPaymobHmac(paymobSampleTransaction({ currency: 'USD' }), hmac)).toBe(false)
    expect(verifyPaymobHmac(paymobSampleTransaction({ merchantOrderId: 'AEG-20260101-AAAAAA' }), hmac)).toBe(
      // merchant_order_id is not one of the 20 signed fields.
      true,
    )
  })

  it('rejects when the secret is missing', () => {
    process.env.PAYMOB_HMAC_SECRET = ''
    const obj = paymobSampleTransaction()
    expect(verifyPaymobHmac(obj, sign(obj))).toBe(false)
  })

  it('rejects an empty HMAC', () => {
    expect(verifyPaymobHmac(paymobSampleTransaction(), '')).toBe(false)
  })
})
