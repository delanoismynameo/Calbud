import { supabase } from '../lib/supabase'

// Saving a shared game row without clobbering the other phone. Both partners
// write the same row (one per household), so a save made from a row the
// database has already moved past would drop the partner's newer move or win.
// Every shared game table carries `household_id` (the row's key) and
// `updated_at` (bumped by every save), and those two columns carry the check.

export interface GameRow {
  // The row's key: every shared game table holds one row per household.
  household_id: string
  // When the row was last saved. The optimistic check compares it.
  updated_at: string
}

// The error a refused save throws: the row in the database has moved on since
// `next` was made. Screens react by loading the current row (see useGameSave).
export const GAME_MOVED_ON = 'The game has moved on'

// Saves `next` to `table`.
//
// With `before` — the row `next` was made from, never whatever the cache holds
// at save time — the update only lands while the database row still has
// `before.updated_at`. If the row moved on, nothing is saved and this throws.
//
// Without `before` there is no row yet: the insert only lands while no row
// exists. A unique violation on the household key means the row appeared in
// the meantime, and the same error is thrown.
export async function saveGameRow(table: string, before: GameRow | null, next: GameRow): Promise<void> {
  if (!before) {
    const { error } = await supabase.from(table).insert(next)
    if (!error) return
    // 23505 is the unique violation on the household key.
    if (error.code === '23505') throw new Error(GAME_MOVED_ON)
    throw new Error(error.message)
  }
  const { data, error } = await supabase
    .from(table)
    .update(next)
    .eq('household_id', before.household_id)
    .eq('updated_at', before.updated_at)
    .select('household_id')
  if (error) throw new Error(error.message)
  if (data.length === 0) throw new Error(GAME_MOVED_ON)
}