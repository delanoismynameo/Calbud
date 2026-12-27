import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { BIG_PIG_DOUBLE_ONES, DEFAULT_PIG_OPTIONS, diceInMode, HOG_MAX_DICE, holdPig, isDieValue, isPigState, other, PIG_CHOICES, rollDice, rollPig, type PigLastAction, type PigMode, type PigOptions, type PigRollResult, type PigState, type PigStatus, type Player } from './pigRules'
import { computerHogDice, computerPigDecision } from './pigComputer'
import { savePigGame, type PigGame } from './pigApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { PIG_SOURCE, usePigGame } from './usePigGame'
import { isWaiting, useCatchUp } from './sharedGame'
import { unlockAudio, playDropThud, playSeedTick, isC4SoundEnabled } from './c4Sound'
import { gameOutcome, tallyLine } from './gameOutcome'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'
import { useGameMode, type GameMode } from './gameMode'
import { useDifficulty } from './difficulty'
import { usePartnerOnline, PartnerOfflinePill } from './presence'
import { useGameSave } from './useGameSave'
import { useTurnAlerts, AlertsSection } from './turnAlerts'
import { useTurnCue } from './useTurnCue'
import { DieFace } from './DieFace'
import { GameChip } from './GameChip'
import { OptionButtons } from './OptionButtons'
import { optionsHint, readOptions, useGameOptions } from './gameOptions'
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'

// Pig against the other person in your household (or against the computer),
// sharing one row in Supabase like Connect Four and Mancala, with the same
// turn cues: vibrate on Android, pulse the status pill, chime if the sound
// opt-in is on, and a web push when the app is closed (same connect4_push
// opt-in and edge function).

// The mode chip's pick lives in gameMode.ts ("partner" or "computer"); this
// game remembers it under its own key.
const MODE_KEY = 'calbud-pig-mode'
const OPTIONS_KEY = 'calbud-pig-options'
const localKey = (householdId: string) => `calbud-pig-local-${householdId}`

const MODES: Record<PigMode, { label: string; rules: string }> = {
  classic: { label: 'Classic', rules: 'One die. A 1 loses the turn.' },
  'two-dice': { label: 'Two Dice', rules: 'Two dice added up. A 1 loses the turn, double 1s wipe your whole score.' },
  big: { label: 'Big Pig', rules: `Two dice. Doubles count twice, double 1s are worth ${BIG_PIG_DOUBLE_ONES}, a single 1 loses the turn.` },
  hog: { label: 'Hog', rules: 'Pick how many dice to throw, once per turn. Any 1 scores nothing.' },
  safe: { label: 'Safe Pig', rules: 'One die. A 1 ends the turn, but you keep half of it.' },
}

// The row's last action for a throw, so both phones can tell the same story.
const rollAction = (player: Player, dice: number[], result: PigRollResult): PigLastAction => ({
  player, value: dice[0], dice, busted: result.busted, banked: null, gained: result.gained, kept: result.kept, wiped: result.wiped,
})

// How long the die shakes before it lands, in ms (matches .pig-die-roll).
const ROLL_MS = 500

// A pre-action snapshot of a computer game, for undo.
interface LocalPigSnapshot {
  scores: [number, number]
  turnTotal: number
  turn: Player
  status: PigStatus
  winner: Player | null
  lastAction: PigLastAction | null
}

// This device's game against the computer, kept in localStorage.
interface LocalPig {
  scores: [number, number]
  turnTotal: number
  turn: Player
  status: PigStatus
  winner: Player | null
  startedBy: Player
  lastAction: PigLastAction | null
  // Missing on saves from before the modes: those are classic, to 100.
  mode?: PigMode
  target?: number
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
  // Pre-action snapshots for undo. Older saves predate it; missing is empty.
  history?: LocalPigSnapshot[]
}

// What the screen draws: the shared household game, or the local computer game.
interface PigView {
  scores: [number, number]
  turnTotal: number
  turn: Player
  status: PigStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The last roll or hold, or null on a fresh game or a reset.
  lastAction: PigLastAction | null
  options: PigOptions
}

