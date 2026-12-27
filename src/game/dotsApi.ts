import { supabase } from '../lib/supabase'
import type { DotsLastMove, DotsRules, DotsStatus, DotsValue, Player } from './dotsRules'
import { saveGameRow } from './saveGameRow'

// One shared Dots and Boxes row per household, exactly like reversi_games:
// both players read and update the same row. The lines and boxes are the
// arrays from dotsRules; last_move records the
// freshest line so the waiting phone can ring it and say what happened.
export interface DotsGame {
  household_id: string
  player_one: string
  lines: DotsValue[]
  boxes: DotsValue[]
  // Which side wins, the one with the most or the fewest squares.
  rules: DotsRules
  // Which player (0 = player_one, 1 = the other) started this game; new
  // games alternate it, so nobody starts twice in a row.
  started_by: Player
  turn: Player
  status: DotsStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The last line drawn: {player, line, captured}. Null on a fresh game
  // or after a reset.
  last_move: DotsLastMove | null
  updated_at: string
}

export async function fetchDotsGame(householdId: string): Promise<DotsGame | null> {
  const { data, error } = await supabase
    .from('dots_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function saveDotsGame(before: DotsGame | null, next: DotsGame): Promise<void> {
  await saveGameRow('dots_games', before, next)
}
