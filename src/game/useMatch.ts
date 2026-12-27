import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { isC4SoundEnabled, playDropThud, unlockAudio } from './c4Sound'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { useDifficulty } from './difficulty'
import { useGameMode, type GameMode } from './gameMode'
import { optionsHint, useGameOptions, type Choices, type OptionsOf } from './gameOptions'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'
import {
  isUntouched, newLocal, newRow, playLocal, playRow, readLocal, rematchRow, reoptionLocal, reoptionRow, resignLocal, resignRow,
  undoLocal, viewOfLocal, viewOfRow, type LocalMatch, type MatchRow, type MatchRules, type Player,
} from './match'
import { isWaiting, useCatchUp, useSharedGame } from './sharedGame'
import { useGameSave } from './useGameSave'
import { useTurnCue } from './useTurnCue'

export interface MatchProps {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

// Runs a match (see match.ts) for one screen: with the partner on the shared
// row, or against the computer on this device only.
export function useMatch<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, { householdId, me, partner }: MatchProps) {
  const localKey = `calbud-${rules.id}-local-${householdId}`
  const { session } = useAuth()
  const { game: row, loading, error } = useSharedGame(rules.source, householdId, rules.fetchRow)
  const { busy, saveError, persist } = useGameSave<MatchRow<L> & Cols>([rules.source.key, householdId], rules.saveRow)
  const [mode, setMode] = useGameMode(`calbud-${rules.id}-mode`)
  const vsComputer = mode === 'computer'
  useCatchUp(rules.source, householdId, !vsComputer && isWaiting(row, me.id))
  const [difficulty, setDifficulty] = useDifficulty()
  // What new games start with on this device.
  const [picked, setPicked] = useGameOptions(`calbud-${rules.id}-options`, rules.choices)
  const [local, setLocal] = useState(() => readLocal(rules, loadLocalGame(localKey, isRecord)))
  const [showOptions, setShowOptions] = useState(false)
  // One action at a time: a fast double tap must not spend two moves.
  const actingRef = useRef(false)

  const myPlayer: Player = vsComputer || !row || row.player_one === me.id ? 0 : 1
  const rivalName = vsComputer ? 'Computer' : partner.display_name
  const view = vsComputer ? local && viewOfLocal(local) : row && viewOfRow(rules, row)
  const playing = view?.status === 'playing'
  const myTurn = playing && view.turn === myPlayer && !busy
  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, playing)

  const storeLocal = (next: LocalMatch<P, L>) => {
    setLocal(next)
    saveLocalGame(localKey, next)
  }

  // Saves a move, a new game or a resignation, then nudges the other phone.
  // Only the phone that made the change does this, so it is sent once. The
  // edge function takes the message from the row, not from this call.
  // `before` is the row `next` was made from, so a save over a row the
  // database has moved past is refused instead of clobbering the partner.
  const land = async (next: MatchRow<L> & Cols, failMessage: string, before: MatchRow<L> & Cols | null) => {
    if (!(await persist(next, failMessage, before))) return
    if (next.status === 'finished') void notifyGameOverPush(householdId, session?.access_token, rules.id)
    else if (next.turn !== myPlayer) void notifyTurnPush(householdId, session?.access_token, rules.id)
  }

  const play = async (spot: number) => {
    if (!myTurn || actingRef.current) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    actingRef.current = true
    try {
      if (vsComputer) {
        const next = local && playLocal(rules, local, spot)
        if (!next) return
        if (isC4SoundEnabled()) playDropThud()
        storeLocal(next)
      } else {
        const next = row && playRow(rules, row, spot)
        if (!next) return
        if (isC4SoundEnabled()) playDropThud()
        await land(next, 'Could not make that move. Try again.', row)
      }
    } finally {
      actingRef.current = false
    }
  }

  // The computer thinks for a moment, then plays. This runs again after every
  // move, so it goes on by itself when the turn stays with the computer.
  useEffect(() => {
    if (!vsComputer || !local || local.status !== 'playing' || local.turn !== 1) return
    const id = window.setTimeout(() => {
      const spot = rules.computer(local, difficulty)
      const next = spot === null ? null : playLocal(rules, local, spot)
      if (!next) return
      if (isC4SoundEnabled()) playDropThud()
      storeLocal(next)
    }, 750)
    return () => { window.clearTimeout(id) }
  }, [vsComputer, local, difficulty])

  const undone = vsComputer && !busy && local ? undoLocal(local) : null

  const start = async () => {
    if (vsComputer) storeLocal(newLocal(rules, picked, null))
    else await land(newRow(rules, householdId, me.id, picked), 'Could not start the game. Try again.', row)
  }

  const newGame = async () => {
    if (busy || actingRef.current) return
    if (vsComputer) {
      if (local) storeLocal(newLocal(rules, picked, local))
      return
    }
    const next = row && rematchRow(rules, row)
    if (next) await land(next, 'Could not start a new game. Try again.', row)
  }

  const resign = async () => {
    setShowOptions(false)
    if (!playing) return
    if (vsComputer) {
      if (local) storeLocal(resignLocal(local))
    } else if (row && !busy) {
      await land(resignRow(row, myPlayer), 'Could not record the resignation. Try again.', row)
    }
  }

  // Nobody has made a choice on this board yet, so its options can change.
  const untouched = vsComputer ? !!local && isUntouched(local) : playing && view.lastMove === null
  const options = {
    // A partner game shows the options it is being played with.
    shown: !vsComputer && view ? rules.optionsOf(view) : picked,
    locked: busy || (!vsComputer && !!view && !untouched),
    hint: optionsHint(vsComputer, !!view, untouched),
    pick: (next: OptionsOf<C>) => {
      setPicked(next)
      if (!untouched) return
      if (vsComputer) {
        if (local) storeLocal(reoptionLocal(rules, local, next))
      } else if (row) {
        // Not a move, so nobody is nudged.
        void persist(reoptionRow(rules, row, next), 'Could not change that. Try again.', row)
      }
    },
  }

  return {
    me, partner, loading, error, saveError, busy, view, vsComputer, myPlayer, myTurn, rivalName, options, difficulty, setDifficulty,
    pulsing, clearPulse, showOptions, setShowOptions, play, start, newGame, resign,
    hasRow: row !== null,
    undo: undone && (() => { storeLocal(undone) }),
    switchMode: () => {
      const next: GameMode = vsComputer ? 'partner' : 'computer'
      setMode(next)
      setShowOptions(false)
    },
  }
}

// What the shared screen needs of a match. The board is the game's own part.
export type Match = Omit<ReturnType<typeof useMatch>, 'view' | 'options' | 'play'> & {
  view: { turn: Player; status: string; winner: Player | null; wins_one: number; wins_two: number } | null
}
