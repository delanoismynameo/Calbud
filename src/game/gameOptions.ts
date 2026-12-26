import { useState } from 'react'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'

// The board and mode this device starts new games with, remembered under each
// game's own key. `choices` lists every allowed value per option; the first
// one of each is the default, and stands in for a missing or unknown value.
export type Choices = Record<string, readonly (string | number)[]>
export type OptionsOf<C extends Choices> = { [K in keyof C]: C[K][number] }

export function readOptions<C extends Choices>(value: unknown, choices: C): OptionsOf<C> {
  const saved = isRecord(value) ? value : {}
  const entries = Object.entries(choices).map(([key, allowed]) => [key, allowed.find((option) => option === saved[key]) ?? allowed[0]])
  return Object.fromEntries(entries) as OptionsOf<C>
}

export function useGameOptions<C extends Choices>(key: string, choices: C): [OptionsOf<C>, (next: OptionsOf<C>) => void] {
  const [options, setOptions] = useState(() => readOptions(loadLocalGame(key, isRecord), choices))
  const pick = (next: OptionsOf<C>) => {
    setOptions(next)
    saveLocalGame(key, next)
  }
  return [options, pick]
}

// The note under the pickers. A computer game takes a new pick at once until
// you have moved, then keeps it for the next game; a shared game is locked
// after its first move, because it is the other person's game too.
export function optionsHint(vsComputer: boolean, hasGame: boolean, untouched: boolean): string | undefined {
  if (!hasGame) return undefined
  if (untouched) return 'Locks in with the first move.'
  return vsComputer ? 'Your pick starts with the next game.' : 'Locked for this game. Start a new game to change it.'
}
