import { supabase } from '../lib/supabase'
import type { BankLastAction, BankState, BankStatus } from './bankRules'
import type { Player } from './pigRules'
import { saveGameRow } from './saveGameRow'

// One shared Bank row per household, exactly like pig_games: both players
// read and update the same row. The state columns are the ones in bankRules.
export interface BankGame extends BankState {
  household_id: string
  player_one: string
  // How many rounds this game lasts.
  rounds: number
  // Which player (0 = player_one, 1 = the other) started this game.
  started_by: Player
  status: BankStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The last roll, pass or bank. Null on a fresh game or after a reset.
  last_action: BankLastAction | null
  updated_at: string
}

export async function fetchBankGame(householdId: string): Promise<BankGame | null> {
  const { data, error } = await supabase
    .from('bank_games')
    .select('*')
    .eq('household_id', householdId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

// Saves `next`, made from `before` (null for the first row of the household),
// and refuses to clobber a newer row from the other phone (saveGameRow).
export async function saveBankGame(before: BankGame | null, next: BankGame): Promise<void> {
  await saveGameRow('bank_games', before, next)
}
