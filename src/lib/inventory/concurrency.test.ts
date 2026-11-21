import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { applyMovement, computeAvailable, type MovementType, type StockLevel } from './ledger'

/**
 * Two layers, on purpose:
 *
 *  1. An in-memory store that serialises exactly like the SQL does (one writer
 *     at a time per product) proves the decision logic picks one winner.
 *  2. A staging integration test, skipped unless RUN_STAGING_CHECKS=1, proves
 *     the real row lock does the same. Credentials come only from
 *     `.env.staging.local`; production variables are never read here.
 */

/** A promise-chain mutex: the next write starts after the previous settles. */
class SerialStore {
  private chain: Promise<unknown> = Promise.resolve()
  level: StockLevel = { onHand: 0, reserved: 0 }
  movements: { type: MovementType; quantity: number; refId: string | null }[] = []

  constructor(onHand: number) {
    this.level = { onHand, reserved: 0 }
  }

  /** Applies one movement after every earlier one finished. */
  apply(type: MovementType, quantity: number, refId: string | null = null): Promise<{ ok: boolean; error?: string }> {
    const run = this.chain.then(() => {
      // Idempotency: the unique index equivalent.
      if (refId && this.movements.some((m) => m.refId === refId && m.type === type)) {
        return { ok: true }
      }
      const result = applyMovement(this.level, type, quantity)
      if (!result.ok) return { ok: false, error: result.error }
      this.level = result.level
      this.movements.push({ type, quantity, refId })
      return { ok: true }
    })
    this.chain = run.catch(() => undefined)
    return run
  }
}

describe('two simultaneous sales for the last unit', () => {
  it('lets exactly one succeed and leaves on-hand at zero', async () => {
    const store = new SerialStore(1)

    const [first, second] = await Promise.all([store.apply('sale', 1), store.apply('sale', 1)])

    const results = [first, second]
    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(results.filter((result) => !result.ok)).toHaveLength(1)
    expect(results.find((result) => !result.ok)?.error).toBe('insufficient_on_hand')
    expect(store.level.onHand).toBe(0)
    expect(store.movements).toHaveLength(1)
  })

  it('keeps a single reservation when two checkouts race for it', async () => {
    const store = new SerialStore(1)

    const results = await Promise.all([store.apply('reserve', 1, 'order-a'), store.apply('reserve', 1, 'order-b')])

    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(store.level).toEqual({ onHand: 1, reserved: 1 })
    expect(computeAvailable(store.level)).toBe(0)
  })

  it('counts a replayed reference once', async () => {
    const store = new SerialStore(5)
    const ref = randomUUID()

    await store.apply('sale', 2, ref)
    await store.apply('sale', 2, ref)

    expect(store.level.onHand).toBe(3)
    expect(store.movements).toHaveLength(1)
  })
})

/* -------------------------------------------------------------------------- */
/* Staging integration (opt-in)                                               */
/* -------------------------------------------------------------------------- */

