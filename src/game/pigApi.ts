import { supabase } from '../lib/supabase'
import type { PigLastAction, PigMode, PigStatus, Player } from './pigRules'
import { saveGameRow } from './saveGameRow'

// One shared Pig row per household, exactly like mancala_games: both players
// read and update the same row.
export interface PigGame {
  household_id: string
  player_one: string
  // Banked points, [player one, player two].
  scores: [number, number]
  // Points rolled this turn but not banked yet.
  turn_total: number
  started_by: Player
  turn: Player
  status: PigStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The last roll or hold, so the other phone can say what just happened.
  // Null on a fresh game or after a reset.
  last_action: PigLastAction | null
  // The mode and the points to win. Missing until the pig modes migration is
  // applied; then every older row is classic, to 100.
  mode?: PigMode
  target?: number
  updated_at: string
}

export async function fetchPigGame(householdId: string): Promise<PigGame | null> {
  const { data, error } = await supabase
    .from('pig_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function savePigGame(before: PigGame | null, next: PigGame): Promise<void> {
  await saveGameRow('pig_games', before, next)
}