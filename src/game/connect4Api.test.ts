import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyBoard } from './connect4'
import { notifyGameOverPush, notifyTurnPush, saveConnect4Game, type Connect4Game } from './connect4Api'

// The fake database for the save tests: records what the wrappers send.
const fake = vi.hoisted(() => ({
  tables: [] as string[],
  inserts: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      fake.tables.push(table)
      return {
        insert: (row: Record<string, unknown>) => {
          fake.inserts.push(row)
          return Promise.resolve({ data: row, error: null })
        },
        update: (row: Record<string, unknown>) => {
          const builder = {
            eq: (_column: string, _value: unknown) => builder,
            select: (_columns: string) => {
              fake.updates.push(row)
              return Promise.resolve({ data: [{ household_id: 'hh-1' }], error: null })
            },
          }
          return builder
        },
      }
    },
  },
}))

function game(updatedAt: string): Connect4Game {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    cells: emptyBoard('standard'),
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    win_line: null,
    win_length: 4,
    wins_one: 0,
    wins_two: 0,
    colors: {},
    last_move: null,
    timer: null,
    updated_at: updatedAt,
  }
}

describe('saveConnect4Game', () => {
  beforeEach(() => {
    fake.tables = []
    fake.inserts = []
    fake.updates = []
  })

  it('inserts into connect4_games when there is no row yet', async () => {
    await saveConnect4Game(null, game('2026-12-25T12:00:05.000Z'))
    expect(fake.tables).toEqual(['connect4_games'])
    expect(fake.inserts).toHaveLength(1)
    expect(fake.inserts[0]).toMatchObject({ household_id: 'hh-1', updated_at: '2026-12-25T12:00:05.000Z' })
    expect(fake.updates).toHaveLength(0)
  })

  it('updates on the before row when one exists', async () => {
    await saveConnect4Game(game('2026-12-25T12:00:00.000Z'), game('2026-12-25T12:00:05.000Z'))
    expect(fake.tables).toEqual(['connect4_games'])
    expect(fake.updates).toHaveLength(1)
    expect(fake.updates[0]).toMatchObject({ updated_at: '2026-12-25T12:00:05.000Z' })
    expect(fake.inserts).toHaveLength(0)
  })
})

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