const isLocalPig = (value: unknown): value is LocalPig =>
  isRecord(value) &&
  isPigState(value) &&
  (value.status === 'playing' || value.status === 'finished') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  // Older saved games predate lastAction; anything missing counts as "no mark".
  (value.lastAction === undefined ||
    value.lastAction === null ||
    (isRecord(value.lastAction) &&
      (value.lastAction.player === 0 || value.lastAction.player === 1) &&
      (value.lastAction.value === null || isDieValue(value.lastAction.value)) &&
      (value.lastAction.dice === undefined || (Array.isArray(value.lastAction.dice) && value.lastAction.dice.every(isDieValue))) &&
      (value.lastAction.banked === null || typeof value.lastAction.banked === 'number'))) &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number') &&
  // Older saved games predate the undo history; a malformed one just means
  // no undo until the next action starts recording.
  (value.history === undefined ||
    (Array.isArray(value.history) && value.history.every(isRecord)))

// The option columns to save. A plain classic game leaves them out while the
// row lacks them, so it keeps working before the migration is applied.
const rowOptions = (options: PigOptions, game: PigGame | null): Partial<PigOptions> =>
  game?.mode !== undefined || options.mode !== DEFAULT_PIG_OPTIONS.mode || options.target !== DEFAULT_PIG_OPTIONS.target
    ? { mode: options.mode, target: options.target }
    : {}

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

