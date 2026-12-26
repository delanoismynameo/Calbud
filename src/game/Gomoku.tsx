import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import {
  applyGomokuMove,
  cellToCoord,
  DEFAULT_WIN_LENGTH,
  emptyGomokuBoard,
  GOMOKU_CHOICES,
  gomokuScores,
  legalMoves,
  other,
  isGomokuBoard,
  isGomokuLastMove,
  isGomokuWinLength,
  sizeOfGomoku,
  winningLine,
  type Player,
  type GomokuBoard,
  type GomokuLastMove,
  type GomokuMoveResult,
  type GomokuStatus,
  type GomokuWinLength,
} from './gomokuRules'
import { computerGomokuMove } from './gomokuComputer'
import { saveGomokuGame, type GomokuGame } from './gomokuApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { GOMOKU_SOURCE, useGomokuGame } from './useGomokuGame'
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
import { SquareBoard } from './SquareBoard'
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'

// Gomoku against the other person in your household (or against
// the computer), sharing one row in Supabase like the other mini games, with
// the same turn cues: vibrate on Android, pulse the status pill, chime if
// the sound opt-in is on, and a web push when the app is closed (same
// connect4_push opt-in and edge function).

// The mode chip's pick lives in gameMode.ts ("partner" or "computer"); this
// game remembers it under its own key.
const MODE_KEY = 'calbud-gomoku-mode'
const OPTIONS_KEY = 'calbud-gomoku-options'
const localKey = (householdId: string) => `calbud-gomoku-local-${householdId}`

// The two stone colors: the side that started the game (started_by) plays
// dark, the other side plays light — like a real Gomoku set.
const DARK_STONE = 'bg-stone-dark'
const LIGHT_STONE = 'bg-game-dot'

// A pre-action snapshot of a computer game, for undo.
interface LocalGomokuSnapshot {
  board: GomokuBoard
  turn: Player
  status: GomokuStatus
  winner: Player | null
  lastMove: GomokuLastMove | null
}

// This device's game against the computer, kept in localStorage.
interface LocalGomoku {
  board: GomokuBoard
  turn: Player
  status: GomokuStatus
  winner: Player | null
  startedBy: Player
  lastMove: GomokuLastMove | null
  // How many in a row win; missing in older saves, which are 5.
  win?: GomokuWinLength
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
  // Pre-action snapshots for undo. Older saves predate it; missing is empty.
  history?: LocalGomokuSnapshot[]
}

// What the screen draws: the shared household game, or the local computer
// game.
interface GomokuView {
  board: GomokuBoard
  turn: Player
  status: GomokuStatus
  winner: Player | null
  startedBy: Player
  win: GomokuWinLength
  wins_one: number
  wins_two: number
  // The last placement, or null on a fresh game or a reset.
  lastMove: GomokuLastMove | null
}

const isLocalGomoku = (value: unknown): value is LocalGomoku =>
  isRecord(value) &&
  isGomokuBoard(value.board) &&
  (value.turn === 0 || value.turn === 1) &&
  (value.status === 'playing' || value.status === 'finished') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  (value.win === undefined || isGomokuWinLength(value.win)) &&
  // Older saved games predate lastMove; anything missing or null counts as
  // "no mark".
  (value.lastMove === undefined || value.lastMove === null || isGomokuLastMove(value.lastMove)) &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number') &&
  // Older saved games predate the undo history; a malformed one just means
  // no undo until the next action starts recording.
  (value.history === undefined ||
    (Array.isArray(value.history) && value.history.every(isRecord)))

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

// Which color a stone plays this game: the starting side plays dark.
const stoneClass = (player: Player, startedBy: Player): string =>
  player === startedBy ? DARK_STONE : LIGHT_STONE

