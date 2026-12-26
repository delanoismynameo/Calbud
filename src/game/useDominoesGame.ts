import { fetchDominoesGame } from './dominoesApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const DOMINOES_SOURCE: GameSource = { key: 'dominoes', table: 'dominoes_games' }

// The household's shared Dominoes game, live-updated for both players.
export const useDominoesGame = (householdId: string | null | undefined) => useSharedGame(DOMINOES_SOURCE, householdId, fetchDominoesGame)
