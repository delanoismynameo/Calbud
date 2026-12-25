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

// When the row last changed, without downloading the drawing.
export async function fetchDrawStamp(householdId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('draw_games')
    .select('updated_at')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data?.updated_at ?? null
}

// The columns a move changed, so a guess or a hint doesn't upload the drawing
// again. custom_words is left out: either player may add words at any time,
// and a move made from an older copy of the row must not undo that.
export function changedColumns(before: DrawGame, { custom_words: _words, ...after }: DrawGame): Partial<DrawGame> {
  const old: Record<string, unknown> = { ...before }
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(old[key])))
}

// Saves a move made on the row `before`, or the first game when there is no
// usable row. If the row has changed since, nothing is saved and this throws.
export async function saveDrawGame(before: DrawGame | null, next: DrawGame): Promise<void> {
  if (!before) {
    const { custom_words: _words, ...game } = next
    const { error } = await supabase.from('draw_games').upsert(game, { onConflict: 'household_id' })
    if (error) throw new Error(error.message)
    return
  }
  const { data, error } = await supabase
    .from('draw_games')
    .update(changedColumns(before, next))
    .eq('household_id', before.household_id)
    .eq('updated_at', before.updated_at)
    .select('household_id')
  if (error) throw new Error(error.message)
  if (data.length === 0) throw new Error('The game has moved on')
}

export async function saveOwnWords(householdId: string, words: string[]): Promise<void> {
  const { error } = await supabase
    .from('draw_games')
    .update({ custom_words: words })
    .eq('household_id', householdId)
  if (error) throw new Error(error.message)
}