function readStagingEnv(): Record<string, string> {
  const file = path.resolve(process.cwd(), '.env.staging.local')
  if (!fs.existsSync(file)) return {}
  const env: Record<string, string> = {}
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const at = line.indexOf('=')
    if (at < 1) continue
    env[line.slice(0, at).trim()] = line.slice(at + 1).trim().replace(/^['"]|['"]$/g, '')
  }
  return env
}

// Only when explicitly asked: a plain `vitest run` must not touch the network.
const staging = process.env.RUN_STAGING_CHECKS === '1' ? readStagingEnv() : {}
const stagingUrl = staging.STAGING_SUPABASE_URL ?? ''
const stagingKey = staging.STAGING_SUPABASE_SERVICE_ROLE_KEY ?? ''
const hasStaging = Boolean(stagingUrl && stagingKey)

describe.skipIf(!hasStaging)('staging: the row lock serialises concurrent sales', () => {
  const db = () => createClient(stagingUrl, stagingKey, { auth: { persistSession: false, autoRefreshToken: false } })

  async function pickProduct(): Promise<string> {
    if (staging.STAGING_TEST_PRODUCT_ID) return staging.STAGING_TEST_PRODUCT_ID
    const { data, error } = await db().from('products').select('id').order('created_at').limit(1).maybeSingle()
    if (error || !data?.id) throw new Error(`no product on staging: ${error?.message ?? 'empty catalogue'}`)
    return String(data.id)
  }

  async function levelOf(productId: string): Promise<StockLevel> {
    const { data, error } = await db().from('stock_levels').select('on_hand,reserved').eq('product_id', productId)
    if (error) throw new Error(error.message)
    return (data ?? []).reduce<StockLevel>(
      (acc, row) => ({ onHand: acc.onHand + Number(row.on_hand), reserved: acc.reserved + Number(row.reserved) }),
      { onHand: 0, reserved: 0 },
    )
  }

  async function movementCount(productId: string, type: MovementType, refId?: string): Promise<number> {
    let query = db()
      .from('stock_movements')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', productId)
      .eq('type', type)
    if (refId) query = query.eq('ref_id', refId)
    const { count } = await query
    return count ?? 0
  }

  /**
   * `adjust_stock` delegates to `apply_stock_movement`, which raises
   * `quantity_required` for a delta of 0 — so a no-op normalisation or restore
   * must never call it. Every calling test therefore checks the delta first.
   */
  async function adjust(productId: string, delta: number, reason: string): Promise<void> {
    if (delta === 0) return
    const { error } = await db().rpc('adjust_stock', {
      p_product_id: productId,
      p_quantity: delta,
      p_reason: reason,
    })
    if (error) throw new Error(`${reason}: ${error.message}`)
  }

  /**
   * Compensating adjustment back to the level this test saw on entry. Runs in
   * `finally`, tolerates the test having failed half-way, and is skipped when
   * the level is already where it was (a 0 delta would be rejected).
   */
  async function restore(productId: string, before: StockLevel, reason: string): Promise<void> {
    const now = await levelOf(productId)
    await adjust(productId, before.onHand - now.onHand, reason)
  }

  it('two concurrent sales of the last unit: one ok, one insufficient_on_hand', async () => {
    const productId = await pickProduct()
    // Read on entry: this test neither depends on nor guarantees anything about
    // the product's previous state beyond "no stale reservations".
    const before = await levelOf(productId)
    if (before.reserved !== 0) {
      throw new Error('staging product has reserved units; set STAGING_TEST_PRODUCT_ID to a clean product')
    }

    let salesBefore = 0
    try {
      // Provision exactly one sellable unit, whatever the product held before.
      await adjust(productId, 1 - before.onHand, 'integration test setup')
      salesBefore = await movementCount(productId, 'sale')

      const sale = () =>
        db().rpc('apply_stock_movement', {
          p_product_id: productId,
          p_type: 'sale',
          p_quantity: 1,
          p_reason: 'integration test concurrency',
        })

      const results = await Promise.all([sale(), sale()])
      const succeeded = results.filter((result) => !result.error)
      const failed = results.filter((result) => result.error)
      expect(succeeded).toHaveLength(1)
      expect(failed).toHaveLength(1)
      expect(failed[0].error?.message).toContain('insufficient_on_hand')

      const after = await levelOf(productId)
      expect(after.onHand).toBe(0)
      expect(await movementCount(productId, 'sale')).toBe(salesBefore + 1)

      const { data: cached } = await db().from('products').select('stock').eq('id', productId).maybeSingle()
      expect(Number(cached?.stock)).toBe(0)
    } finally {
      // This test only moves on_hand (no reservations), so a compensating
      // adjustment is the whole cleanup — and it also runs when an assertion above failed.
      await restore(productId, before, 'integration test restore')
    }
  })

  it('a replayed reference writes one movement, not two', async () => {
    const productId = await pickProduct()
    // A fresh reference per run: the unique index is (type, ref_id, product_id),
    // so reusing a constant id would replay an old run's movement instead of
    // testing anything.
    const ref = randomUUID()
    const before = await levelOf(productId)
    let reserved = false

    const reserve = () =>
      db().rpc('apply_stock_movement', {
        p_product_id: productId,
        p_type: 'reserve',
        p_quantity: 1,
        p_ref_type: 'integration_test',
        p_ref_id: ref,
        p_reason: 'integration test idempotency',
      })

    try {
      // Reserve needs one available unit; provision it instead of assuming the
      // previous test (or a previous run) left stock behind.
      await adjust(productId, 1 - (before.onHand - before.reserved), 'integration test setup')

      const first = await reserve()
      expect(first.error).toBeNull()
      reserved = true

      const second = await reserve()
      expect(second.error).toBeNull()
      // Same movement id both times, and exactly one row for the reference.
      expect(second.data).toBe(first.data)
      expect(await movementCount(productId, 'reserve', ref)).toBe(1)
    } finally {
      if (reserved) {
        const { error } = await db().rpc('apply_stock_movement', {
          p_product_id: productId,
          p_type: 'release',
          p_quantity: 1,
          p_ref_type: 'integration_test',
          p_ref_id: ref,
          p_reason: 'integration test idempotency cleanup',
        })
        if (error) throw new Error(`release cleanup: ${error.message}`)
      }
      // Even if the reserve never happened, give the product its on_hand back.
      await restore(productId, before, 'integration test cleanup')
    }
  })
})
