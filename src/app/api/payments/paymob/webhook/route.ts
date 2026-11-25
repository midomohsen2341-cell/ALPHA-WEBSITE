import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSupabaseConfigured } from '@/lib/supabase/config'
import { verifyPaymobHmac } from '@/lib/payments/paymob'
import { sendOrderStatusEmail } from '@/lib/commerce/email'
import { inventoryLedgerEnabled } from '@/lib/inventory/flag'
import { confirmOrderStock, releaseOrderStock } from '@/lib/inventory/server'

export async function POST(req: Request) {
  if (!isSupabaseConfigured()) return NextResponse.json({ ok: false }, { status: 503 })
  try {
    const body = await req.json().catch(() => ({}))
    const obj = body?.obj || body?.transaction || body
    const hmac = req.headers.get('hmac') || body?.hmac || (new URL(req.url).searchParams.get('hmac') ?? '')
    if (!obj || typeof obj !== 'object') return NextResponse.json({ ok: false, error: 'bad_payload' }, { status: 400 })

    // Verify signature (Paymob HMAC)
    if (!verifyPaymobHmac(obj as Record<string, unknown>, String(hmac))) {
      return NextResponse.json({ ok: false, error: 'invalid_hmac' }, { status: 401 })
    }

    const txId = String(obj.id ?? '')
    const success = obj.success === true || obj.success === 'true'
    const merchantOrderId = obj?.order?.merchant_order_id || obj?.merchant_order_id || ''
    const paymobOrderId = String(obj?.order?.id ?? '')
    const eventKey = `transaction:${txId}:${success ? 'success' : 'failed'}`

    const admin = createAdminClient()

    // Idempotency: unique provider+event_key
    const { error: evErr } = await admin.from('payment_events').insert({
      provider: 'paymob',
      event_key: eventKey,
      payload: body,
      order_id: null,
    })
    if (evErr) {
      // duplicate => already processed
      if ((evErr as any).code === '23505' || String(evErr.message).includes('duplicate')) {
        return NextResponse.json({ ok: true, duplicate: true })
      }
      return NextResponse.json({ ok: false, error: 'event_store' }, { status: 500 })
    }

    // Resolve order
    let order: any = null
    if (merchantOrderId) {
      const { data } = await admin.from('orders').select('*').eq('order_number', merchantOrderId).maybeSingle()
      order = data
    }
    if (!order && paymobOrderId) {
      const { data } = await admin.from('orders').select('*').eq('paymob_order_id', paymobOrderId).maybeSingle()
      order = data
    }
    if (!order) {
      await admin.from('payment_events').update({ order_id: null }).eq('provider', 'paymob').eq('event_key', eventKey)
      return NextResponse.json({ ok: true, ignored: true })
    }

    await admin.from('payment_events').update({ order_id: order.id }).eq('provider', 'paymob').eq('event_key', eventKey)

    if (success) {
      // Idempotent stock commit (no double deduction). With the ledger on, the
      // confirmation turns the 30-minute hold into a sale in one transaction.
      // A payment that arrives after that hold was released is still honoured:
      // the RPC sells free stock and reports `late_confirm`.
      const ledger = inventoryLedgerEnabled()
      const commitResult = ledger
        ? await confirmOrderStock(order.id)
        : ((await admin.rpc('commit_order_stock', { p_order_id: order.id })).data as any)
      const commit = ledger ? { ok: commitResult.ok, error: commitResult.ok ? undefined : commitResult.error } : commitResult
      if ((commit as any)?.ok === false && !String((commit as any)?.error || '').includes('idempotent')) {
        // Stock cannot cover a payment that already succeeded: keep the order
        // visible for a human instead of dropping it silently.
        const reason = String((commit as any)?.error || 'unknown')
        console.error(`[paymob] stock commit failed order=${order.id} tx=${txId} error=${reason}`)
        await admin
          .from('orders')
          .update({
            payment_status: 'paid',
            paymob_transaction_id: txId,
            notes: `stock_commit_failed:${reason}:manual_review`,
          })
          .eq('id', order.id)
        await admin.from('order_status_history').insert({
          order_id: order.id,
          from_status: order.status,
          to_status: order.status,
          note: `Paid but stock could not be committed (${reason}) — manual review required (tx ${txId})`,
          actor: 'webhook',
        })
      } else {
        const late = ledger && commitResult.ok === true && commitResult.late_confirm === true
        if (late) {
          // The hold had expired or been released before the money arrived.
          // The sale is real; record that it was made without a reservation.
          console.warn(`[paymob] late stock confirmation order=${order.id} tx=${txId}`)
        }
        await admin.from('orders').update({
          status: order.status === 'pending' ? 'confirmed' : order.status,
          payment_status: 'paid',
          paymob_transaction_id: txId,
          ...(late ? { notes: 'stock_confirmed_late:reservation_already_released' } : {}),
        }).eq('id', order.id)
        await admin.from('order_status_history').insert({
          order_id: order.id,
          from_status: order.status,
          to_status: order.status === 'pending' ? 'confirmed' : order.status,
          note: late
            ? `Paymob payment confirmed after the reservation was released; stock sold as a late confirmation (tx ${txId})`
            : `Paymob payment confirmed (tx ${txId})`,
          actor: 'webhook',
        })
      }
      sendOrderStatusEmail({ to: order.customer_email, orderNumber: order.order_number, status: 'confirmed/paid', locale: order.locale === 'ar' ? 'ar' : 'en' }).catch(() => {})
    } else {
      if (inventoryLedgerEnabled()) {
        // A failed payment must not keep the units on hold.
        await releaseOrderStock(order.id, 'Paymob payment failed')
      }
      await admin.from('orders').update({ payment_status: 'failed', paymob_transaction_id: txId }).eq('id', order.id).eq('payment_status', 'pending')
    }

    return NextResponse.json({ ok: true })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'error' }, { status: 500 })
  }
}

// Paymob may also ping GET in some setups
export async function GET() {
  return NextResponse.json({ ok: true })
}
