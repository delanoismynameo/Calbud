import { useState } from 'react'
import { queryClient } from '../lib/queryClient'

// Saving a shared game row. Shows the new state right away (realtime keeps
// the other phone in step) and remembers whether the last save failed, so a
// screen can show one error line. The return value of persist says whether
// the save landed, so callers that depend on it (the turn nudge) can react
// only on success.
export function useGameSave<T>(queryKey: readonly unknown[], save: (next: T) => Promise<unknown>) {
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const persist = async (next: T, failMessage: string): Promise<boolean> => {
    setBusy(true)
    setSaveError(null)
    try {
      await save(next)
      queryClient.setQueryData(queryKey, next)
      return true
    } catch {
      setSaveError(failMessage)
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, setBusy, saveError, persist }
}