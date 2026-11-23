import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import type { MovementType } from './ledger'

/**
 * Server-only wrapper around the inventory RPCs.
 *
 * Every function here goes through the service-role client: the SQL functions
 * are granted to `service_role` only (migration 20261120000001), so a browser
 * can never call them. Nothing in this module is imported by client code.
 *
 * The RPCs return either `jsonb` (`{ ok, error }`) or the new movement id. A
 * Postgres exception surfaces as a PostgREST error whose message starts with
 * our code (`insufficient_stock`, `reason_required`, …); `normalizeError`
 * strips the payload so callers branch on a stable string.
 */

export type LedgerFailure = { ok: false; error: string }
export type LedgerResult = { ok: true } | LedgerFailure
export type LedgerResultWith<T> = ({ ok: true } & T) | LedgerFailure

const KNOWN_ERRORS = [
  'insufficient_stock',
  'insufficient_reserved',
  'insufficient_on_hand',
  'reserved_exceeds_on_hand',
  'quantity_required',
  'quantity_must_be_positive',
  'reason_required',
  'order_not_found',
  'already_committed',
  'reservation_already_released',
  'not_committed',
  'warehouse_not_found',
  'unsupported_movement_type',
] as const

/** Turns `insufficient_stock:AEG-1` or a driver message into a stable code. */
export function normalizeError(message: string | null | undefined): string {
  const text = String(message ?? '').trim()
  if (!text) return 'ledger_failed'
  for (const code of KNOWN_ERRORS) {
    if (text.includes(code)) return code
  }
  return text
}

type JsonRpc = { ok?: boolean; error?: string; idempotent?: boolean; late_confirm?: boolean }

type JsonResult = { idempotent?: boolean; late_confirm?: boolean }

function unwrapJson(data: unknown): LedgerResultWith<JsonResult> {
  const row = (data ?? null) as JsonRpc | null
  if (!row || row.ok !== true) return { ok: false, error: normalizeError(row?.error) }
  const result: { ok: true } & JsonResult = { ok: true }
  if (typeof row.idempotent === 'boolean') result.idempotent = row.idempotent
  if (typeof row.late_confirm === 'boolean') result.late_confirm = row.late_confirm
  return result
}

function client() {
  return createAdminClient()
}

/** Reserves every line of an order. All-or-nothing. */
export async function reserveOrderStock(orderId: string): Promise<LedgerResult> {
  try {
    const { data, error } = await client().rpc('reserve_order_stock', { p_order_id: orderId })
    if (error) return { ok: false, error: normalizeError(error.message) }
    return unwrapJson(data)
  } catch (error) {
    return { ok: false, error: normalizeError((error as Error).message) }
  }
}

/**
 * Turns reservations into `sale` movements. Idempotent per order.
 *
 * `late_confirm` is true when the payment arrived after the hold was already
 * released and the sale was made against free stock instead.
 */
export async function confirmOrderStock(orderId: string): Promise<LedgerResultWith<JsonResult>> {
  try {
    const { data, error } = await client().rpc('confirm_order_stock', { p_order_id: orderId })
    if (error) return { ok: false, error: normalizeError(error.message) }
    return unwrapJson(data)
  } catch (error) {
    return { ok: false, error: normalizeError((error as Error).message) }
  }
}

/** Frees reservations for an order that will never be paid. */
export async function releaseOrderStock(orderId: string, reason: string): Promise<LedgerResult> {
  try {
    const { data, error } = await client().rpc('release_order_stock', {
      p_order_id: orderId,
      p_reason: reason,
    })
    if (error)     return { ok: false, error: normalizeError(error.message) }
    return unwrapJson(data)
  } catch (error) {
    return { ok: false, error: normalizeError((error as Error).message) }
  }
}

/**
 * Manual customer return. Called by the admin action only, never by checkout,
 * because the decision to put stock back follows a physical inspection.
 */
export async function returnOrderStock(orderId: string, reason: string): Promise<LedgerResult> {
  try {
    const { data, error } = await client().rpc('return_order_stock', {
      p_order_id: orderId,
      p_reason: reason,
    })
    if (error) return { ok: false, error: normalizeError(error.message) }
    return unwrapJson(data)
  } catch (error) {
    return { ok: false, error: normalizeError((error as Error).message) }
  }
}

/**
 * Adjusted on-hand by a signed delta. The reason is mandatory; the ledger keeps
 * it forever, so a vague reason is worse than a rejected adjustment.
 */
export async function adjustStock(input: {
  productId: string
  delta: number
  reason: string
  warehouseId?: string | null
  createdBy?: string | null
}): Promise<LedgerResultWith<{ movementId: string }>> {
  try {
    const { data, error } = await client().rpc('adjust_stock', {
      p_product_id: input.productId,
      p_quantity: input.delta,
      p_reason: input.reason,
      p_warehouse_id: input.warehouseId ?? null,
      p_created_by: input.createdBy ?? null,
    })
    if (error) return { ok: false, error: normalizeError(error.message) }
    if (!data) return { ok: false, error: 'ledger_failed' }
    return { ok: true, movementId: String(data) }
  } catch (error) {
    return { ok: false, error: normalizeError((error as Error).message) }
  }
}

/** Raw movement, used by later phases (purchase receipts, damage reports). */
export async function applyStockMovement(input: {
  productId: string
  type: MovementType
  quantity: number
  warehouseId?: string | null
  unitCost?: number | null
  refType?: string | null
  refId?: string | null
  reason?: string | null
  createdBy?: string | null
}): Promise<LedgerResultWith<{ movementId: string }>> {
  try {
    const { data, error } = await client().rpc('apply_stock_movement', {
      p_product_id: input.productId,
      p_type: input.type,
      p_quantity: input.quantity,
      p_warehouse_id: input.warehouseId ?? null,
      p_unit_cost: input.unitCost ?? null,
      p_ref_type: input.refType ?? null,
      p_ref_id: input.refId ?? null,
      p_reason: input.reason ?? null,
      p_created_by: input.createdBy ?? null,
    })
    if (error) return { ok: false, error: normalizeError(error.message) }
    if (!data) return { ok: false, error: 'ledger_failed' }
    return { ok: true, movementId: String(data) }
  } catch (error) {
    return { ok: false, error: normalizeError((error as Error).message) }
  }
}

/** Releases reservations older than 30 minutes. Safe to call repeatedly. */
export async function releaseExpiredReservations(limit = 50): Promise<LedgerResultWith<{ released: string[] }>> {
  try {
    const { data, error } = await client().rpc('release_expired_reservations', { p_limit: limit })
    if (error) return { ok: false, error: normalizeError(error.message) }
    const rows = (data ?? []) as { order_id: string }[]
    return { ok: true, released: rows.map((row) => row.order_id) }
  } catch (error) {
    return { ok: false, error: normalizeError((error as Error).message) }
  }
}
