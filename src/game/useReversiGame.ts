import { fetchReversiGame } from './reversiApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const REVERSI_SOURCE: GameSource = { key: 'reversi', table: 'reversi_games' }

// The household's shared Reversi game, live-updated for both players.
export const useReversiGame = (householdId: string | null | undefined) => useSharedGame(REVERSI_SOURCE, householdId, fetchReversiGame)
