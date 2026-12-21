import { supabase } from '../lib/supabase'
import type { MealMatchPlayer, MealMatchState } from './mealMatchRules'

// One shared Meal Match row per household. Both players read and update the
// same row; realtime keeps the two phones in step.
export interface MealMatchGame extends MealMatchState {
  household_id: string
  player_one: string
  started_by: MealMatchPlayer
  wins_one: number
  wins_two: number
  updated_at: string
}

export async function fetchMealMatchGame(householdId: string): Promise<MealMatchGame | null> {
  const { data, error } = await supabase
    .from('meal_match_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

export async function saveMealMatchGame(game: MealMatchGame): Promise<void> {
  const { error } = await supabase
    .from('meal_match_games')
    .upsert(game, { onConflict: 'household_id' })
  if (error) throw new Error(error.message)
}
