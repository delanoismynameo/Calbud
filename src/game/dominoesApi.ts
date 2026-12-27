import { supabase } from '../lib/supabase'
import type { DominoesLastMove, DominoesState, DominoesStatus, Player } from './dominoesRules'
import { saveGameRow } from './saveGameRow'

// One shared Dominoes row per household, like the other mini games: both
// players read and update it. The whole deal is on the row; the screen shows
// the partner's hand only as a count until the game is over.
export interface DominoesGame extends DominoesState {
  household_id: string
  player_one: string
  // Which player (0 = player_one, 1 = the other) started; new games alternate.
  started_by: Player
  status: DominoesStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  last_move: DominoesLastMove | null
  updated_at: string
}

export async function fetchDominoesGame(householdId: string): Promise<DominoesGame | null> {
  const { data, error } = await supabase
    .from('dominoes_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function saveDominoesGame(before: DominoesGame | null, next: DominoesGame): Promise<void> {
  await saveGameRow('dominoes_games', before, next)
}
