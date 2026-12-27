import { supabase } from '../lib/supabase'
import { saveGameRow } from './saveGameRow'
import type { LastMove, MancalaBoard, MancalaStatus, Player } from './mancalaRules'
import type { BoardSize } from './boardSize'
import type { GameTimer } from './connect4'

// One shared Mancala row per household, exactly like connect4_games: both
// players read and update the same row.
export interface MancalaGame {
  household_id: string
  player_one: string
  // Classic boards: 14 slots (0-5 player one's pits, 6 player one's store,
  // 7-12 player two's pits, 13 player two's store) or 18 slots for super.
  // Zigzag boards share those lengths and carry their layout in board_size.
  board: MancalaBoard
  // The board layout: null or absent on classic games (read from the board's
  // own length); 'zigzag' / 'zigzagSuper' on the four-section zigzag boards.
  // Only sent for zigzag games, so classic play still works before the
  // board_size migration is applied.
  board_size?: BoardSize | null
  started_by: Player
  turn: Player
  status: MancalaStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The mover's last move, so the other phone can replay the sow animation.
  // Null on a fresh game or after a reset.
  last_move: LastMove | null
  // Chess-style clock, or null when the game has none (same shape as the
  // Connect Four timer).
  timer: GameTimer | null
  updated_at: string
}

export async function fetchMancalaGame(householdId: string): Promise<MancalaGame | null> {
  const { data, error } = await supabase
    .from('mancala_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made on the row `before` (null when no row exists yet). A
// save over a newer row from the other phone is refused, never overwrites.
export async function saveMancalaGame(before: MancalaGame | null, next: MancalaGame): Promise<void> {
  await saveGameRow('mancala_games', before, next)
}