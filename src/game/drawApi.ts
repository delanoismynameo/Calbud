import { supabase } from '../lib/supabase'
import type { DrawState, Player } from './drawRules'

// One shared Draw & Guess row per household, like the other mini games. The
// state columns are the ones in drawRules.
export interface DrawGame extends DrawState {
  household_id: string
  player_one: string
  // Goes up with every new game, so a half-made drawing kept on a phone is
  // never offered in a later game.
  game_no: number
  // Which player (0 = player_one, 1 = the other) drew first.
  started_by: Player
  wins_one: number
  wins_two: number
  // The household's own words. They outlive the games.
  custom_words: string[]
  updated_at: string
}

export async function fetchDrawGame(householdId: string): Promise<DrawGame | null> {
  const { data, error } = await supabase
    .from('draw_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Moves leave custom_words out: either player may add words at any time, and
// a move saved from an older copy of the row must not undo that.
export async function saveDrawGame({ custom_words: _words, ...game }: DrawGame): Promise<void> {
  const { error } = await supabase
    .from('draw_games')
    .upsert(game, { onConflict: 'household_id' })
  if (error) throw new Error(error.message)
}

export async function saveOwnWords(householdId: string, words: string[]): Promise<void> {
  const { error } = await supabase
    .from('draw_games')
    .update({ custom_words: words })
    .eq('household_id', householdId)
  if (error) throw new Error(error.message)
}
