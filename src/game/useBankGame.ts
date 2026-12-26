import { fetchBankGame } from './bankApi'
import { useSharedGame, type GameSource } from './sharedGame'

export const BANK_SOURCE: GameSource = { key: 'bank', table: 'bank_games' }

// The household's shared Bank game, live-updated for both players.
export const useBankGame = (householdId: string | null | undefined) => useSharedGame(BANK_SOURCE, householdId, fetchBankGame)
