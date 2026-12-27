import { supabase } from '../lib/supabase'
import type { MealMatchPlayer, MealMatchState } from './mealMatchRules'
import { saveGameRow } from './saveGameRow'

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

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function saveMealMatchGame(before: MealMatchGame | null, next: MealMatchGame): Promise<void> {
  await saveGameRow('meal_match_games', before, next)
}
