import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { processPaymobCallback, type PaymobOrder, type PaymobWebhookDeps } from '@/lib/payments/paymob-webhook'
import { appendOrderNote } from '@/lib/payments/order-notes'
import { sendOrderStatusEmail } from '@/lib/commerce/email'
import { inventoryLedgerEnabled } from '@/lib/inventory/flag'
import { confirmOrderStock, releaseOrderStock } from '@/lib/inventory/server'

type OrderRow = PaymobOrder & Record<string, unknown>
type Admin = ReturnType<typeof createAdminClient>

/**
 * Read the current notes and return them with `note` appended. Reading first
 * keeps earlier notes (including ones an admin typed) and skips a flag that is
 * already recorded; `appendOrderNote` also bounds the column length.
 */
async function nextOrderNotes(admin: Admin, order: PaymobOrder, note: string): Promise<string> {
  const { data } = await admin.from('orders').select('notes').eq('id', order.id).maybeSingle()
  const fresh = data ? ((data as { notes?: string | null }).notes ?? null) : (order.notes ?? null)
  return appendOrderNote(fresh, note)
}

function makeDeps(admin: Admin): PaymobWebhookDeps {
  return {
    async recordEvent({ eventKey, payload }) {
      const { error } = await admin.from('payment_events').insert({
        provider: 'paymob',
        event_key: eventKey,
        payload,
        order_id: null,
      })
      if (!error) return {}
      if ((error as { code?: string }).code === '23505' || String(error.message).includes('duplicate')) {
        return { duplicate: true }
      }
      return { error: 'event_store' }
    },

    async attachEventToOrder(eventKey, orderId) {
      await admin.from('payment_events').update({ order_id: orderId }).eq('provider', 'paymob').eq('event_key', eventKey)
    },

    async findOrders({ merchantOrderId, paymobOrderId }) {
      // Two references can point at the same order; the caller requires exactly
      // one distinct order, so both lookups are limited to two rows.
      const rows: OrderRow[] = []
      if (merchantOrderId) {
        const { data } = await admin.from('orders').select('*').eq('order_number', merchantOrderId).limit(2)
        if (data) rows.push(...(data as OrderRow[]))
      }
      if (paymobOrderId) {
        const { data } = await admin.from('orders').select('*').eq('paymob_order_id', paymobOrderId).limit(2)
        if (data) rows.push(...(data as OrderRow[]))
      }
      const byId = new Map(rows.map((row) => [row.id, row]))
      return [...byId.values()]
    },

    async confirmPaid(order, txId) {
      // Idempotent stock commit (no double deduction). With the ledger on, the
      // confirmation turns the 30-minute hold into a sale in one transaction.
      // A payment that arrives after that hold was released is still honoured:
      // the RPC sells free stock and reports `late_confirm`.
      const ledger = inventoryLedgerEnabled()
      const commitResult = ledger
        ? await confirmOrderStock(order.id)
        : ((await admin.rpc('commit_order_stock', { p_order_id: order.id })).data as any)
      const commit = ledger
        ? { ok: commitResult.ok, error: commitResult.ok ? undefined : commitResult.error, late: commitResult.late_confirm === true }
        : commitResult
      if ((commit as any)?.ok === false && !String((commit as any)?.error || '').includes('idempotent')) {
        // Stock cannot cover a payment that already succeeded: keep the order
        // visible for a human instead of dropping it silently.
        const reason = String((commit as any)?.error || 'unknown')
        console.error(`[paymob] stock commit failed order=${order.id} tx=${txId} error=${reason}`)
        const notes = await nextOrderNotes(admin, order, `stock_commit_failed:${reason}:manual_review`)
        await admin
          .from('orders')
          .update({
            payment_status: 'paid',
            paymob_transaction_id: txId,
            notes,
          })
          .eq('id', order.id)
        await admin.from('order_status_history').insert({
          order_id: order.id,
          from_status: order.status,
          to_status: order.status,
          note: `Paid but stock could not be committed (${reason}) — manual review required (tx ${txId})`,
          actor: 'webhook',
        })
        return { ok: false }
      }

      const late = ledger && commitResult.ok === true && commitResult.late_confirm === true
      const lateNotes = late
        ? await nextOrderNotes(admin, order, 'stock_confirmed_late:reservation_already_released')
        : null
      await admin
        .from('orders')
        .update({
          status: order.status === 'pending' ? 'confirmed' : order.status,
          payment_status: 'paid',
          paymob_transaction_id: txId,
          ...(lateNotes ? { notes: lateNotes } : {}),
        })
        .eq('id', order.id)
      await admin.from('order_status_history').insert({
        order_id: order.id,
        from_status: order.status,
        to_status: order.status === 'pending' ? 'confirmed' : order.status,
        note: late
          ? `Paymob payment confirmed after the reservation was released; stock sold as a late confirmation (tx ${txId})`
          : `Paymob payment confirmed (tx ${txId})`,
        actor: 'webhook',
      })
      return { ok: true, late }
    },

    async releaseFailed(order, txId) {
      if (inventoryLedgerEnabled()) {
        // A failed payment must not keep the units on hold.
        await releaseOrderStock(order.id, 'Paymob payment failed')
      }
      await admin
        .from('orders')
        .update({ payment_status: 'failed', paymob_transaction_id: txId })
        .eq('id', order.id)
        .eq('payment_status', 'pending')
    },

    async flagForReview(order, note) {
      const notes = await nextOrderNotes(admin, order, note)
      const { error } = await admin.from('orders').update({ notes }).eq('id', order.id)
      if (error) {
        console.error(`[paymob] could not flag order=${order.id} for review error=${error.code ?? 'unknown'}`)
        return
      }
      await admin.from('order_status_history').insert({
        order_id: order.id,
        from_status: order.status,
        to_status: order.status,
        note: `Payment webhook needs manual review — ${note}`,
        actor: 'webhook',
      })
    },

    async sendConfirmation(order) {
      sendOrderStatusEmail({
        to: order.customer_email,
        orderNumber: order.order_number,
        status: 'confirmed/paid',
        locale: order.locale === 'ar' ? 'ar' : 'en',
      }).catch(() => {})
    },
  }
}

export async function POST(req: Request) {
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: false }, { status: 503 })
  try {
    const body = await req.json().catch(() => ({}))
    const hmac = req.headers.get('hmac') || body?.hmac || (new URL(req.url).searchParams.get('hmac') ?? '')
    const admin = createAdminClient()
    const result = await processPaymobCallback({ body, hmac: String(hmac), deps: makeDeps(admin) })
    return NextResponse.json(result.body, { status: result.status })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'error' }, { status: 500 })
  }
}

// Paymob may also ping GET in some setups
export async function GET() {
  return NextResponse.json({ ok: true })
}
