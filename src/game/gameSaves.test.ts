import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveBankGame, type BankGame } from './bankApi'
import { saveDominoesGame, type DominoesGame } from './dominoesApi'
import { saveDotsGame, type DotsGame } from './dotsApi'
import { GOMOKU_WIN_LENGTHS } from './gomokuRules'
import { saveGomokuGame, type GomokuGame } from './gomokuApi'
import { saveMealMatchGame, type MealMatchGame } from './mealMatchApi'
import { savePigGame, type PigGame } from './pigApi'
import { REVERSI_RULES } from './reversiRules'
import { saveReversiGame, type ReversiGame } from './reversiApi'
import { TIC_TAC_TOE_RULES } from './ticTacToeRules'
import { saveTicTacToeGame, type TicTacToeGame } from './ticTacToeApi'

// The eight games that joined saveGameRow in job 5. Every wrapper must take
// (before, next) and send them through saveGameRow to its own table, so a
// save made from a row the database has moved past is refused instead of
// clobbering the partner's newer row.

// The fake database for the save tests: records what the wrappers send.
const fake = vi.hoisted(() => ({
  tables: [] as string[],
  inserts: [] as Record<string, unknown>[],
  updates: [] as { row: Record<string, unknown>; filters: [string, unknown][] }[],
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
          const filters: [string, unknown][] = []
          const builder = {
            eq: (column: string, value: unknown) => {
              filters.push([column, value])
              return builder
            },
            select: (_columns: string) => {
              fake.updates.push({ row, filters })
              return Promise.resolve({ data: [{ household_id: 'hh-1' }], error: null })
            },
          }
          return builder
        },
      }
    },
  },
}))

const BEFORE = '2026-12-25T12:00:00.000Z'
const NEXT = '2026-12-25T12:00:05.000Z'

function pig(updatedAt: string): PigGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    scores: [0, 0],
    turn_total: 0,
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_action: null,
    updated_at: updatedAt,
  }
}

function bank(updatedAt: string): BankGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    rounds: 10,
    started_by: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_action: null,
    updated_at: updatedAt,
    scores: [0, 0],
    pot: 0,
    rolls: 0,
    round: 1,
    banked: [false, false],
    turn: 0,
    rolled: false,
  }
}

function dominoes(updatedAt: string): DominoesGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    started_by: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_move: null,
    updated_at: updatedAt,
    hands: [[], []],
    pile: [],
    chain: [],
    opener: 0,
    turn: 0,
  }
}

function mealMatch(updatedAt: string): MealMatchGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    started_by: 0,
    wins_one: 0,
    wins_two: 0,
    updated_at: updatedAt,
    foods: [],
    matched: [],
    selected: [],
    awaiting: false,
    turn: 0,
    status: 'playing',
    winner: null,
    last_move: null,
  }
}

function dots(updatedAt: string): DotsGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    lines: [],
    boxes: [],
    rules: 'most',
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_move: null,
    updated_at: updatedAt,
  }
}

function reversi(updatedAt: string): ReversiGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    board: [],
    rules: REVERSI_RULES[0],
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_move: null,
    updated_at: updatedAt,
  }
}

function gomoku(updatedAt: string): GomokuGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    board: [],
    win_length: GOMOKU_WIN_LENGTHS[0],
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_move: null,
    updated_at: updatedAt,
  }
}

function ticTacToe(updatedAt: string): TicTacToeGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    board: [],
    rules: TIC_TAC_TOE_RULES[0],
    marks: [],
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_move: null,
    updated_at: updatedAt,
  }
}

// The two checks every wrapper must pass, for one game.
function checks<T>(table: string, save: (before: T | null, next: T) => Promise<void>, row: (updatedAt: string) => T) {
  it(`inserts into ${table} when there is no row yet`, async () => {
    await save(null, row(NEXT))
    expect(fake.tables).toEqual([table])
    expect(fake.inserts).toHaveLength(1)
    expect(fake.inserts[0]).toMatchObject({ household_id: 'hh-1', updated_at: NEXT })
    expect(fake.updates).toHaveLength(0)
  })

  it(`updates on the before row of ${table}, keyed by household and updated_at`, async () => {
    await save(row(BEFORE), row(NEXT))
    expect(fake.tables).toEqual([table])
    expect(fake.updates).toHaveLength(1)
    expect(fake.updates[0].row).toMatchObject({ household_id: 'hh-1', updated_at: NEXT })
    expect(fake.updates[0].filters).toEqual([['household_id', 'hh-1'], ['updated_at', BEFORE]])
    expect(fake.inserts).toHaveLength(0)
  })
}

describe('the eight game saves of job 5', () => {
  beforeEach(() => {
    fake.tables = []
    fake.inserts = []
    fake.updates = []
  })

  checks('pig_games', savePigGame, pig)
  checks('bank_games', saveBankGame, bank)
  checks('dominoes_games', saveDominoesGame, dominoes)
  checks('meal_match_games', saveMealMatchGame, mealMatch)
  checks('dots_games', saveDotsGame, dots)
  checks('reversi_games', saveReversiGame, reversi)
  checks('gomoku_games', saveGomokuGame, gomoku)
  checks('tic_tac_toe_games', saveTicTacToeGame, ticTacToe)

  it('every save declares two parameters, so useGameSave takes the conflict-aware path', () => {
    const saves = [savePigGame, saveBankGame, saveDominoesGame, saveMealMatchGame, saveDotsGame, saveReversiGame, saveGomokuGame, saveTicTacToeGame]
    for (const save of saves) expect(save.length).toBe(2)
  })
})