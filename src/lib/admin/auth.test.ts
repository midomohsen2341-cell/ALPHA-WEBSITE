import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  isSupabaseConfigured: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({ createClient: mocks.createClient }))
vi.mock('@/lib/supabase/config', () => ({
  isSupabaseConfigured: mocks.isSupabaseConfigured,
  requireSupabaseEnv: () => ({ url: 'https://test.supabase.co', anonKey: 'test' }),
}))

import { authorize, getAdminAccess } from '@/lib/admin/auth'

type Level = { currentLevel: string | null; nextLevel: string | null }

type Options = {
  user?: { id: string; email: string | null } | null
  role?: string | null
  /** The AAL payload Supabase would return for the current session token. */
  aal?: { data: Level | null; error: { message: string } | null }
  aalThrows?: boolean
}

const STAFF = { id: 'u1', email: 'staff@example.com' }
const CUSTOMER = { id: 'u2', email: 'customer@example.com' }

const aal = (currentLevel: string | null, nextLevel = currentLevel): { data: Level; error: null } => ({
  data: { currentLevel, nextLevel },
  error: null,
})

function fakeClient({ user = null, role = null, aal: level = aal('aal1'), aalThrows = false }: Options = {}) {
  const maybeSingle = vi.fn(async () => ({
    data: user ? { role, full_name: user === STAFF ? 'Staff Member' : 'Customer' } : null,
    error: null,
  }))
  return {
    auth: {
      getUser: vi.fn(async () => ({ data: { user }, error: null })),
      mfa: {
        getAuthenticatorAssuranceLevel: vi.fn(async () => {
          if (aalThrows) throw new Error('auth service unreachable')
          return level
        }),
      },
    },
    from: vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle }) }) })),
  }
}

function useClient(options?: Options) {
  const client = fakeClient(options)
  mocks.createClient.mockResolvedValue(client)
  return client
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.isSupabaseConfigured.mockReturnValue(true)
})

describe('getAdminAccess: unconfigured and anonymous', () => {
  it('reports unconfigured before touching Supabase', async () => {
    mocks.isSupabaseConfigured.mockReturnValue(false)
    await expect(getAdminAccess()).resolves.toEqual({ status: 'unconfigured' })
    expect(mocks.createClient).not.toHaveBeenCalled()
  })

  it('reports anonymous when there is no user', async () => {
    const client = useClient({ user: null })
    await expect(getAdminAccess()).resolves.toEqual({ status: 'anonymous' })
    expect(client.auth.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled()
  })
})

describe('getAdminAccess: role gate', () => {
  it('forbids a signed-in customer without asking about MFA', async () => {
    const client = useClient({ user: CUSTOMER, role: 'customer' })
    await expect(getAdminAccess()).resolves.toEqual({
      status: 'forbidden',
      email: 'customer@example.com',
      reason: 'role',
    })
    expect(client.auth.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled()
  })

  it('forbids a user with no profile row', async () => {
    useClient({ user: CUSTOMER, role: null })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'role' })
  })

  it('never routes a customer to the MFA screens, even on an aal2 session', async () => {
    useClient({ user: CUSTOMER, role: 'customer', aal: aal('aal2') })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'role' })
    useClient({ user: CUSTOMER, role: 'customer', aal: aal('aal1', 'aal2') })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'role' })
  })
})

describe('getAdminAccess: password-only staff session', () => {
  it('sends staff with no verified factor to enrollment (aal1 → aal1)', async () => {
    useClient({ user: STAFF, role: 'admin', aal: aal('aal1', 'aal1') })
    await expect(getAdminAccess()).resolves.toEqual({
      status: 'mfa_required',
      userId: 'u1',
      email: 'staff@example.com',
      next: 'enroll',
    })
  })

  it('sends staff with a verified factor to the challenge (aal1 → aal2)', async () => {
    useClient({ user: STAFF, role: 'editor', aal: aal('aal1', 'aal2') })
    await expect(getAdminAccess()).resolves.toEqual({
      status: 'mfa_required',
      userId: 'u1',
      email: 'staff@example.com',
      next: 'verify',
    })
  })

  it('does not leak a session on either MFA outcome', async () => {
    useClient({ user: STAFF, role: 'support', aal: aal('aal1', 'aal2') })
    const access = await getAdminAccess()
    expect(access.status).toBe('mfa_required')
    expect(access).not.toHaveProperty('session')
  })
})

describe('getAdminAccess: unknown or failed assurance reads are denied', () => {
  it('denies a null level', async () => {
    useClient({ user: STAFF, role: 'support', aal: aal(null, null) })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'mfa' })
  })

  it('denies an undocumented level instead of guessing', async () => {
    useClient({ user: STAFF, role: 'admin', aal: aal('aal3', 'aal3') })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'mfa' })
  })

  it('denies when aal1 is followed by an unreadable next level', async () => {
    useClient({ user: STAFF, role: 'admin', aal: aal('aal1', null) })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'mfa' })
  })

  it('fails closed when the level cannot be read', async () => {
    useClient({ user: STAFF, role: 'admin', aal: { data: null, error: { message: 'unexpected_failure' } } })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'mfa' })
  })

  it('fails closed when the call throws', async () => {
    useClient({ user: STAFF, role: 'admin', aalThrows: true })
    await expect(getAdminAccess()).resolves.toMatchObject({ status: 'forbidden', reason: 'mfa' })
  })
})

describe('getAdminAccess: verified session', () => {
  it('allows staff on a verified (aal2) session', async () => {
    useClient({ user: STAFF, role: 'admin', aal: aal('aal2', 'aal2') })
    await expect(getAdminAccess()).resolves.toEqual({
      status: 'ok',
      session: {
        userId: 'u1',
        email: 'staff@example.com',
        name: 'Staff Member',
        role: 'admin',
      },
    })
  })
})

describe('authorize', () => {
  it('inherits the MFA requirement for mutations', async () => {
    useClient({ user: STAFF, role: 'admin', aal: aal('aal1', 'aal2') })
    await expect(authorize()).resolves.toEqual({ ok: false, error: 'forbidden' })
  })

  it('refuses every mutation while enrollment is pending', async () => {
    useClient({ user: STAFF, role: 'admin', aal: aal('aal1', 'aal1') })
    await expect(authorize()).resolves.toEqual({ ok: false, error: 'forbidden' })
  })

  it('returns the session on an aal2 staff session', async () => {
    useClient({ user: STAFF, role: 'admin', aal: aal('aal2') })
    await expect(authorize(['admin'])).resolves.toMatchObject({
      ok: true,
      session: { userId: 'u1', role: 'admin' },
    })
  })

  it('still enforces the capability list after MFA', async () => {
    useClient({ user: STAFF, role: 'support', aal: aal('aal2') })
    await expect(authorize(['admin'])).resolves.toEqual({ ok: false, error: 'forbidden' })
    await expect(authorize()).resolves.toMatchObject({ ok: true, session: { role: 'support' } })
  })
})
