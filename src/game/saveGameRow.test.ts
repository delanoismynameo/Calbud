import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GAME_MOVED_ON, saveGameRow, type GameRow } from './saveGameRow'

// The fake database: one row per table in real life, so one row is enough.
const fake = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  // An error an insert should return; null lets the row's presence decide.
  insertError: null as { code?: string; message: string } | null,
  tables: [] as string[],
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      fake.tables.push(table)
      return {
        insert: (row: Record<string, unknown>) => {
          if (fake.row !== null || fake.insertError) {
            const error = fake.insertError ?? { code: '23505', message: 'duplicate key value violates unique constraint' }
            return Promise.resolve({ data: null, error })
          }
          fake.row = { ...row }
          return Promise.resolve({ data: row, error: null })
        },
        update: (row: Record<string, unknown>) => {
          const filters: Record<string, unknown> = {}
          const builder = {
            eq: (column: string, value: unknown) => {
              filters[column] = value
              return builder
            },
            select: () => {
              const current = fake.row
              const matched = current !== null && Object.entries(filters).every(([column, value]) => current[column] === value)
              if (matched && current) fake.row = { ...current, ...row }
              return Promise.resolve(matched && current
                ? { data: [{ household_id: current.household_id }], error: null }
                : { data: [], error: null })
            },
          }
          return builder
        },
      }
    },
  },
}))

interface TestRow extends GameRow {
  turn: number
}

const BEFORE: TestRow = { household_id: 'hh-1', updated_at: '2026-12-25T12:00:00.000Z', turn: 0 }
const NEXT: TestRow = { ...BEFORE, turn: 1, updated_at: '2026-12-25T12:00:05.000Z' }
const NEWER: TestRow = { ...BEFORE, turn: 1, updated_at: '2026-12-25T12:00:02.000Z' }

beforeEach(() => {
  fake.row = null
  fake.insertError = null
  fake.tables = []
})

describe('saveGameRow with a row to update', () => {
  it('saves when the database row still has the before moment', async () => {
    fake.row = { ...BEFORE }
    await saveGameRow('connect4_games', BEFORE, NEXT)
    expect(fake.row).toMatchObject(NEXT)
    expect(fake.tables).toEqual(['connect4_games'])
  })

  it('refuses when the other phone saved a newer row, and saves nothing', async () => {
    fake.row = { ...NEWER }
    await expect(saveGameRow('connect4_games', BEFORE, NEXT)).rejects.toThrow(GAME_MOVED_ON)
    expect(fake.row).toEqual(NEWER)
  })

  it('checks the household key, not only the moment', async () => {
    fake.row = { ...BEFORE, household_id: 'hh-2' }
    await expect(saveGameRow('connect4_games', BEFORE, NEXT)).rejects.toThrow(GAME_MOVED_ON)
    expect(fake.row).toEqual({ ...BEFORE, household_id: 'hh-2' })
  })

  it('refuses when the row is gone', async () => {
    fake.row = null
    await expect(saveGameRow('connect4_games', BEFORE, NEXT)).rejects.toThrow(GAME_MOVED_ON)
    expect(fake.row).toBeNull()
  })
})

describe('saveGameRow without a row (the first save)', () => {
  it('inserts the row', async () => {
    fake.row = null
    await saveGameRow('mancala_games', null, NEXT)
    expect(fake.row).toMatchObject(NEXT)
    expect(fake.tables).toEqual(['mancala_games'])
  })

  it('throws the moved-on error when a row already exists', async () => {
    fake.row = { ...BEFORE }
    await expect(saveGameRow('mancala_games', null, NEXT)).rejects.toThrow(GAME_MOVED_ON)
    expect(fake.row).toEqual(BEFORE)
  })

  it('passes any other error through', async () => {
    fake.insertError = { message: 'permission denied for table games' }
    await expect(saveGameRow('mancala_games', null, NEXT)).rejects.toThrow('permission denied for table games')
  })
})