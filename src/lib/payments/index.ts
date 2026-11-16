import type { PaymentGateway, PaymentMethod } from './types'
import { codGateway } from './cod'
import { paymobGateway } from './paymob'

export function gatewayFor(method: PaymentMethod): PaymentGateway {
  if (method === 'cod') return codGateway
  return paymobGateway
}
