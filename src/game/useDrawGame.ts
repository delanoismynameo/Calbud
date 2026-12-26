import { queryClient } from '../lib/queryClient'
import { fetchDrawGame, saveDrawGame, type DrawGame } from './drawApi'
import { isDrawState } from './drawRules'
import { useSharedGame, type GameSource } from './sharedGame'

// Your own words are saved without touching updated_at, so a word added during
// the partner's turn doesn't make their move look out of date.
export const DRAW_SOURCE: GameSource = { key: 'draw', table: 'draw_games', alsoWatch: ['custom_words'] }

// The household's shared Draw & Guess game, live-updated for both players.
export const useDrawGame = (householdId: string | null | undefined) => useSharedGame(DRAW_SOURCE, householdId, fetchDrawGame)

// Shows a move at once and saves it behind the screen. A failed save puts the
// old state back and looks up what the row holds now.
export async function playDrawMove(next: DrawGame): Promise<void> {
  const queryKey = [DRAW_SOURCE.key, next.household_id]
  await queryClient.cancelQueries({ queryKey })
  const before = queryClient.getQueryData<DrawGame | null>(queryKey) ?? null
  queryClient.setQueryData(queryKey, next)
  try {
    await saveDrawGame(isDrawState(before) ? before : null, next)
  } catch (error) {
    queryClient.setQueryData(queryKey, before)
    void queryClient.invalidateQueries({ queryKey })
    throw error
  }
}
