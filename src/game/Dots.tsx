import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import {
  applyDotsMove,
  boxName,
  boxesOfLine,
  describeLine,
  dotsScores,
  dotsWinner,
  DOTS_CHOICES,
  emptyDotsState,
  horizontalLine,
  isDotsState,
  isDotsLastMove,
  other,
  sizeOfDots,
  verticalLine,
  type DotsLastMove,
  type DotsRules,
  type DotsState,
  type DotsStatus,
  type DotsValue,
  type Player,
} from './dotsRules'
import { C4_PALETTE, defaultColorsOrdered, defaultGameColors, similarColors } from './connect4'
import { computerDotsLine } from './dotsComputer'
import { saveDotsGame, type DotsGame } from './dotsApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { DOTS_SOURCE, useDotsGame } from './useDotsGame'
import { isWaiting, useCatchUp } from './sharedGame'
import { unlockAudio, playDropThud, isC4SoundEnabled } from './c4Sound'
import { gameOutcome, tallyLine } from './gameOutcome'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'
import { useGameMode, type GameMode } from './gameMode'
import { useDifficulty } from './difficulty'
import { usePartnerOnline, PartnerOfflinePill } from './presence'
import { useGameSave } from './useGameSave'
import { useTurnAlerts, AlertsSection } from './turnAlerts'
import { useTurnCue } from './useTurnCue'
import { GameChip } from './GameChip'
import { ScoreStrip } from './ScoreStrip'
import { OptionButtons } from './OptionButtons'
import { optionsHint, useGameOptions, type OptionsOf } from './gameOptions'
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'

// Dots and Boxes against the other person in your household (or against the
// computer), sharing one row in Supabase like the other mini games, with the
// same turn cues: vibrate on Android, pulse the status pill, chime if the
// sound opt-in is on, and a web push when the app is closed (same
// connect4_push opt-in and edge function).

// The mode chip's pick lives in gameMode.ts ("partner" or "computer"); this
// game remembers it under its own key.
const MODE_KEY = 'calbud-dots-mode'
const OPTIONS_KEY = 'calbud-dots-options'
const localKey = (householdId: string) => `calbud-dots-local-${householdId}`

// The board is drawn on a grid of 11 x 11 slots: dots on the even/even
// crossings, line buttons on the even-odd (horizontal) and odd-even
// (vertical) slots, and the squares on the odd/odd slots. The dot tracks
// are a fixed width; the square tracks between them share the rest, and the
// square board keeps the squares square.
const boardTemplate = (size: number, track: number) => `repeat(${size}, ${track}px minmax(0, 1fr)) ${track}px`

// A pre-action snapshot of a computer game, for undo.
interface LocalDotsSnapshot {
  lines: DotsValue[]
  boxes: DotsValue[]
  turn: Player
  status: DotsStatus
  winner: Player | null
  lastMove: DotsLastMove | null
}

// This device's game against the computer, kept in localStorage.
interface LocalDots {
  lines: DotsValue[]
  boxes: DotsValue[]
  turn: Player
  status: DotsStatus
  winner: Player | null
  startedBy: Player
  lastMove: DotsLastMove | null
  // Missing in saves from before the "fewest" game.
  rules?: DotsRules
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
  // Pre-action snapshots for undo. Older saves predate it; missing is empty.
  history?: LocalDotsSnapshot[]
}

// What the screen draws: the shared household game, or the local computer
// game.
interface DotsView {
  lines: DotsValue[]
  boxes: DotsValue[]
  turn: Player
  status: DotsStatus
  winner: Player | null
  rules: DotsRules
  wins_one: number
  wins_two: number
  // The last line drawn, or null on a fresh game or a reset.
  lastMove: DotsLastMove | null
}

const isLocalDots = (value: unknown): value is LocalDots =>
  isRecord(value) &&
  isDotsState({ lines: value.lines, boxes: value.boxes, turn: value.turn }) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  // Older saved games predate lastMove; anything missing counts as "no mark".
  (value.lastMove === undefined || value.lastMove === null || isDotsLastMove(value.lastMove)) &&
  (value.rules === undefined || value.rules === 'most' || value.rules === 'fewest') &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number') &&
  // Older saved games predate the undo history; a malformed one just means
  // no undo until the next action starts recording.
  (value.history === undefined ||
    (Array.isArray(value.history) && value.history.every(isRecord)))

