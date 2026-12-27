import { describe, it, expect, vi } from 'vitest'

// The supabase client is not usable in the Node test environment; the module
// under test only needs it inside the component, not in leaveRecovery().
vi.mock('../lib/supabase', () => ({
  supabase: { auth: { signOut: vi.fn(), updateUser: vi.fn() } },
  authRedirectUrl: () => 'http://localhost/',
}))

import { leaveRecovery } from './ResetPassword'

// The "Set new password" screen must offer a way out when the reset link
// expired: a button that signs out and goes back to the sign-in screen, and
// it must also go back when signing out fails.

describe('leaveRecovery', () => {
  it('signs out first, then navigates back to the sign-in screen', async () => {
    const order: string[] = []
    await leaveRecovery(
      async () => { order.push('signOut') },
      () => { order.push('done') }
    )
    expect(order).toEqual(['signOut', 'done'])
  })

  it('still navigates back when signOut rejects', async () => {
    let doneCalls = 0
    await expect(leaveRecovery(
      async () => { throw new Error('network error') },
      () => { doneCalls += 1 }
    )).resolves.toBeUndefined()
    expect(doneCalls).toBe(1)
  })

  it('still navigates back when signOut returns an error result', async () => {
    let doneCalls = 0
    await leaveRecovery(
      async () => ({ error: { message: 'expired' } }),
      () => { doneCalls += 1 }
    )
    expect(doneCalls).toBe(1)
  })

  it('calls the real signOut and clearRecovery of the screen', async () => {
    const signOut = vi.fn(async () => ({}))
    const clearRecovery = vi.fn()
    await leaveRecovery(signOut, clearRecovery)
    expect(signOut).toHaveBeenCalledTimes(1)
    expect(clearRecovery).toHaveBeenCalledTimes(1)
  })
})