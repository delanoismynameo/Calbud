import { describe, expect, it, vi } from 'vitest'
import { notifyTurnPush } from './connect4Api'

function okResponse(): Response {
  return new Response(JSON.stringify({ sent: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('notifyTurnPush', () => {
  it('does nothing when nobody is signed in', async () => {
    const fetchFn = vi.fn<typeof fetch>()
    await notifyTurnPush('hh-1', null, fetchFn)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('posts the household to the edge function with the token', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => okResponse())
    await notifyTurnPush('hh-1', 'tok-123', fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(String(url)).toContain('/functions/v1/connect4-turn-push')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(JSON.stringify({ household_id: 'hh-1' }))
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer tok-123')
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('swallows network errors so the game never breaks', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new Error('offline')
    })
    await expect(notifyTurnPush('hh-1', 'tok-123', fetchFn)).resolves.toBeUndefined()
  })
})