import { fetchGomokuGame } from './gomokuApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const GOMOKU_SOURCE: GameSource = { key: 'gomoku', table: 'gomoku_games' }

// The household's shared Gomoku game, live-updated for both players.
export const useGomokuGame = (householdId: string | null | undefined) => useSharedGame(GOMOKU_SOURCE, householdId, fetchGomokuGame)
