/**
 * The `INVENTORY_LEDGER` switch.
 *
 * The ledger ships as an expand migration: the tables and RPCs can be applied
 * while the current checkout code is still live. The TypeScript side only uses
 * them when this flag is `1`, so code and migration never have to land in the
 * same minute and a rollback is a variable change, not a deploy.
 *
 * Default is off, and anything other than the literal `1` counts as off.
 */
export const INVENTORY_LEDGER_FLAG = 'INVENTORY_LEDGER'

export function inventoryLedgerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env[INVENTORY_LEDGER_FLAG] ?? '').trim() === '1'
}
