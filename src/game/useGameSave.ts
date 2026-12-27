import { useState } from 'react'
import { queryClient } from '../lib/queryClient'
import { GAME_MOVED_ON } from './saveGameRow'

// Saving a shared game row. Shows the new state right away (realtime keeps
// the other phone in step) and remembers whether the last save failed, so a
// screen can show one error line. The return value of persist says whether
// the save landed, so callers that depend on it (the turn nudge) can react
// only on success.
//
// Save functions come in two shapes:
// - the old single-argument one, (next) => ..., which handles conflicts
//   itself (Draw & Guess passes playDrawMove);
// - the conflict-aware two-argument one, (before, next) => ..., used with
//   saveGameRow: `before` is the row `next` was made from — the screen hands
//   it to persist, never the cache at save time. A save the database refuses
//   ("The game has moved on") saves nothing, loads the current row, and the
//   error line still shows; persistQuiet stays silent instead.

// A save function that takes two parameters is the conflict-aware shape.
type SimpleSave<T> = (next: T) => Promise<unknown>
type ConflictSave<T> = (before: T | null, next: T) => Promise<unknown>
type SaveFn<T> = SimpleSave<T> | ConflictSave<T>

export interface GameSave<T> {
  busy: boolean
  setBusy: (busy: boolean) => void
  saveError: string | null
  // Saves `next`. On the conflict-aware path pass the row `next` was made
  // from as `before` (ignored on the old single-argument path).
  persist: (next: T, failMessage: string, before?: T | null) => Promise<boolean>
  // Like persist, but a refused save (the game has moved on) is silent: the
  // screen loads the row and shows no error. Use it when both phones may
  // record the same ending (a timeout), so the second phone stays quiet.
  persistQuiet: (next: T, failMessage: string, before?: T | null) => Promise<boolean>
}

// The React-free core of useGameSave, so the save behaviour can be tested.
export function createGameSave<T>(
  queryKey: readonly unknown[],
  save: SaveFn<T>,
  setBusy: (busy: boolean) => void,
  setSaveError: (error: string | null) => void,
): Pick<GameSave<T>, 'setBusy' | 'persist' | 'persistQuiet'> {
  const conflict = save.length >= 2
  const run = (next: T, before?: T | null): Promise<unknown> =>
    conflict ? (save as ConflictSave<T>)(before ?? null, next) : (save as SimpleSave<T>)(next)

  const persist = async (next: T, failMessage: string, before?: T | null, quietOnMovedOn = false): Promise<boolean> => {
    setBusy(true)
    setSaveError(null)
    try {
      await run(next, before)
      queryClient.setQueryData(queryKey, next)
      return true
    } catch (error) {
      const movedOn = error instanceof Error && error.message === GAME_MOVED_ON
      if (quietOnMovedOn && movedOn) {
        // The other phone already recorded this. Load the row it wrote and
        // stay quiet: the ending counts once, this phone shows no error.
        // Waiting for it keeps busy on, so the timeout isn't sent again from the old row.
        await queryClient.invalidateQueries({ queryKey })
        return false
      }
      setSaveError(failMessage)
      // A refused save means the row moved on: load the current row so the
      // screen shows what really happened. (Draw & Guess does this itself.)
      if (conflict && movedOn) await queryClient.invalidateQueries({ queryKey })
      return false
    } finally {
      setBusy(false)
    }
  }

  return {
    setBusy,
    persist: (next, failMessage, before) => persist(next, failMessage, before),
    persistQuiet: (next, failMessage, before) => persist(next, failMessage, before, true),
  }
}

export function useGameSave<T>(queryKey: readonly unknown[], save: SimpleSave<T>): GameSave<T>
export function useGameSave<T>(queryKey: readonly unknown[], save: ConflictSave<T>): GameSave<T>
export function useGameSave<T>(queryKey: readonly unknown[], save: SaveFn<T>): GameSave<T> {
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  return { busy, saveError, ...createGameSave(queryKey, save, setBusy, setSaveError) }
}