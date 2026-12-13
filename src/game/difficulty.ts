import { useState } from 'react'
import { loadLocalGame, saveLocalGame } from './localGame'

// How hard the computer plays. "Chill" plays the friendly basics; "savy"
// looks one move further (see c4Computer.ts and mancalaComputer.ts). One
// choice for both mini games, remembered on this device under a shared key —
// like the game modes, a computer-game setting never touches the shared rows.

export type Difficulty = 'chill' | 'savy'

export const DIFFICULTY_KEY = 'calbud-game-difficulty'

export const isDifficulty = (value: unknown): value is Difficulty =>
  value === 'chill' || value === 'savy'

// The difficulty chip's pick, remembered across reloads.
export function useDifficulty(): [Difficulty, (next: Difficulty) => void] {
  const [difficulty, setDifficulty] = useState<Difficulty>(() => loadLocalGame(DIFFICULTY_KEY, isDifficulty) ?? 'chill')
  const switchDifficulty = (next: Difficulty) => {
    setDifficulty(next)
    saveLocalGame(DIFFICULTY_KEY, next)
  }
  return [difficulty, switchDifficulty]
}