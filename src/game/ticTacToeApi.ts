import { supabase } from '../lib/supabase'
import type { Player, TicTacToeBoard, TicTacToeLastMove, TicTacToeStatus, TicTacToeRules } from './ticTacToeRules'
import { saveGameRow } from './saveGameRow'

// One shared Tic Tac Toe row per household. Both members read and update the
// same row; realtime keeps their boards in step.
export interface TicTacToeGame {
  household_id: string
  player_one: string
  board: TicTacToeBoard
  rules: TicTacToeRules
  // The marked cells, oldest first, for the vanishing game.
  marks: number[]
  // The side that made the first move; rematches alternate it.
  started_by: Player
  turn: Player
  status: TicTacToeStatus
  // Null while playing and for a draw; finished distinguishes the draw.
  winner: Player | null
  wins_one: number
  wins_two: number
  // The latest placement: {player, cell}. Null on a fresh game or reset.
  last_move: TicTacToeLastMove | null
  updated_at: string
}

export async function fetchTicTacToeGame(householdId: string): Promise<TicTacToeGame | null> {
  const { data, error } = await supabase
    .from('tic_tac_toe_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function saveTicTacToeGame(before: TicTacToeGame | null, next: TicTacToeGame): Promise<void> {
  await saveGameRow('tic_tac_toe_games', before, next)
}
