/**
 * Paymob's published transaction-processed callback sample, trimmed to the
 * fields the integration reads. Values are exactly as published at
 * https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback
 * (customer name, phone, email, billing and shipping blocks are kept in a
 * reduced form because they are the PII the webhook must not persist).
 *
 * Published HMAC input for this sample (byte for byte):
 * 1000002024-06-13T11:33:44.592345EGPfalsefalse1920364654097558truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue
 */

export type PaymobSample = Record<string, unknown>

export function paymobSampleTransaction(overrides: {
  amountCents?: number | string
  currency?: string
  success?: boolean
  pending?: boolean
  isRefunded?: boolean
  isVoided?: boolean
  isCapture?: boolean
  isCaptured?: boolean
  isAuth?: boolean
  merchantOrderId?: string | null
  orderId?: number | string
} = {}): PaymobSample {
  const orderId = overrides.orderId ?? 217503754
  return {
    id: 192036465,
    pending: overrides.pending ?? false,
    amount_cents: overrides.amountCents ?? 100000,
    success: overrides.success ?? true,
    is_auth: overrides.isAuth ?? false,
    is_capture: overrides.isCapture ?? false,
    is_standalone_payment: true,
    is_voided: overrides.isVoided ?? false,
    is_refunded: overrides.isRefunded ?? false,
    is_3d_secure: true,
    integration_id: 4097558,
    profile_id: 164295,
    has_parent_transaction: false,
    order: {
      id: orderId,
      amount_cents: 100000,
      currency: 'EGP',
      merchant_order_id: overrides.merchantOrderId ?? null,
      shipping_data: {
        first_name: 'dumy',
        last_name: 'dumy',
        email: 'dumy@dumy.com',
        phone_number: '+201125773493',
      },
    },
    created_at: '2024-06-13T11:33:44.592345',
    currency: overrides.currency ?? 'EGP',
    source_data: { pan: '2346', type: 'card', tenure: null, sub_type: 'MasterCard' },
    owner: 302852,
    error_occured: false,
    is_live: false,
    refunded_amount_cents: null,
    captured_amount: null,
    is_captured: overrides.isCaptured ?? false,
    parent_transaction: null,
    payment_key_claims: {
      user_id: 302852,
      currency: 'EGP',
      order_id: orderId,
      amount_cents: 100000,
      billing_data: {
        first_name: 'dumy',
        last_name: 'dumy',
        email: 'dumy@dumy.com',
        phone_number: '+201125773493',
      },
    },
  }
}
