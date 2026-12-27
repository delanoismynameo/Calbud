import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyMancalaBoard } from './mancalaRules'
import { saveMancalaGame, type MancalaGame } from './mancalaApi'

// The fake database for the save tests: records what the wrapper sends.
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

function game(updatedAt: string): MancalaGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    board: emptyMancalaBoard('standard'),
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_move: null,
    timer: null,
    updated_at: updatedAt,
  }
}

describe('saveMancalaGame', () => {
  beforeEach(() => {
    fake.tables = []
    fake.inserts = []
    fake.updates = []
  })

  it('inserts into mancala_games when there is no row yet', async () => {
    await saveMancalaGame(null, game('2026-12-25T12:00:05.000Z'))
    expect(fake.tables).toEqual(['mancala_games'])
    expect(fake.inserts).toHaveLength(1)
    expect(fake.inserts[0]).toMatchObject({ household_id: 'hh-1', updated_at: '2026-12-25T12:00:05.000Z' })
    expect(fake.updates).toHaveLength(0)
  })

  it('updates on the before row when one exists', async () => {
    await saveMancalaGame(game('2026-12-25T12:00:00.000Z'), game('2026-12-25T12:00:05.000Z'))
    expect(fake.tables).toEqual(['mancala_games'])
    expect(fake.updates).toHaveLength(1)
    expect(fake.updates[0]).toMatchObject({ updated_at: '2026-12-25T12:00:05.000Z' })
    expect(fake.inserts).toHaveLength(0)
  })
})