import { describe, expect, it } from 'vitest'
import { can, isStaffRole, STAFF_ROLES } from './roles'

describe('admin capability matrix', () => {
  it('recognises only staff roles', () => {
    expect(STAFF_ROLES).toEqual(['admin', 'editor', 'support'])
    expect(isStaffRole('admin')).toBe(true)
    expect(isStaffRole('editor')).toBe(true)
    expect(isStaffRole('support')).toBe(true)
    expect(isStaffRole('customer')).toBe(false)
    expect(isStaffRole(null)).toBe(false)
    expect(isStaffRole(undefined)).toBe(false)
  })

  it('lets only admin and editor manage catalogue and settings', () => {
    expect(can.manageCatalogue('admin')).toBe(true)
    expect(can.manageCatalogue('editor')).toBe(true)
    expect(can.manageCatalogue('support')).toBe(false)

    expect(can.manageSettings('admin')).toBe(true)
    expect(can.manageSettings('editor')).toBe(false)
    expect(can.manageSettings('support')).toBe(false)
  })

  it('keeps staff roles, audit and role assignment admin-only', () => {
    expect(can.manageStaff('editor')).toBe(false)
    expect(can.manageStaff('support')).toBe(false)
    expect(can.viewAudit('editor')).toBe(false)
    expect(can.viewAudit('support')).toBe(false)
    expect(can.viewAudit('admin')).toBe(true)
  })

  it('allows every staff role to fulfil orders and answer messages', () => {
    for (const role of STAFF_ROLES) {
      expect(can.viewOrders(role)).toBe(true)
      expect(can.handleMessages(role)).toBe(true)
    }
  })

  it('exposes no capability for a customer', () => {
    const role = 'customer' as unknown as (typeof STAFF_ROLES)[number]
    for (const check of Object.values(can)) {
      // A customer never reaches these helpers (the session check rejects them
      // first), but the matrix must still answer false rather than true.
      expect(check(role)).toBe(false)
    }
  })
})
