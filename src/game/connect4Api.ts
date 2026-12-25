import { supabase } from '../lib/supabase'
import { supabaseKey, supabaseUrl } from '../lib/env'
import type { Board, DiscColors, GameStatus, GameTimer, Player } from './connect4'

// One shared game row per household: both players read and update the same row.

// The mover's last drop: the column it went into and who dropped it. The
// screen rings the disc that landed there (.c4-last), so a game that moved
// while you were away shows its freshest move at a glance.
export interface C4LastMove {
  col: number
  player: Player
}

export interface Connect4Game {
  household_id: string
  player_one: string
  cells: Board
  started_by: Player
  turn: Player
  status: GameStatus
  winner: Player | null
  win_line: number[] | null
  // How many in a row win this game (3, 4 or 5); 4 when the row predates it.
  win_length: number
  wins_one: number
  wins_two: number
  colors: DiscColors
  // The mover's last drop, or null on a fresh game or a reset.
  last_move: C4LastMove | null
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

// Nudges the opponent's phone that it is their turn, through the
// connect4-turn-push edge function (shared by all mini games: `game` picks
// the table and the notification title). Best effort: every failure is
// swallowed so a missing function or an offline phone never breaks the game.
export async function notifyTurnPush(
  householdId: string,
  token: string | null | undefined,
  game: 'connect4' | 'mancala' | 'pig' | 'meal-match' | 'reversi' | 'dots' | 'tic-tac-toe' | 'gomoku' | 'dominoes' | 'bank' | 'draw' = 'connect4',
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (!token) return
  try {
    await fetchFn(`${supabaseUrl}/functions/v1/connect4-turn-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: supabaseKey },
      body: JSON.stringify({ household_id: householdId, game }),
    })
  } catch {
    // The game does not depend on the nudge landing.
  }
}

// Nudges the opponent's phone that the game just ended, through the same
// edge function. The function derives the actual result (who won, the
// tally, or a timeout) from the game row — this only says a game ended,
// so a stale or wrong claim can never change the message. Best effort
// like notifyTurnPush: every failure is swallowed.
export async function notifyGameOverPush(
  householdId: string,
  token: string | null | undefined,
  game: 'connect4' | 'mancala' | 'pig' | 'meal-match' | 'reversi' | 'dots' | 'tic-tac-toe' | 'gomoku' | 'dominoes' | 'bank' | 'draw' = 'connect4',
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  if (!token) return
  try {
    await fetchFn(`${supabaseUrl}/functions/v1/connect4-turn-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: supabaseKey },
      body: JSON.stringify({ household_id: householdId, game, kind: 'gameover' }),
    })
  } catch {
    // The game does not depend on the nudge landing.
  }
}