export default function Gomoku({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useGomokuGame(householdId)
  const { busy, setBusy, saveError, persist } = useGameSave(['gomoku', householdId], saveGomokuGame)
  const [showOptions, setShowOptions] = useState(false)
  // Partner game or the local computer game; remembered across reloads.
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(GOMOKU_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  // How hard the computer plays (shared by all the mini games).
  const [difficulty, switchDifficulty] = useDifficulty()
  // The board and mode new games start with on this device.
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, GOMOKU_CHOICES)
  // Whether the partner's phone is on the household presence channel.
  const partnerOnline = usePartnerOnline()
  // The computer game lives on this device only, in localStorage.
  const [local, setLocal] = useState<LocalGomoku | null>(() => loadLocalGame(localKey(householdId), isLocalGomoku))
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
  // has outlived its columns before (the Reversi last_move fix).
  const sharedView: GomokuView | null = game !== null && isGomokuBoard(game.board) && (game.turn === 0 || game.turn === 1)
    ? {
        board: game.board,
        turn: game.turn,
        status: game.status,
        winner: game.winner,
        // The row may predate the column (or lack it): degrade to player 0
        // starting dark.
        startedBy: game.started_by === 0 || game.started_by === 1 ? game.started_by : 0,
        win: isGomokuWinLength(game.win_length) ? game.win_length : DEFAULT_WIN_LENGTH,
        wins_one: game.wins_one,
        wins_two: game.wins_two,
        // The row may predate the column (or lack it): degrade to "no mark".
        lastMove: game.last_move ?? null,
      }
    : null
  const localView: GomokuView | null = local !== null && isGomokuBoard(local.board)
    ? {
        board: local.board,
        turn: local.turn,
        status: local.status,
        winner: local.winner,
        startedBy: local.startedBy,
        win: local.win ?? DEFAULT_WIN_LENGTH,
        wins_one: local.wins[0],
        wins_two: local.wins[1],
        lastMove: local.lastMove ?? null,
      }
    : null
  const view: GomokuView | null = mode === 'computer' ? localView : sharedView
  const myTurn = !!view && view.status === 'playing' && view.turn === myPlayer && !busy
  // The cells this phone may tap right now: its legal moves, its turn.
  const legalCells = useMemo(
    () => new Set(view && view.status === 'playing' && view.turn === myPlayer ? legalMoves(view.board) : []),
    [view, myPlayer],
  )

  const scores = view ? gomokuScores(view.board) : null
  const size = view ? sizeOfGomoku(view.board) : 10
  const winLine = new Set(view?.status === 'finished' && view.lastMove ? winningLine(view.board, view.lastMove.cell, view.win) : [])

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

  // What just happened, from the row's last move: your move and the
  // opponent's move read the same. A fresh game shows the goal instead.
  const actionLine = (() => {
    const move = view?.lastMove ?? null
    if (!move) return `First to ${view?.win ?? DEFAULT_WIN_LENGTH} in a row wins`
    const who = move.player === myPlayer ? 'You' : rivalName
    return `${who} played ${cellToCoord(move.cell, size)}`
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
  const setLocalOutcome = (result: GomokuMoveResult, mover: Player, cell: number) => {
    setLocal((prev) => {
      if (!prev) return prev
      const winner = result.winner
      const nextLocal: LocalGomoku = {
        ...prev,
        board: result.board,
        turn: result.turn,
        status: result.finished ? 'finished' : 'playing',
        winner,
        lastMove: { player: mover, cell },
        wins: [
          prev.wins[0] + (winner === 0 ? 1 : 0),
          prev.wins[1] + (winner === 1 ? 1 : 0),
        ],
        // Remember where the game stood before this action, so undo can take
        // the last move (and the computer's answers to it) back.
        history: pushUndo(prev.history ?? [], {
          board: prev.board,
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
  const landShared = async (result: GomokuMoveResult, mover: Player, cell: number) => {
    if (!game) return
    const winner = result.winner
    const nextRow: GomokuGame = {
      ...game,
      board: result.board,
      turn: result.turn,
      status: result.finished ? 'finished' : 'playing',
      winner,
      wins_one: game.wins_one + (winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (winner === 1 ? 1 : 0),
      last_move: { player: mover, cell },
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(nextRow, 'Could not make that move. Try again.')
    if (saved && !result.finished && result.turn !== myPlayer) {
      void notifyTurnPush(householdId, session?.access_token, 'gomoku')
    }
  }

  // One tap on a legal cell: place, and land the result on whichever
  // game this mode uses.
  const play = async (cell: number) => {
    if (!view || !myTurn || actingRef.current) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    actingRef.current = true
    try {
      const result = applyGomokuMove({ board: view.board, turn: view.turn }, cell, view.win)
      if (!result) return
      if (isC4SoundEnabled()) playDropThud()
      if (mode === 'computer') setLocalOutcome(result, myPlayer, cell)
      else await landShared(result, myPlayer, cell)
    } finally {
      actingRef.current = false
    }
  }

  // The computer's turn: think for a moment, then play. The effect runs
  // again after every state change, so a pass (the turn stays with the
  // computer) keeps it moving until the turn changes hands or the game ends.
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
      const cell = computerGomokuMove(local.board, 1, difficulty, local.win)
      if (cell === null) return
      const result = applyGomokuMove({ board: local.board, turn: 1 }, cell, local.win)
      if (!result) return
      if (isC4SoundEnabled()) playDropThud()
      setLocalOutcome(result, 1, cell)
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
    const next: LocalGomoku = {
      ...local,
      board: target.board,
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
    const next: LocalGomoku = {
      board: emptyGomokuBoard(options.size),
      win: options.win,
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
  // message (a draw reads "It's a draw in Gomoku!").
  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'gomoku')
    }
  }, [mode, game?.status])

  // Give the game up: in a computer game that hands the win to the
  // computer; in a partner game it is saved to the shared row.
  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const next: LocalGomoku = {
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

  // "Play again" / "New game": a fresh board, alternating who starts, like the
  // other games do, so nobody starts twice in a row.
  const newGame = async () => {
    if (busy || actingRef.current) return
    if (mode === 'computer') {
      if (!local) return
      const nextStarter = other(local.startedBy)
      const next: LocalGomoku = {
        board: emptyGomokuBoard(options.size),
        win: options.win,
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
    const nextStarter = other(game.started_by)
    const next: GomokuGame = {
      ...game,
      board: emptyGomokuBoard(size),
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      // A reset clears the recorded move: there is nothing to show yet.
      last_move: null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.')
    // Whoever starts the new game gets the nudge; the edge function decides.
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'gomoku')
  }

  const startGame = async () => {
    const next: GomokuGame = {
      household_id: householdId,
      player_one: me.id,
      board: emptyGomokuBoard(options.size),
      win_length: options.win,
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
  const shownOptions = mode === 'partner' && view ? { size, win: view.win } : options
  const pickOptions = (next: OptionsOf<typeof GOMOKU_CHOICES>) => {
    setOptions(next)
    if (!untouched) return
    if (mode === 'computer') {
      if (!local) return
      const restarted: LocalGomoku = { ...local, board: emptyGomokuBoard(next.size), win: next.win, turn: local.startedBy, lastMove: null, history: [] }
      setLocal(restarted)
      saveLocalGame(localKey(householdId), restarted)
    } else if (game) {
      void persist({ ...game, board: emptyGomokuBoard(next.size), win_length: next.win, updated_at: new Date().toISOString() }, 'Could not change that. Try again.')
    }
  }
  const lockOptions = busy || (mode === 'partner' && !!view && !untouched)
  const optionPickers = (
    <>
      <OptionButtons
        label="Board"
        value={shownOptions.size}
        options={[{ value: 10, label: '10 × 10' }, { value: 13, label: '13 × 13' }]}
        onPick={(size) => { pickOptions({ ...shownOptions, size }) }}
        disabled={lockOptions}
      />
      <OptionButtons
        label="To win"
        value={shownOptions.win}
        options={[{ value: 4, label: '4 in a row' }, { value: 5, label: '5 in a row' }, { value: 6, label: '6 in a row' }]}
        onPick={(win) => { pickOptions({ ...shownOptions, win }) }}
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
        <h1 className="ml-auto text-2xl font-extrabold text-ink">Gomoku</h1>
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
                ? 'Builds its own lines and blocks yours, but only looks at the board as it stands.'
                : 'Reads several moves ahead and sets up double threats.'}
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
              ? 'A quick game of Gomoku against the computer. Line up your stones in a row, straight or diagonal, before it does. Wins here stay on this device and never count toward the household tallies.'
              : `Play Gomoku with ${partner.display_name}. Line up your stones in a row, straight or diagonal, to win. Every move syncs to their phone right away.`}
          </p>
          {optionPickers}
          <button
            type="button"
            onClick={() => { if (mode === 'computer') { startLocalGame() } else { void startGame() } }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card">
            {mode === 'computer' ? 'Play vs computer' : 'Start game'}
          </button>
          <p className="text-xs text-muted">
            A full board without a line is a draw.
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

          {/* The wooden panel: the board and the stone counts on a dark
              inset (white small text fails contrast on the light oak). */}
          <div className="max-w-sm mx-auto mancala-board rounded-3xl p-2 space-y-2">
            <SquareBoard size={size} gap={size === 10 ? 3 : 2}>
              {view.board.map((cellValue, cell) => {
                const isLegal = myTurn && legalCells.has(cell)
                const isLast = view.lastMove !== null && view.lastMove.cell === cell
                const stonePlayer: Player | null = cellValue === 1 ? 0 : cellValue === 2 ? 1 : null
                const label = stonePlayer === null
                  ? `${cellToCoord(cell, size).toUpperCase()}, ${isLegal ? 'legal move' : 'empty'}`
                  : `${cellToCoord(cell, size).toUpperCase()}, ${stonePlayer === myPlayer ? 'your stone' : 'their stone'}`
                return (
                  <button
                    key={cell}
                    type="button"
                    disabled={!isLegal}
                    onClick={() => { void play(cell) }}
                    aria-label={label}
                    className={`relative min-w-0 min-h-0 rounded-[3px] bg-c4-hole ${isLegal ? 'reversi-ready' : ''}`}>
                    {stonePlayer !== null && (
                      <span
                        className={`absolute inset-[10%] rounded-full c4-disc ${stoneClass(stonePlayer, view.startedBy)} ${winLine.has(cell) ? 'reversi-last' : ''} ${isLast ? 'reversi-last c4-drop' : ''}`}
                      />
                    )}
                  </button>
                )
              })}
            </SquareBoard>
            <ScoreStrip
              sides={[
                { name: me.display_name, score: scores ? scores[myPlayer] : 0, mark: <span className={`w-3 h-3 rounded-full c4-disc ${stoneClass(myPlayer, view.startedBy)}`} /> },
                { name: rivalName, score: scores ? scores[other(myPlayer)] : 0, mark: <span className={`w-3 h-3 rounded-full c4-disc ${stoneClass(other(myPlayer), view.startedBy)}`} /> },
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
