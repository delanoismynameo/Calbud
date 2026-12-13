import { useState } from 'react'
import { loadLocalGame, saveLocalGame } from './localGame'

// The two ways to play a mini game: with the household partner on the shared
// Supabase row, or against the computer on this device only. The computer
// game never touches the shared row, so it can run while a household game is
// active and its wins never count toward the tallies.

export type GameMode = 'partner' | 'computer'

export const isGameMode = (value: unknown): value is GameMode =>
  value === 'partner' || value === 'computer'

// The mode chip's pick, remembered across reloads under each game's own key
// (calbud-c4-mode, calbud-mancala-mode).
export function useGameMode(key: string): [GameMode, (next: GameMode) => void] {
  const [mode, setMode] = useState<GameMode>(() => loadLocalGame(key, isGameMode) ?? 'partner')
  const switchMode = (next: GameMode) => {
    setMode(next)
    saveLocalGame(key, next)
  }
  return [mode, switchMode]
}