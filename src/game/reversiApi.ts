import { supabase } from '../lib/supabase'
import type { ReversiLastMove, ReversiStatus, Player, ReversiBoard, ReversiRules } from './reversiRules'
import { saveGameRow } from './saveGameRow'

// One shared Reversi row per household, exactly like pig_games: both players
// read and update the same row. The board is the cell array from
// reversiRules; last_move records the freshest placement so the waiting
// phone can ring the disc and say what just happened.
export interface ReversiGame {
  household_id: string
  player_one: string
  board: ReversiBoard
  // Which side wins, the one with the most or the fewest discs. Missing until
  // the database has the column; that means the most.
  rules?: ReversiRules
  // Which player (0 = player_one, 1 = the other) started this game; new
  // games alternate it, so nobody starts (plays black) twice in a row.
  started_by: Player
  turn: Player
  status: ReversiStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The last placement: {player, cell, flips, passed}. Null on a fresh game
  // or after a reset.
  last_move: ReversiLastMove | null
  updated_at: string
}

export async function fetchReversiGame(householdId: string): Promise<ReversiGame | null> {
  const { data, error } = await supabase
    .from('reversi_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function saveReversiGame(before: ReversiGame | null, next: ReversiGame): Promise<void> {
  await saveGameRow('reversi_games', before, next)
}
