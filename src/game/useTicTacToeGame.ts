import { fetchTicTacToeGame } from './ticTacToeApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const TIC_TAC_TOE_SOURCE: GameSource = { key: 'tic-tac-toe', table: 'tic_tac_toe_games' }

// The household's shared Tic Tac Toe game, live-updated for both players.
export const useTicTacToeGame = (householdId: string | null | undefined) => useSharedGame(TIC_TAC_TOE_SOURCE, householdId, fetchTicTacToeGame)
