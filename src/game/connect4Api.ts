import { supabase } from '../lib/supabase'
import type { Board, DiscColors, GameStatus, GameTimer, Player } from './connect4'

// One shared game row per household: both players read and update the same row.
export interface Connect4Game {
  household_id: string
  player_one: string
  cells: Board
  started_by: Player
  turn: Player
  status: GameStatus
  winner: Player | null
  win_line: number[] | null
  wins_one: number
  wins_two: number
  colors: DiscColors
  // Chess-style clock, or null when the game has none.
  timer: GameTimer | null
  updated_at: string
}

export async function fetchConnect4Game(householdId: string): Promise<Connect4Game | null> {
  const { data, error } = await supabase
    .from('connect4_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

export async function saveConnect4Game(game: Connect4Game): Promise<void> {
  const { error } = await supabase
    .from('connect4_games')
    .upsert(game, { onConflict: 'household_id' })
  if (error) throw new Error(error.message)
}