type DotsBoardStyle = CSSProperties & { '--track': string; '--squares': number }

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function Dots({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useDotsGame(householdId)
  const { busy, setBusy, saveError, persist } = useGameSave(['dots', householdId], saveDotsGame)
  const [showOptions, setShowOptions] = useState(false)
  // Partner game or the local computer game; remembered across reloads.
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(DOTS_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  // How hard the computer plays (shared by all the mini games).
  const [difficulty, switchDifficulty] = useDifficulty()
  // The board and mode new games start with on this device.
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, DOTS_CHOICES)
  // Whether the partner's phone is on the household presence channel.
  const partnerOnline = usePartnerOnline()
  // The computer game lives on this device only, in localStorage.
  const [local, setLocal] = useState<LocalDots | null>(() => loadLocalGame(localKey(householdId), isLocalDots))
  // Turn alerts: the chime opt-in and the push opt-in, shared with the other games.
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  // One action at a time: a fast double tap must not spend two moves.
  const actingRef = useRef(false)

  const myPlayer: Player = mode === 'computer' ? 0 : game ? (game.player_one === me.id ? 0 : 1) : 0
  // The opponent's name on the cards and the end screen.
  const rivalName = mode === 'computer' ? 'Computer' : partner.display_name

  // What the screen shows: the shared household game, or this device's game
  // against the computer. A malformed row or save counts as "no game", so
  // the start screen offers a fresh one instead of crashing — a shared row
  // has outlived its columns before (the Mancala last_move fix).
  const sharedView: DotsView | null = game !== null && isDotsState({ lines: game.lines, boxes: game.boxes, turn: game.turn })
    ? {
        lines: game.lines,
        boxes: game.boxes,
        turn: game.turn,
        status: game.status,
        winner: game.winner,
        rules: game.rules === 'fewest' ? 'fewest' : 'most',
        wins_one: game.wins_one,
        wins_two: game.wins_two,
        // The row may predate the column (or lack it): degrade to "no mark".
        lastMove: game.last_move ?? null,
      }
    : null
  const localView: DotsView | null = local !== null && isDotsState({ lines: local.lines, boxes: local.boxes, turn: local.turn })
    ? {
        lines: local.lines,
        boxes: local.boxes,
        turn: local.turn,
        status: local.status,
        winner: local.winner,
        rules: local.rules ?? 'most',
        wins_one: local.wins[0],
        wins_two: local.wins[1],
        lastMove: local.lastMove ?? null,
      }
    : null
  const view: DotsView | null = mode === 'computer' ? localView : sharedView
  const myTurn = !!view && view.status === 'playing' && view.turn === myPlayer && !busy

  const state: DotsState | null = view ? { lines: view.lines, boxes: view.boxes, turn: view.turn } : null
  const scores = state ? dotsScores(state) : null

  // Line colors: the two people's Calbud colors, or the palette pair when
  // theirs are too similar to tell apart — the same rule Connect Four plays
  // by. Against the computer you keep your own color and the computer takes
  // the first palette color that is easy to tell apart from yours.
  const [calbudA, calbudB] = defaultGameColors(me.color, partner.color)
  const lineColor = (player: Player): string => {
    if (mode === 'computer') {
      if (player === 0) return me.color
      return C4_PALETTE.find((color) => !similarColors(me.color, color)) ?? C4_PALETTE[0]
    }
    // Player 0 is player_one, which is not always "me": order the default
    // pair by who created the row so each person's lines stay their color.
    return defaultColorsOrdered(game ? game.player_one === me.id : true, calbudA, calbudB)[player]
  }

  const statusText = !view
    ? null
    : view.status === 'finished'
      ? view.winner === null
        ? "It's a draw"
        : view.winner === myPlayer
          ? 'You win!'
          : `${rivalName} wins!`
      : view.turn === myPlayer
        ? 'Your turn'
        : mode === 'computer'
          ? 'Computer is thinking…'
          : `${rivalName}'s turn`

  const size = view ? sizeOfDots(view) : 5

  // What just happened, from the row's last line: your move and the
  // opponent's move read the same. A fresh game shows the goal instead.
  const actionLine = (() => {
    const move = view?.lastMove ?? null
    if (!view || !state || !move) return view?.rules === 'fewest' ? 'Fewest squares wins. Taking one makes you go again' : 'Complete the fourth side of a square to take it — and go again'
    const who = move.player === myPlayer ? 'You' : rivalName
    if (!move.captured) return `${who} drew a line`
    // The squares the line just completed: owned by the mover now, and a
    // completed square always carries all four of its lines, so these are
    // exactly the ones this line took.
    const taken = boxesOfLine(move.line, size).filter((box) => state.boxes[box] === (move.player === 0 ? 1 : 2))
    const names = taken.map((box) => boxName(box, size)).join(' and ')
    const again = view.status === 'playing' && move.player === view.turn ? (move.player === myPlayer ? ' — go again!' : ' and goes again') : ''
    return `${who} took ${names}${again}`
  })()

  // The shared end-of-game screen: shows whenever the game is over, with
  // the series tally on the card, like the other games.
  const outcome = view ? gameOutcome(view.status !== 'playing', view.winner, myPlayer) : null
  const mySeriesWins = view ? (myPlayer === 0 ? view.wins_one : view.wins_two) : 0
  const theirSeriesWins = view ? view.wins_one + view.wins_two - mySeriesWins : 0

  // Cue when the turn passes to this phone: vibrate (Android), pulse the
  // status pill (every device) and chime if the sound opt-in is on.
  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, view?.status === 'playing')

  // Land one result on this device's game (computer mode) and remember it,
  // so it survives a reload. Nothing here touches the shared row.
  const setLocalOutcome = (lines: DotsValue[], boxes: DotsValue[], turn: Player, captured: boolean, finished: boolean, mover: Player, line: number) => {
    setLocal((prev) => {
      if (!prev) return prev
      const winner = finished ? dotsWinner({ lines, boxes, turn }, prev.rules) : null
      const nextLocal: LocalDots = {
        ...prev,
        lines,
        boxes,
        turn,
        status: finished ? 'finished' : 'playing',
        winner,
        lastMove: { player: mover, line, captured },
        wins: [
          prev.wins[0] + (winner === 0 ? 1 : 0),
          prev.wins[1] + (winner === 1 ? 1 : 0),
        ],
        // Remember where the game stood before this action, so undo can take
        // the last move (and the computer's answers to it) back.
        history: pushUndo(prev.history ?? [], {
          lines: prev.lines,
          boxes: prev.boxes,
          turn: prev.turn,
          status: prev.status,
          winner: prev.winner,
          lastMove: prev.lastMove,
        }),
      }
      saveLocalGame(localKey(householdId), nextLocal)
      return nextLocal
    })
  }

  // Land one result on the shared row (partner mode). The nudge goes out
  // only when the turn really changed hands and the save landed.
  const landShared = async (lines: DotsValue[], boxes: DotsValue[], turn: Player, captured: boolean, finished: boolean, mover: Player, line: number) => {
    if (!game) return
    const winner = finished ? dotsWinner({ lines, boxes, turn }, game.rules) : null
    const nextRow: DotsGame = {
      ...game,
      lines,
      boxes,
      turn,
      status: finished ? 'finished' : 'playing',
      winner,
      wins_one: game.wins_one + (winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (winner === 1 ? 1 : 0),
      last_move: { player: mover, line, captured },
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(nextRow, 'Could not make that move. Try again.')
    if (saved && !finished && turn !== myPlayer) {
      void notifyTurnPush(householdId, session?.access_token, 'dots')
    }
  }

  // One tap on a line: claim it, take the square it completes (if any), and
  // land the result on whichever game this mode uses.
  const play = async (line: number) => {
    if (!state || !myTurn || actingRef.current) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    actingRef.current = true
    try {
      const result = applyDotsMove(state, line)
      if (!result) return
      if (isC4SoundEnabled()) playDropThud()
      if (mode === 'computer') {
        setLocalOutcome(result.state.lines, result.state.boxes, result.turn, result.captured, result.finished, myPlayer, line)
      } else {
        await landShared(result.state.lines, result.state.boxes, result.turn, result.captured, result.finished, myPlayer, line)
      }
    } finally {
      actingRef.current = false
    }
  }

  // The computer's turn: think for a moment, then play. The effect runs
  // again after every state change, so a captured square (the turn stays
  // with the computer) keeps it moving until the turn changes hands or the
  // game ends.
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
      const line = computerDotsLine({ lines: local.lines, boxes: local.boxes, turn: 1 }, difficulty, local.rules)
      if (line === null) return
      const result = applyDotsMove({ lines: local.lines, boxes: local.boxes, turn: 1 }, line)
      if (!result) return
      if (isC4SoundEnabled()) playDropThud()
      setLocalOutcome(result.state.lines, result.state.boxes, result.turn, result.captured, result.finished, 1, line)
    } finally {
      setBusy(false)
      actingRef.current = false
    }
  }

  // Undo (computer games only): one tap takes back the computer's answer to
  // your last move — or your own last move while the computer has not
  // answered yet. Hidden while a save runs.
  const canUndoMove = mode === 'computer' && !busy && !!local && local.status === 'playing'
    && undoSteps(local.history ?? [], (snapshot) => snapshot.turn, 0) > 0
  const undo = () => {
    if (!local || local.status !== 'playing') return
    const history = local.history ?? []
    const steps = undoSteps(history, (snapshot) => snapshot.turn, 0)
    if (steps === 0) return
    const target = undoTo(history, (snapshot) => snapshot.turn, 0)
    if (!target) return
    const next: LocalDots = {
      ...local,
      lines: target.lines,
      boxes: target.boxes,
      turn: target.turn,
      status: target.status,
      winner: target.winner,
      lastMove: target.lastMove,
      history: history.slice(0, history.length - steps),
    }
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  const startLocalGame = () => {
    const fresh = emptyDotsState(options.size)
    const next: LocalDots = {
      lines: fresh.lines,
      boxes: fresh.boxes,
      rules: options.rules,
      turn: 0,
      status: 'playing',
      winner: null,
      startedBy: 0,
      lastMove: null,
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
  // result from the row, so a stale or wrong claim never changes the
  // message (a draw reads "It's a draw in Dots & Boxes!").
  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'dots')
    }
  }, [mode, game?.status])

  // Give the game up: in a computer game that hands the win to the
  // computer; in a partner game it is saved to the shared row.
  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const next: LocalDots = {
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
    )
  }

  // "Play again" / "New game": a fresh board, alternating who starts, like
  // the other games do, so nobody starts twice in a row.
  const newGame = async () => {
    if (busy || actingRef.current) return
    if (mode === 'computer') {
      if (!local) return
      const nextStarter = other(local.startedBy)
      const fresh = emptyDotsState(options.size)
      const next: LocalDots = {
        lines: fresh.lines,
        boxes: fresh.boxes,
        rules: options.rules,
        turn: nextStarter,
        status: 'playing',
        winner: null,
        startedBy: nextStarter,
        lastMove: null,
        wins: local.wins,
        history: [],
      }
      setLocal(next)
      saveLocalGame(localKey(householdId), next)
      return
    }
    if (!game) return
    const nextStarter = other(game.started_by === 0 || game.started_by === 1 ? game.started_by : 0)
    const fresh = emptyDotsState(size)
    const next: DotsGame = {
      ...game,
      lines: fresh.lines,
      boxes: fresh.boxes,
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      // A reset clears the recorded line: there is nothing to show yet.
      last_move: null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.')
    // Whoever starts the new game gets the nudge; the edge function decides.
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'dots')
  }

  const startGame = async () => {
    const fresh = emptyDotsState(options.size)
    const next: DotsGame = {
      household_id: householdId,
      player_one: me.id,
      lines: fresh.lines,
      boxes: fresh.boxes,
      rules: options.rules,
      started_by: 0,
      turn: 0,
      status: 'playing',
      winner: null,
      wins_one: 0,
      wins_two: 0,
      last_move: null,
      updated_at: new Date().toISOString(),
    }
    await persist(next, 'Could not start the game. Try again.')
  }

  // Nobody has made a choice on this board yet, so its options can change.
  // (The computer may have opened; that doesn't lock anything.)
  const untouched = view?.status === 'playing' && (mode === 'computer'
    ? !(local?.history ?? []).some((snapshot) => snapshot.turn === 0)
    : view.lastMove === null)
  // Partner games show the options they are being played with.
  const shownOptions = mode === 'partner' && view ? { size, rules: view.rules } : options
  const pickOptions = (next: OptionsOf<typeof DOTS_CHOICES>) => {
    setOptions(next)
    if (!untouched) return
    if (mode === 'computer') {
      if (!local) return
      const restarted: LocalDots = { ...local, lines: emptyDotsState(next.size).lines, boxes: emptyDotsState(next.size).boxes, rules: next.rules, turn: local.startedBy, lastMove: null, history: [] }
      setLocal(restarted)
      saveLocalGame(localKey(householdId), restarted)
    } else if (game) {
      void persist({ ...game, lines: emptyDotsState(next.size).lines, boxes: emptyDotsState(next.size).boxes, rules: next.rules, updated_at: new Date().toISOString() }, 'Could not change that. Try again.')
    }
  }
  const lockOptions = busy || (mode === 'partner' && !!view && !untouched)
  const optionPickers = (
    <>
      <OptionButtons
        label="Board"
        value={shownOptions.size}
        options={[{ value: 4, label: '4 × 4' }, { value: 5, label: '5 × 5' }, { value: 7, label: '7 × 7' }]}
        onPick={(size) => { pickOptions({ ...shownOptions, size }) }}
        disabled={lockOptions}
      />
      <OptionButtons
        label="Mode"
        value={shownOptions.rules}
        options={[{ value: 'most', label: 'Most squares' }, { value: 'fewest', label: 'Fewest squares' }]}
        onPick={(rules) => { pickOptions({ ...shownOptions, rules }) }}
        disabled={lockOptions}
        hint={[shownOptions.rules === 'fewest' ? 'Fewest squares wins, so try not to finish any.' : 'Most squares wins when the board is full.', optionsHint(mode === 'computer', !!view, untouched)].filter(Boolean).join(' ')}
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

  // One slot of the board grid: a dot, a line button or a square.
  const across = 2 * size + 1
  const track = size === 7 ? 13 : 16
  const renderCell = (row: number, col: number) => {
    const key = row * across + col
    const evenRow = row % 2 === 0
    const evenCol = col % 2 === 0
    if (evenRow && evenCol) {
      // A dot on the crossing.
      return (
        <span key={key} className="flex items-center justify-center">
          <span aria-hidden="true" className="dots-dot w-[85%] h-[85%] rounded-full bg-game-dot" />
        </span>
      )
    }
    if (evenRow) {
      // A horizontal line: dot row row/2, gap (col-1)/2.
      const line = horizontalLine(row / 2, (col - 1) / 2, size)
      return renderLineButton(key, line, false)
    }
    if (evenCol) {
      // A vertical line: square row (row-1)/2, dot column col/2.
      const line = verticalLine((row - 1) / 2, col / 2, size)
      return renderLineButton(key, line, true)
    }
    // A square: row (row-1)/2, column (col-1)/2.
    const box = ((row - 1) / 2) * size + (col - 1) / 2
    const owner: Player | null = view && view.boxes[box] === 1 ? 0 : view && view.boxes[box] === 2 ? 1 : null
    // The square (or two) the last line completed gets the same cream ring
    // as the line itself.
    const last = view?.lastMove ?? null
    const justTaken = last !== null && last.captured && owner === last.player && boxesOfLine(last.line, size).includes(box)
    return (
      <span key={key} className="relative min-w-0 min-h-0">
        {owner !== null && (
          <span
            role="img"
            aria-label={`${boxName(box, size)}, ${owner === myPlayer ? 'yours' : `${rivalName}'s`}`}
            className={`absolute inset-[5%] rounded-[5px] ${justTaken ? 'c4-last' : 'c4-disc'}`}
            style={{ backgroundColor: lineColor(owner) }}
          />
        )}
      </span>
    )
  }

  const renderLineButton = (key: number, line: number, isVertical: boolean) => {
    const owner: Player | null = view && view.lines[line] === 1 ? 0 : view && view.lines[line] === 2 ? 1 : null
    const taken = owner !== null
    const isLast = view?.lastMove?.line === line
    const label = `${describeLine(line, size)}, ${taken ? `taken by ${owner === myPlayer ? 'you' : rivalName}` : myTurn ? 'available' : 'empty'}`
    return (
      <button
        key={key}
        type="button"
        disabled={taken || !myTurn}
        onClick={() => { void play(line) }}
        aria-label={label}
        // The tap class grows the target past the thin track, into the
        // neighbouring squares' cells (z-10 keeps the hit there).
        className={`group relative z-10 flex items-center justify-center w-full h-full outline-none ${isVertical ? 'dots-tap-v' : 'dots-tap-h'}`}>
        <span
          className={`rounded-full ${isVertical ? 'h-full w-1.5' : 'w-full h-1.5'} ${isLast ? 'c4-last' : taken ? 'c4-disc' : myTurn ? 'bg-white/60 group-hover:bg-white group-focus-visible:bg-white group-active:bg-white' : 'bg-white/60'}`}
          style={owner !== null ? { backgroundColor: lineColor(owner) } : undefined}
        />
      </button>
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
        <h1 className="ml-auto text-lg sm:text-2xl font-extrabold text-ink">Dots &amp; Boxes</h1>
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
              {shownOptions.rules === 'fewest'
                ? difficulty === 'chill' ? 'Avoids squares while it can.' : 'Avoids squares and tries to leave you no way out.'
                : difficulty === 'chill'
                ? 'Grabs any free square it spots.'
                : 'Takes free squares and never opens new ones for you.'}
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
              ? 'A quick game of Dots & Boxes against the computer. Draw lines between the dots; complete the fourth side of a square to take it and go again. Wins here stay on this device and never count toward the household tallies.'
              : `Play Dots & Boxes with ${partner.display_name}. Draw lines between the dots; complete the fourth side of a square to take it and go again. Every move syncs to their phone right away.`}
          </p>
          {optionPickers}
          <button
            type="button"
            onClick={() => { if (mode === 'computer') { startLocalGame() } else { void startGame() } }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card">
            {mode === 'computer' ? 'Play vs computer' : 'Start game'}
          </button>
          <p className="text-xs text-muted">
            Completing a square buys another turn.
          </p>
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
                  <div className={`min-w-0 bg-card rounded-2xl shadow-card p-1.5 ${active ? 'ring-2 ring-c4-gold' : ''}`}>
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

          {/* The wooden panel: the dot grid straight on the wood, and below it
              the square counts, where each name carries its color. */}
          <div className="max-w-sm mx-auto mancala-board rounded-3xl p-2 space-y-2">
            <div className="p-1">
              <div
                className="dots-board grid w-full aspect-square"
                style={{
                  gridTemplateColumns: boardTemplate(size, track),
                  gridTemplateRows: boardTemplate(size, track),
                  '--track': `${track}px`,
                  '--squares': size,
                } as DotsBoardStyle}>
                {Array.from({ length: across * across }, (_, i) => renderCell(Math.floor(i / across), i % across))}
              </div>
            </div>
            <ScoreStrip
              sides={[
                { name: me.display_name, score: scores ? scores[myPlayer] : 0, mark: <span className="w-3 h-3 rounded-sm c4-disc" style={{ backgroundColor: lineColor(myPlayer) }} /> },
                { name: rivalName, score: scores ? scores[other(myPlayer)] : 0, mark: <span className="w-3 h-3 rounded-sm c4-disc" style={{ backgroundColor: lineColor(other(myPlayer)) }} /> },
              ]}
              line={actionLine}
            />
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
