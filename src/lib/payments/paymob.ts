import crypto from 'crypto'
import type { PaymentGateway, PaymentIntent, PaymentMethod } from './types'

/**
 * Paymob (Accept) integration - sandbox/live controlled by env vars.
 * Env vars (keep in .env.local / server env, NEVER commit secrets):
 *   PAYMOB_API_KEY            - API key from Paymob dashboard
 *   PAYMOB_HMAC_SECRET        - HMAC secret for webhook verification
 *   PAYMOB_CARD_INTEGRATION_ID / PAYMOB_MEEZA_INTEGRATION_ID / PAYMOB_WALLET_INTEGRATION_ID
 *   PAYMOB_IFRAME_ID          - iframe id for card/Meeza
 *   NEXT_PUBLIC_SITE_URL      - used for return/callback URLs
 * Sandbox test steps: see PAYMOB_SANDBOX.md (or README notes in summary).
 */
const BASE = 'https://accept.paymob.com/api'

function env(name: string) {
  return process.env[name]?.trim() || ''
}

function integrationIdFor(method: PaymentMethod) {
  if (method === 'paymob_card') return env('PAYMOB_CARD_INTEGRATION_ID')
  if (method === 'paymob_meeza') return env('PAYMOB_MEEZA_INTEGRATION_ID')
  if (method === 'paymob_wallet') return env('PAYMOB_WALLET_INTEGRATION_ID')
  return ''
}

export function isPaymobConfigured(method?: PaymentMethod) {
  if (!env('PAYMOB_API_KEY') || !env('PAYMOB_HMAC_SECRET')) return false
  if (method && method !== 'cod') return Boolean(integrationIdFor(method) && env('PAYMOB_IFRAME_ID'))
  return Boolean(env('PAYMOB_IFRAME_ID'))
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`Paymob ${path} failed: ${res.status} ${await res.text().catch(() => '')}`)
  return (await res.json()) as T
}

export const paymobGateway: PaymentGateway = {
  name: 'paymob',
  async createIntent(input): Promise<PaymentIntent> {
    const apiKey = env('PAYMOB_API_KEY')
    const integrationId = integrationIdFor(input.method)
    const iframeId = env('PAYMOB_IFRAME_ID')
    if (!apiKey || !integrationId || !iframeId) {
      throw new Error('Paymob is not configured. Set PAYMOB_* env vars (see .env.example / PAYMOB_SANDBOX.md).')
    }

    // 1) Auth
    const auth = await post<{ token: string }>('/auth/tokens', { api_key: apiKey })
    // 2) Register order
    const order = await post<{ id: number }>('/ecommerce/orders', {
      auth_token: auth.token,
      delivery_needed: 'false',
      amount_cents: input.amountCents,
      currency: input.currency,
      merchant_order_id: input.orderNumber,
      items: [],
    })
    // 3) Payment key
    const [first, ...rest] = input.customer.name.trim().split(/\s+/)
    const billing = {
      apartment: 'NA', email: input.customer.email || 'na@example.com', floor: 'NA', first_name: first || 'NA',
      street: 'NA', building: 'NA', phone_number: input.customer.phone, shipping_method: 'NA',
      postal_code: 'NA', city: 'NA', country: 'EG', last_name: rest.join(' ') || 'NA', state: 'NA',
    }
    const key = await post<{ token: string }>('/acceptance/payment_keys', {
      auth_token: auth.token,
      amount_cents: input.amountCents,
      expiration: 3600,
      order_id: order.id,
      billing_data: billing,
      currency: input.currency,
      integration_id: Number(integrationId),
      lock_order_when_paid: 'true',
    })

    const iframeUrl = `https://accept.paymob.com/api/acceptance/iframes/${iframeId}?payment_token=${encodeURIComponent(key.token)}`
    return { provider: 'paymob', method: input.method, iframeUrl, redirectUrl: iframeUrl, reference: String(order.id) }
  },
}

/**
 * The 20 callback fields, in Paymob's documented HMAC order. Do not reorder:
 * https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback
 */
export const paymobHmacFields = [
  'amount_cents','created_at','currency','error_occured','has_parent_transaction','id',
  'integration_id','is_3d_secure','is_auth','is_capture','is_refunded','is_standalone_payment',
  'is_voided','order.id','owner','pending','source_data.pan','source_data.sub_type','source_data.type','success',
] as const

/**
 * The exact string Paymob signs: the field values concatenated in the order
 * above, booleans lowercased, missing values as the empty string.
 * Pinned to Paymob's published sample in paymob.test.ts.
 */
export function paymobHmacInput(obj: Record<string, unknown>): string {
  const get = (path: string) => {
    const parts = path.split('.')
    let cur: unknown = obj
    for (const p of parts) cur = (cur as Record<string, unknown> | null)?.[p]
    if (cur === true) return 'true'
    if (cur === false) return 'false'
    return cur == null ? '' : String(cur)
  }
  return paymobHmacFields.map(get).join('')
}

/** Verify Paymob transaction callback/webhook HMAC (transaction object). */
export function verifyPaymobHmac(obj: Record<string, unknown>, receivedHmac: string): boolean {
  const secret = env('PAYMOB_HMAC_SECRET')
  if (!secret || !receivedHmac) return false
  const calc = crypto.createHmac('sha512', secret).update(paymobHmacInput(obj)).digest('hex')
  try {
    return crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(receivedHmac))
  } catch {
    return false
  }
}
