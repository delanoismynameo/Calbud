import { fetchDotsGame } from './dotsApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const DOTS_SOURCE: GameSource = { key: 'dots', table: 'dots_games' }

// The household's shared Dots & Boxes game, live-updated for both players.
export const useDotsGame = (householdId: string | null | undefined) => useSharedGame(DOTS_SOURCE, householdId, fetchDotsGame)