const wait = (ms: number) => new Promise<void>((resolve) => { window.setTimeout(resolve, ms) })
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function Pig({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = usePigGame(householdId)
  const { busy, setBusy, saveError, persist } = useGameSave(['pig', householdId], savePigGame)
  const [showOptions, setShowOptions] = useState(false)
  // Partner game or the local computer game; remembered across reloads.
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(PIG_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  // How hard the computer plays (shared by all the mini games).
  const [difficulty, switchDifficulty] = useDifficulty()
  // Whether the partner's phone is on the household presence channel.
  const partnerOnline = usePartnerOnline()
  // The computer game lives on this device only, in localStorage.
  const [local, setLocal] = useState<LocalPig | null>(() => loadLocalGame(localKey(householdId), isLocalPig))
  // Turn alerts: the chime opt-in and the push opt-in, shared with the other games.
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  // The mode and target this device starts new games with.
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, PIG_CHOICES)
  // True while the die shakes; the face lands when the shake ends.
  const [rolling, setRolling] = useState(false)
  // One action at a time: a fast double tap must not spend two rolls.
  const actingRef = useRef(false)

  const myPlayer: Player = mode === 'computer' ? 0 : game ? (game.player_one === me.id ? 0 : 1) : 0
  // The opponent's name on the cards and the end screen.
  const rivalName = mode === 'computer' ? 'Computer' : partner.display_name

  // What the screen shows: the shared household game, or this device's game
  // against the computer. A malformed row or save counts as "no game", so
  // the start screen offers a fresh one instead of crashing — a shared row
  // has outlived its columns before (the Mancala last_move fix).
  const sharedView: PigView | null = game !== null && isPigState({ scores: game.scores, turnTotal: game.turn_total, turn: game.turn })
    ? {
        scores: game.scores,
        turnTotal: game.turn_total,
        turn: game.turn,
        status: game.status,
        winner: game.winner,
        wins_one: game.wins_one,
        wins_two: game.wins_two,
        // The row may predate the column (or lack it): degrade to "no mark".
        lastAction: game.last_action ?? null,
        options: readOptions(game, PIG_CHOICES),
      }
    : null
  const localView: PigView | null = local !== null && isPigState(local)
    ? {
        scores: local.scores,
        turnTotal: local.turnTotal,
        turn: local.turn,
        status: local.status,
        winner: local.winner,
        wins_one: local.wins[0],
        wins_two: local.wins[1],
        lastAction: local.lastAction ?? null,
        options: readOptions(local, PIG_CHOICES),
      }
    : null
  const view: PigView | null = mode === 'computer' ? localView : sharedView
  const myTurn = !!view && view.status === 'playing' && view.turn === myPlayer && !busy && !rolling
  // The shared view and the local save both carry the rules state; this
  // narrows either down to what the rules functions take.
  const toState = (v: PigState): PigState => ({ scores: v.scores, turnTotal: v.turnTotal, turn: v.turn })

  const statusText = !view
    ? null
    : view.status === 'finished'
      ? view.winner === myPlayer
        ? 'You win!'
        : `${rivalName} wins!`
      : view.turn === myPlayer
        ? 'Your turn'
        : mode === 'computer'
          ? 'Computer is rolling…'
          : `${rivalName}'s turn`

  // What just happened, from the row's last action: your rolls and the
  // opponent's rolls read the same. A fresh game shows the goal instead.
  const actionLine = (() => {
    const action = view?.lastAction ?? null
    if (!action) return `First to ${view?.options.target ?? options.target} wins`
    const who = action.player === myPlayer ? 'You' : rivalName
    if (action.value !== null) {
      const dice = action.dice ?? [action.value]
      const rolled = dice.length === 1 ? `a ${dice[0]}` : dice.join(' + ')
      if (action.wiped) return `${who} rolled double 1s — the whole score is gone`
      if (action.kept) return `${who} rolled a 1 — kept ${action.kept} pts`
      if (action.busted) return `${who} rolled a 1 — ${view?.options.mode === 'hog' ? 'nothing scored' : 'the turn is lost'}`
      return dice.length === 1 ? `${who} rolled ${rolled}` : `${who} rolled ${rolled} for ${action.gained ?? 0} pts`
    }
    return `${who} banked ${action.banked ?? 0} pts`
  })()

  // The dice on the table: the last throw, or blank ones after a hold.
  const dice: (number | null)[] = view?.lastAction?.dice
    ?? (view?.lastAction?.value ? [view.lastAction.value] : Array<null>(diceInMode(view?.options.mode ?? 'classic')).fill(null))

  // The shared end-of-game screen: shows whenever the game is over, with
  // the series tally on the card, like the other games.
  const outcome = view ? gameOutcome(view.status !== 'playing', view.winner, myPlayer) : null
  const mySeriesWins = view ? (myPlayer === 0 ? view.wins_one : view.wins_two) : 0
  const theirSeriesWins = view ? view.wins_one + view.wins_two - mySeriesWins : 0

  // Cue when the turn passes to this phone: vibrate (Android), pulse the
  // status pill (every device) and chime if the sound opt-in is on.
  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, view?.status === 'playing')

  // This device's game against the computer: apply one action and remember
  // it, so it survives a reload. Nothing here touches the shared row.
  const setLocalOutcome = (next: PigState, winner: Player | null, action: PigLastAction) => {
    setLocal((prev) => {
      if (!prev) return prev
      const nextLocal: LocalPig = {
        ...prev,
        scores: next.scores,
        turnTotal: next.turnTotal,
        turn: next.turn,
        status: winner === null ? 'playing' : 'finished',
        winner,
        lastAction: action,
        wins: [
          prev.wins[0] + (winner === 0 ? 1 : 0),
          prev.wins[1] + (winner === 1 ? 1 : 0),
        ],
        // Remember where the game stood before this action, so undo can take
        // the last move (and the computer's answers to it) back.
        history: pushUndo(prev.history ?? [], {
          scores: prev.scores,
          turnTotal: prev.turnTotal,
          turn: prev.turn,
          status: prev.status,
          winner: prev.winner,
          lastAction: prev.lastAction,
        }),
      }
      saveLocalGame(localKey(householdId), nextLocal)
      return nextLocal
    })
  }

  // Land one action on the shared row (partner mode) or on this device's
  // game (computer mode). The turn only changes hands on a bust or a hold,
  // so the nudge goes out then — and only when the save landed.
  const applyAction = async (next: PigState, winner: Player | null, action: PigLastAction) => {
    if (mode === 'computer') {
      setLocalOutcome(next, winner, action)
      return
    }
    if (!game) return
    const nextRow: PigGame = {
      ...game,
      scores: next.scores,
      turn_total: next.turnTotal,
      turn: next.turn,
      status: winner === null ? 'playing' : 'finished',
      winner,
      wins_one: game.wins_one + (winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (winner === 1 ? 1 : 0),
      last_action: action,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(nextRow, 'Could not make that move. Try again.', game)
    if (saved && winner === null && next.turn !== myPlayer) {
      void notifyTurnPush(householdId, session?.access_token, 'pig')
    }
  }

  // One throw: the mode's dice, or as many as were picked in Hog.
  const roll = async (count: number) => {
    if (!view || !myTurn || actingRef.current) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    actingRef.current = true
    const dice = rollDice(count)
    setRolling(true)
    try {
      if (!reducedMotion()) await wait(ROLL_MS)
      if (isC4SoundEnabled()) playDropThud()
      const result = rollPig(toState(view), dice, view.options)
      if (!result) return
      await applyAction(result.state, result.winner, rollAction(myPlayer, dice, result))
    } finally {
      setRolling(false)
      actingRef.current = false
    }
  }

  const hold = async () => {
    if (!view || !myTurn || actingRef.current) return
    unlockAudio()
    actingRef.current = true
    try {
      const result = holdPig(toState(view), view.options)
      if (isC4SoundEnabled()) playSeedTick()
      await applyAction(result.state, result.winner, { player: myPlayer, value: null, busted: false, banked: result.banked })
    } finally {
      actingRef.current = false
    }
  }

  // The computer's turn: think for a moment, then take ONE step — a single
  // roll or the hold — so the human watches the turn build up. The effect
  // runs again after every state change, so the computer keeps stepping
  // until the turn changes hands or the game ends.
  useEffect(() => {
    if (mode !== 'computer' || !local || local.status !== 'playing' || local.turn !== 1) return
    let cancelled = false
    const id = window.setTimeout(() => {
      if (cancelled) return
      void runComputerStep()
    }, 750)
    return () => { cancelled = true; window.clearTimeout(id) }
  }, [mode, local, difficulty])

  const runComputerStep = async () => {
    if (!local || local.status !== 'playing' || local.turn !== 1 || actingRef.current) return
    actingRef.current = true
    setBusy(true)
    try {
      const rules = readOptions(local, PIG_CHOICES)
      const decision = computerPigDecision(toState(local), difficulty, rules)
      if (decision === 'roll') {
        const dice = rollDice(rules.mode === 'hog' ? computerHogDice(toState(local), difficulty, rules) : diceInMode(rules.mode))
        setRolling(true)
        if (!reducedMotion()) await wait(ROLL_MS)
        if (isC4SoundEnabled()) playDropThud()
        setRolling(false)
        const result = rollPig(toState(local), dice, rules)
        if (result) setLocalOutcome(result.state, result.winner, rollAction(1, dice, result))
      } else {
        if (isC4SoundEnabled()) playSeedTick()
        const result = holdPig(toState(local), rules)
        setLocalOutcome(result.state, result.winner, { player: 1, value: null, busted: false, banked: result.banked })
      }
    } finally {
      setBusy(false)
      actingRef.current = false
    }
  }

  // Undo (computer games only): one tap takes back the computer's answer to
  // your last action — or your own last action while the computer has not
  // answered yet. Hidden while the die shakes or a save runs.
  const canUndoMove = mode === 'computer' && !busy && !rolling && !!local && local.status === 'playing'
    && undoSteps(local.history ?? [], (snapshot) => snapshot.turn, 0) > 0
  const undo = () => {
    if (!local || local.status !== 'playing') return
    const history = local.history ?? []
    const steps = undoSteps(history, (snapshot) => snapshot.turn, 0)
    if (steps === 0) return
    const target = undoTo(history, (snapshot) => snapshot.turn, 0)
    if (!target) return
    const next: LocalPig = {
      ...local,
      scores: target.scores,
      turnTotal: target.turnTotal,
      turn: target.turn,
      status: target.status,
      winner: target.winner,
      lastAction: target.lastAction,
      history: history.slice(0, history.length - steps),
    }
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  const startLocalGame = () => {
    const next: LocalPig = {
      scores: [0, 0],
      turnTotal: 0,
      turn: 0,
      status: 'playing',
      winner: null,
      startedBy: 0,
      lastAction: null,
      ...options,
      wins: [0, 0],
      history: [],
    }
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  const changeMode = (next: GameMode) => {
    switchMode(next)
    setShowOptions(false)
  }

  // A game that just ended nudges the partner's phone once per finish, the
  // same pattern as the other games: the edge function derives the actual
  // result from the row, so a stale or wrong claim never changes the message.
  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'pig')
    }
  }, [mode, game?.status])

  // The opponent's roll lands on this phone through the shared row: shake
  // the die once for it. Never for my own roll (that shake already ran),
  // never on first load, and never under reduced motion.
  const lastActionRef = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (mode !== 'partner') return
    const action = view?.lastAction ?? null
    const sig = action === null ? null : JSON.stringify(action)
    const prev = lastActionRef.current
    lastActionRef.current = sig
    if (prev === undefined || sig === null || sig === prev) return
    if (action !== null && action.player === myPlayer) return
    if (reducedMotion()) return
    setRolling(true)
    if (isC4SoundEnabled()) playDropThud()
    const id = window.setTimeout(() => { setRolling(false) }, ROLL_MS)
    return () => { window.clearTimeout(id) }
  }, [view?.lastAction, mode, myPlayer])

  // Give the game up: in a computer game that hands the win to the
  // computer; in a partner game it is saved to the shared row.
  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const next: LocalPig = {
        ...local,
        status: 'finished',
        winner: 1,
        wins: [local.wins[0], local.wins[1] + 1],
      }
      setLocal(next)
      saveLocalGame(localKey(householdId), next)
      return
    }
    if (!game || busy || game.status !== 'playing') return
    const winner = other(myPlayer)
    await persist(
      {
        ...game,
        status: 'finished',
        winner,
        wins_one: game.wins_one + (winner === 0 ? 1 : 0),
        wins_two: game.wins_two + (winner === 1 ? 1 : 0),
        updated_at: new Date().toISOString(),
      },
      'Could not record the resignation. Try again.',
      game,
    )
  }

  // "Play again" / "New game": a fresh state on the same side it started on.
  // A new partner game alternates who starts, like the other games do, so
  // nobody starts twice in a row.
  const newGame = async () => {
    if (busy || actingRef.current) return
    if (mode === 'computer') {
      if (!local) return
      const nextStarter = other(local.startedBy)
      const next: LocalPig = {
        scores: [0, 0],
        turnTotal: 0,
        turn: nextStarter,
        status: 'playing',
        winner: null,
        startedBy: nextStarter,
        lastAction: null,
        ...options,
        wins: local.wins,
        history: [],
      }
      setLocal(next)
      saveLocalGame(localKey(householdId), next)
      return
    }
    if (!game) return
    const nextStarter = other(game.started_by)
    const next: PigGame = {
      ...game,
      scores: [0, 0],
      turn_total: 0,
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      // A reset clears the recorded action: there is nothing to show yet.
      last_action: null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.', game)
    // Whoever starts the new game gets the nudge; the edge function decides.
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'pig')
  }

  const startGame = async () => {
    const next: PigGame = {
      household_id: householdId,
      player_one: me.id,
      scores: [0, 0],
      turn_total: 0,
      started_by: 0,
      turn: 0,
      status: 'playing',
      winner: null,
      wins_one: 0,
      wins_two: 0,
      last_action: null,
      ...rowOptions(options, null),
      updated_at: new Date().toISOString(),
    }
    await persist(next, 'Could not start the game. Try again.', game)
  }

  // The mode and target pickers. Before the first roll a pick applies at
  // once; after it, it waits (computer) or is locked (shared game).
  const untouched = !!view && view.status === 'playing' && view.lastAction === null
  const shownOptions = mode === 'partner' && view ? view.options : options
  const lockOptions = busy || rolling || (mode === 'partner' && !!view && !untouched)
  const pickOptions = (next: typeof options) => {
    setOptions(next)
    if (!untouched) return
    if (mode === 'computer') {
      if (!local) return
      const restarted: LocalPig = { ...local, ...next }
      setLocal(restarted)
      saveLocalGame(localKey(householdId), restarted)
    } else if (game) {
      void persist({ ...game, ...rowOptions(next, game), updated_at: new Date().toISOString() }, 'Could not change that. Try again.', game)
    }
  }
  const optionPickers = (
    <>
      <OptionButtons
        label="Mode"
        value={shownOptions.mode}
        options={PIG_CHOICES.mode.map((value) => ({ value, label: MODES[value].label }))}
        onPick={(picked) => { pickOptions({ ...options, target: readOptions(shownOptions, PIG_CHOICES).target, mode: picked }) }}
        disabled={lockOptions}
        hint={MODES[shownOptions.mode].rules}
      />
      <OptionButtons
        label="Play to"
        value={shownOptions.target}
        options={[{ value: 50, label: '50' }, { value: 100, label: '100' }, { value: 200, label: '200' }]}
        onPick={(target) => { pickOptions({ ...readOptions(shownOptions, PIG_CHOICES), target: readOptions({ target }, PIG_CHOICES).target }) }}
        disabled={lockOptions}
        hint={optionsHint(mode === 'computer', !!view, untouched)}
      />
    </>
  )

  const backButton = (
    <button type="button" onClick={onBack} className="text-link font-semibold">← Back</button>
  )

  if (loading) {
    return (
      <div className="space-y-4">
        {backButton}
        <p className="text-center text-muted">Loading…</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {backButton}
        {(mode === 'computer' || (mode === 'partner' && game)) && (
          <GameChip
            label="•••"
            ariaLabel="Options"
            expanded={showOptions}
            onClick={() => { setShowOptions((v) => !v) }}
          />
        )}
        <GameChip
          label={mode === 'computer' ? 'vs Computer' : 'With partner'}
          disabled={busy}
          onClick={() => { changeMode(mode === 'computer' ? 'partner' : 'computer') }}
        />
        <h1 className="ml-auto text-2xl font-extrabold text-ink">Pig</h1>
      </div>

      {error && <p className="text-center text-sm text-danger">{error}</p>}

      {/* The computer-mode options card sits OUTSIDE the start/game branch:
          nested inside it, the card would be invisible on the pre-game
          start screen. */}
      {showOptions && mode === 'computer' && (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">Difficulty</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(['chill', 'savy'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={difficulty === level}
                  onClick={() => { switchDifficulty(level) }}
                  className={`px-2 py-1.5 rounded-xl border text-sm font-bold shadow-card ${difficulty === level ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                  {level === 'chill' ? 'Chill' : 'Savy'}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">
              {difficulty === 'chill'
                ? 'Plays it safe and banks early.'
                : 'Weighs the odds, and plays braver when behind, safer when ahead.'}
            </p>
          </div>
          {view && optionPickers}
          {local && local.status === 'playing' && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Give up</p>
              <ResignButton rivalName="Computer" disabled={busy} onResign={() => { void resign() }} />
            </div>
          )}
        </div>
      )}

      {!view ? (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card p-4 space-y-3 text-center">
          <p className="text-sm text-muted">
            {mode === 'computer'
              ? 'A quick game of Pig against the computer. Bank points before a 1 steals them. Wins here stay on this device and never count toward the household tallies.'
              : `Play Pig with ${partner.display_name}. Bank points before a 1 steals them. Every move syncs to their phone right away.`}
          </p>
          {optionPickers}
          <button
            type="button"
            onClick={() => { if (mode === 'computer') { startLocalGame() } else { void startGame() } }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card">
            {mode === 'computer' ? 'Play vs computer' : 'Start game'}
          </button>
          {saveError && <p className="text-center text-sm text-danger">{saveError}</p>}
        </div>
      ) : (
        <>
          {/* Wins and status: my card, the status pill, their card. The active
              side's card gets the gold ring. */}
          <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {([myPlayer, other(myPlayer)] as Player[]).map((player, idx) => {
              const wins = player === 0 ? view.wins_one : view.wins_two
              const name = player === myPlayer ? me.display_name : rivalName
              const active = view.status === 'playing' && view.turn === player
              return (
                <div key={player} className="contents">
                  {idx === 1 && (
                    <>
                      <span
                        onAnimationEnd={clearPulse}
                        className={`justify-self-center whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-bold shadow-card bg-game-accent text-white ${pulsing ? 'c4-turn-pulse' : ''}`}>
                        {statusText}
                      </span>
                      <span aria-live="polite" className="sr-only">{statusText}</span>
                    </>
                  )}
                  <div className={`bg-card rounded-2xl shadow-card p-1.5 ${active ? 'ring-2 ring-c4-gold' : ''}`}>
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-ink truncate min-w-0">{name}</p>
                      {mode === 'partner' && player !== myPlayer && partnerOnline === true && (
                        <span aria-label={`${name} is online`} className="shrink-0 w-2.5 h-2.5 rounded-full bg-ring ring-1 ring-ink" />
                      )}
                    </div>
                    <p className="text-lg font-extrabold text-ink leading-none">
                      {wins} <span className="text-xs font-semibold text-muted">wins</span>
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          {/* The wooden panel: the die, the scores on a dark inset (white
              small text fails contrast on the light oak), and the two moves. */}
          <div className="max-w-sm mx-auto mancala-board rounded-3xl p-4 space-y-3">
            <p className="text-center text-xs font-bold text-white">
              <span className="inline-block rounded-full bg-mancala-hole px-2.5 py-1">{MODES[view.options.mode].label} · first to {view.options.target}</span>
            </p>
            <div className="mx-auto flex max-w-64 min-h-20 flex-wrap items-center justify-center gap-2">
              {dice.map((value, index) => (
                <div key={index} className={rolling ? 'pig-die-rolling' : ''}>
                  <DieFace value={value} className={dice.length > 2 ? 'w-12 h-12 p-1.5' : 'w-20 h-20 p-2'} />
                </div>
              ))}
            </div>
            <div className="bg-mancala-hole rounded-2xl px-3 py-2 space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-bold text-white truncate min-w-0">
                  {me.display_name} <span className="text-lg font-extrabold tabular-nums">{view.scores[myPlayer]}</span>
                </p>
                <p className="text-sm font-bold text-white truncate min-w-0 text-right">
                  {rivalName} <span className="text-lg font-extrabold tabular-nums">{view.scores[other(myPlayer)]}</span>
                </p>
              </div>
              {view.options.mode !== 'hog' && (
                <p className="text-center text-sm font-bold text-white">
                  This turn: <span className="tabular-nums">{view.turnTotal}</span> pts
                </p>
              )}
              <p className="text-center text-xs text-white/80">{actionLine}</p>
            </div>
            {view.options.mode === 'hog' ? (
              <div role="group" aria-label="How many dice to throw" className="space-y-1.5">
                <p className="text-center text-xs font-bold text-white">
                  <span className="inline-block rounded-full bg-mancala-hole px-2.5 py-1">How many dice?</span>
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {Array.from({ length: HOG_MAX_DICE }, (_, i) => i + 1).map((count) => (
                    <button
                      key={count}
                      type="button"
                      disabled={!myTurn}
                      aria-label={count === 1 ? 'Throw 1 die' : `Throw ${count} dice`}
                      onClick={() => { void roll(count) }}
                      className="py-3 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                      {count}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!myTurn}
                  onClick={() => { void roll(diceInMode(view.options.mode)) }}
                  className="px-4 py-3 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                  Roll
                </button>
                <button
                  type="button"
                  disabled={!myTurn || view.turnTotal === 0}
                  onClick={() => { void hold() }}
                  className="px-4 py-3 bg-card text-ink border border-line rounded-2xl font-bold shadow-card disabled:opacity-60">
                  Hold
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => { void newGame() }}
              className="px-5 py-2 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
              {view.status === 'playing' ? 'New game' : 'Play again'}
            </button>
            {canUndoMove && (
              <button
                type="button"
                onClick={undo}
                aria-label="Undo your last move"
                className="px-3 py-1.5 rounded-xl border border-line bg-card text-ink text-sm font-bold shadow-card">
                Undo
              </button>
            )}
          </div>

          {saveError && <p className="text-center text-sm text-danger">{saveError}</p>}

          {showOptions && mode === 'partner' && game && (
            <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
              {optionPickers}
              <div className="space-y-3">
                <p className="text-sm font-semibold text-ink">Turn alerts</p>
                <AlertsSection
                  soundOn={soundOn}
                  pushEnabled={pushEnabled}
                  pushBusy={pushBusy}
                  pushNote={pushNote}
                  onToggleSound={toggleSound}
                  onTogglePush={() => { void togglePush() }}
                />
              </div>
              {view.status === 'playing' && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-ink">Give up</p>
                  <ResignButton rivalName={rivalName} disabled={busy} onResign={() => { void resign() }} />
                </div>
              )}
            </div>
          )}

          {outcome && (
            <GameResult
              outcome={outcome}
              partnerName={rivalName}
              detail={tallyLine(me.display_name, mySeriesWins, theirSeriesWins, rivalName)}
              onPlayAgain={() => { void newGame() }}
              busy={busy}
            />
          )}
        </>
      )}
      {mode === 'partner' && partnerOnline === false && <PartnerOfflinePill name={rivalName} />}
    </div>
  )
}