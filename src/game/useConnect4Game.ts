import { fetchConnect4Game } from './connect4Api'
import { useSharedGame, type GameSource } from './sharedGame'

export const CONNECT4_SOURCE: GameSource = { key: 'connect4', table: 'connect4_games' }

// The household's shared Connect Four game, live-updated for both players.
export const useConnect4Game = (householdId: string | null | undefined) => useSharedGame(CONNECT4_SOURCE, householdId, fetchConnect4Game)
