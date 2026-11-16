import type { PaymentGateway } from './types'

export const codGateway: PaymentGateway = {
  name: 'cod',
  async createIntent() {
    return { provider: 'cod', method: 'cod' }
  },
}
