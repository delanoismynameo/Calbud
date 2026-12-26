import { fetchMancalaGame } from './mancalaApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const MANCALA_SOURCE: GameSource = { key: 'mancala', table: 'mancala_games' }

// The household's shared Mancala game, live-updated for both players.
export const useMancalaGame = (householdId: string | null | undefined) => useSharedGame(MANCALA_SOURCE, householdId, fetchMancalaGame)
