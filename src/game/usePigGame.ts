import { fetchPigGame } from './pigApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const PIG_SOURCE: GameSource = { key: 'pig', table: 'pig_games' }

// The household's shared Pig game, live-updated for both players.
export const usePigGame = (householdId: string | null | undefined) => useSharedGame(PIG_SOURCE, householdId, fetchPigGame)
