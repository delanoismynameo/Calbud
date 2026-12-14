import { describe, expect, it, vi } from 'vitest'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'

function okResponse(): Response {
  return new Response(JSON.stringify({ sent: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('notifyTurnPush', () => {
  it('does nothing when nobody is signed in', async () => {
    const fetchFn = vi.fn<typeof fetch>()
    await notifyTurnPush('hh-1', null, 'connect4', fetchFn)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('posts the household to the edge function with the token', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => okResponse())
    await notifyTurnPush('hh-1', 'tok-123', 'connect4', fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(String(url)).toContain('/functions/v1/connect4-turn-push')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(JSON.stringify({ household_id: 'hh-1', game: 'connect4' }))
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer tok-123')
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('defaults to Connect Four and can name the mancala game', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => okResponse())
    await notifyTurnPush('hh-1', 'tok-123', 'mancala', fetchFn)
    const [, init] = fetchFn.mock.calls[0]
    expect(init?.body).toBe(JSON.stringify({ household_id: 'hh-1', game: 'mancala' }))
  })

  it('swallows network errors so the game never breaks', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new Error('offline')
    })
    await expect(notifyTurnPush('hh-1', 'tok-123', 'connect4', fetchFn)).resolves.toBeUndefined()
  })
})

describe('notifyGameOverPush', () => {
  it('does nothing when nobody is signed in', async () => {
    const fetchFn = vi.fn<typeof fetch>()
    await notifyGameOverPush('hh-1', null, 'connect4', fetchFn)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('posts a gameover kind with the household and the game', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => okResponse())
    await notifyGameOverPush('hh-1', 'tok-123', 'mancala', fetchFn)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(String(url)).toContain('/functions/v1/connect4-turn-push')
    expect(init?.body).toBe(JSON.stringify({ household_id: 'hh-1', game: 'mancala', kind: 'gameover' }))
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer tok-123')
  })

  it('swallows network errors so the game never breaks', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new Error('offline')
    })
    await expect(notifyGameOverPush('hh-1', 'tok-123', 'connect4', fetchFn)).resolves.toBeUndefined()
  })
})