import { fetchMealMatchGame } from './mealMatchApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const MEAL_MATCH_SOURCE: GameSource = { key: 'meal-match', table: 'meal_match_games' }

// The household's shared Meal Match game, live-updated for both players.
export const useMealMatchGame = (householdId: string | null | undefined) => useSharedGame(MEAL_MATCH_SOURCE, householdId, fetchMealMatchGame)
