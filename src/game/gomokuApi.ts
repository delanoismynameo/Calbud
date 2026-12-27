import { supabase } from '../lib/supabase'
import type { GomokuLastMove, GomokuStatus, Player, GomokuBoard, GomokuWinLength } from './gomokuRules'
import { saveGameRow } from './saveGameRow'

// One shared Gomoku row per household, exactly like reversi_games: both
// players read and update the same row. The board is the cell array from
// gomokuRules; last_move records the freshest placement so the waiting phone
// can ring the stone that landed and say what just happened.
export interface GomokuGame {
  household_id: string
  player_one: string
  // The board (10 x 10 or 13 x 13), row-major: 0 empty, 1 for player one, 2
  // for the other.
  board: GomokuBoard
  // How many in a row win.
  win_length: GomokuWinLength
  // Which player (0 = player_one, 1 = the other) started this game; new
  // games alternate it, so nobody plays first twice in a row.
  started_by: Player
  turn: Player
  status: GomokuStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The last placement: {player, cell}. Null on a fresh game or after a reset.
  last_move: GomokuLastMove | null
  updated_at: string
}

export async function fetchGomokuGame(householdId: string): Promise<GomokuGame | null> {
  const { data, error } = await supabase
    .from('gomoku_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function saveGomokuGame(before: GomokuGame | null, next: GomokuGame): Promise<void> {
  await saveGameRow('gomoku_games', before, next)
}
