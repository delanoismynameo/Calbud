import { describe, it, expect, vi } from 'vitest'

// The supabase client is not usable in the Node test environment; the module
// under test only needs getSession(), and firstSession() takes it as an
// argument anyway.
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn() } },
  authRedirectUrl: () => 'http://localhost/',
}))

import { firstSession } from './AuthProvider'

const session = { access_token: 'tok', user: { id: 'u1' } } as never

describe('firstSession (first getSession of AuthProvider)', () => {
  it('returns the session getSession found', async () => {
    const getSession = vi.fn(async () => ({ data: { session } }))
    await expect(firstSession(getSession)).resolves.toBe(session)
  })

  it('returns null when there is no session', async () => {
    const getSession = vi.fn(async () => ({ data: { session: null } }))
    await expect(firstSession(getSession)).resolves.toBeNull()
  })

  it('returns null when the first getSession() fails, so loading stops and the sign-in screen shows', async () => {
    const getSession = vi.fn(async () => { throw new Error('Failed to get session') })
    await expect(firstSession(getSession)).resolves.toBeNull()
  })
})