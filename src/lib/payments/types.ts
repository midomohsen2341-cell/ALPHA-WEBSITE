export type PaymentMethod = 'cod' | 'paymob_card' | 'paymob_meeza' | 'paymob_wallet'

export type PaymentIntent = {
  provider: 'cod' | 'paymob'
  method: PaymentMethod
  /** For redirect/iframe flows */
  redirectUrl?: string
  iframeUrl?: string
  clientSecret?: string
  reference?: string
}

export type PaymentGateway = {
  name: string
  createIntent(input: {
    orderId: string
    orderNumber: string
    amountCents: number
    currency: string
    method: PaymentMethod
    customer: { name: string; email?: string | null; phone: string }
    locale: 'en' | 'ar'
    returnUrl: string
  }): Promise<PaymentIntent>
}

export type WebhookResult =
  | { ok: true; orderId?: string; transactionId?: string; duplicate?: boolean }
  | { ok: false; status: number; error: string }
