import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import {
  applyReversiMove,
  cellToCoord,
  isReversiBoard,
  isReversiLastMove,
  legalMoves,
  other,
  reversiScores,
  REVERSI_CHOICES,
  reversiWinner,
  sizeOfReversi,
  startingBoard,
  type Player,
  type ReversiBoard,
  type ReversiLastMove,
  type ReversiMoveResult,
  type ReversiRules,
  type ReversiStatus,
} from './reversiRules'
import { computerReversiMove } from './reversiComputer'
import { saveReversiGame, type ReversiGame } from './reversiApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { REVERSI_SOURCE, useReversiGame } from './useReversiGame'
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
import { OptionButtons } from './OptionButtons'
import { optionsHint, useGameOptions, type OptionsOf } from './gameOptions'
import { SquareBoard } from './SquareBoard'
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'

// Reversi (Othello) against the other person in your household (or against
// the computer), sharing one row in Supabase like the other mini games, with
// the same turn cues: vibrate on Android, pulse the status pill, chime if
// the sound opt-in is on, and a web push when the app is closed (same
// connect4_push opt-in and edge function).

// The mode chip's pick lives in gameMode.ts ("partner" or "computer"); this
// game remembers it under its own key.
const MODE_KEY = 'calbud-reversi-mode'
const OPTIONS_KEY = 'calbud-reversi-options'
const localKey = (householdId: string) => `calbud-reversi-local-${householdId}`

// The two disc colors: the side that started the game (started_by) plays
// black, the other side plays white — like a real board, the colors swap
// from game to game so nobody starts twice in a row.
const BLACK_DISC = '#1c1917'
const WHITE_DISC = '#fdf6ec'

// A pre-action snapshot of a computer game, for undo.
interface LocalReversiSnapshot {
  board: ReversiBoard
  turn: Player
  status: ReversiStatus
  winner: Player | null
  lastMove: ReversiLastMove | null
}

// This device's game against the computer, kept in localStorage.
interface LocalReversi {
  board: ReversiBoard
  turn: Player
  status: ReversiStatus
  winner: Player | null
  startedBy: Player
  lastMove: ReversiLastMove | null
  // Missing in saves from before the "fewest" game.
  rules?: ReversiRules
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
  // Pre-action snapshots for undo. Older saves predate it; missing is empty.
  history?: LocalReversiSnapshot[]
}

// What the screen draws: the shared household game, or the local computer
// game.
interface ReversiView {
  board: ReversiBoard
  turn: Player
  status: ReversiStatus
  winner: Player | null
  startedBy: Player
  rules: ReversiRules
  wins_one: number
  wins_two: number
  // The last placement, or null on a fresh game or a reset.
  lastMove: ReversiLastMove | null
}

const isLocalReversi = (value: unknown): value is LocalReversi =>
  isRecord(value) &&
  isReversiBoard(value.board) &&
  (value.turn === 0 || value.turn === 1) &&
  (value.status === 'playing' || value.status === 'finished') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  // Older saved games predate lastMove; anything missing counts as "no mark".
  (value.lastMove === undefined || value.lastMove === null || isReversiLastMove(value.lastMove)) &&
  (value.rules === undefined || value.rules === 'most' || value.rules === 'fewest') &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number') &&
  // Older saved games predate the undo history; a malformed one just means
  // no undo until the next action starts recording.
  (value.history === undefined ||
    (Array.isArray(value.history) && value.history.every(isRecord)))

// The rules column is newer than the table: leave it out of plain games on a
// row that doesn't have it yet, so they save either way.
const rulesColumn = (rules: ReversiRules, game: ReversiGame | null): Pick<ReversiGame, 'rules'> =>
  rules === 'most' && game?.rules === undefined ? {} : { rules }

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

// Which color a player index plays this game: the starting side is black.
const discColor = (player: Player, startedBy: Player): string =>
  player === startedBy ? BLACK_DISC : WHITE_DISC

export default function Reversi({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useReversiGame(householdId)
  const { busy, setBusy, saveError, persist } = useGameSave(['reversi', householdId], saveReversiGame)
  const [showOptions, setShowOptions] = useState(false)
  // Partner game or the local computer game; remembered across reloads.
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(REVERSI_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  // How hard the computer plays (shared by all the mini games).
  const [difficulty, switchDifficulty] = useDifficulty()
  // The board and mode new games start with on this device.
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, REVERSI_CHOICES)
  // Whether the partner's phone is on the household presence channel.
  const partnerOnline = usePartnerOnline()
  // The computer game lives on this device only, in localStorage.
  const [local, setLocal] = useState<LocalReversi | null>(() => loadLocalGame(localKey(householdId), isLocalReversi))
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
  const sharedView: ReversiView | null = game !== null && isReversiBoard(game.board) && (game.turn === 0 || game.turn === 1)
    ? {
        board: game.board,
        turn: game.turn,
        status: game.status,
        winner: game.winner,
        // The row may predate the column (or lack it): degrade to player 0
        // starting black.
        startedBy: game.started_by === 0 || game.started_by === 1 ? game.started_by : 0,
        rules: game.rules === 'fewest' ? 'fewest' : 'most',
        wins_one: game.wins_one,
        wins_two: game.wins_two,
        // The row may predate the column (or lack it): degrade to "no mark".
        lastMove: game.last_move ?? null,
      }
    : null
  const localView: ReversiView | null = local !== null && isReversiBoard(local.board)
    ? {
        board: local.board,
        turn: local.turn,
        status: local.status,
        winner: local.winner,
        startedBy: local.startedBy,
        rules: local.rules ?? 'most',
        wins_one: local.wins[0],
        wins_two: local.wins[1],
        lastMove: local.lastMove ?? null,
      }
    : null
  const view: ReversiView | null = mode === 'computer' ? localView : sharedView
  const myTurn = !!view && view.status === 'playing' && view.turn === myPlayer && !busy
  // The cells this phone may tap right now: its legal moves, its turn.
  const legalCells = useMemo(
    () => new Set(view && view.status === 'playing' && view.turn === myPlayer ? legalMoves(view.board, myPlayer) : []),
    [view, myPlayer],
  )

  const scores = view ? reversiScores(view.board) : null
  const size = view ? sizeOfReversi(view.board) : 8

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
    if (!move) return view?.rules === 'fewest' ? 'Fewest discs at the end wins' : 'Trap discs between two of yours to flip them'
    if (move.passed) {
      return move.player === myPlayer
        ? `${rivalName} has no move — you go again`
        : `You have no move — ${rivalName} goes again`
    }
    const who = move.player === myPlayer ? 'You' : rivalName
    return `${who} played ${cellToCoord(move.cell, size).toUpperCase()}, flipped ${move.flips}`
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
  const setLocalOutcome = (result: ReversiMoveResult, mover: Player, cell: number) => {
    setLocal((prev) => {
      if (!prev) return prev
      const winner = result.finished ? reversiWinner(result.board, prev.rules) : null
      const nextLocal: LocalReversi = {
        ...prev,
        board: result.board,
        turn: result.turn,
        status: result.finished ? 'finished' : 'playing',
        winner,
        lastMove: { player: mover, cell, flips: result.flips, passed: result.passed },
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
  const landShared = async (result: ReversiMoveResult, mover: Player, cell: number) => {
    if (!game) return
    const winner = result.finished ? reversiWinner(result.board, game.rules) : null
    const nextRow: ReversiGame = {
      ...game,
      board: result.board,
      turn: result.turn,
      status: result.finished ? 'finished' : 'playing',
      winner,
      wins_one: game.wins_one + (winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (winner === 1 ? 1 : 0),
      last_move: { player: mover, cell, flips: result.flips, passed: result.passed },
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(nextRow, 'Could not make that move. Try again.')
    if (saved && !result.finished && result.turn !== myPlayer) {
      void notifyTurnPush(householdId, session?.access_token, 'reversi')
    }
  }

  // One tap on a legal cell: place, flip, and land the result on whichever
  // game this mode uses.
  const play = async (cell: number) => {
    if (!view || !myTurn || actingRef.current) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    actingRef.current = true
    try {
      const result = applyReversiMove({ board: view.board, turn: view.turn }, cell)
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
      const cell = computerReversiMove(local.board, 1, difficulty, local.rules)
      if (cell === null) return
      const result = applyReversiMove({ board: local.board, turn: 1 }, cell)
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
    const next: LocalReversi = {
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
    const next: LocalReversi = {
      board: startingBoard(options.size),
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
  // message (a draw reads "It's a draw in Reversi!").
  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'reversi')
    }
  }, [mode, game?.status])

  // Give the game up: in a computer game that hands the win to the
  // computer; in a partner game it is saved to the shared row.
  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const next: LocalReversi = {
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

  // "Play again" / "New game": a fresh board, alternating who starts (plays
  // black), like the other games do, so nobody starts twice in a row.
  const newGame = async () => {
    if (busy || actingRef.current) return
    if (mode === 'computer') {
      if (!local) return
      const nextStarter = other(local.startedBy)
      const next: LocalReversi = {
        board: startingBoard(options.size),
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
    const nextStarter = other(game.started_by)
    const next: ReversiGame = {
      ...game,
      board: startingBoard(size),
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
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'reversi')
  }

  const startGame = async () => {
    const next: ReversiGame = {
      household_id: householdId,
      player_one: me.id,
      board: startingBoard(options.size),
      ...rulesColumn(options.rules, null),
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
  const pickOptions = (next: OptionsOf<typeof REVERSI_CHOICES>) => {
    setOptions(next)
    if (!untouched) return
    if (mode === 'computer') {
      if (!local) return
      const restarted: LocalReversi = { ...local, board: startingBoard(next.size), rules: next.rules, turn: local.startedBy, lastMove: null, history: [] }
      setLocal(restarted)
      saveLocalGame(localKey(householdId), restarted)
    } else if (game) {
      void persist({ ...game, board: startingBoard(next.size), ...rulesColumn(next.rules, game), updated_at: new Date().toISOString() }, 'Could not change that. Try again.')
    }
  }
  const lockOptions = busy || (mode === 'partner' && !!view && !untouched)
  const optionPickers = (
    <>
      <OptionButtons
        label="Board"
        value={shownOptions.size}
        options={[{ value: 6, label: '6 × 6' }, { value: 8, label: '8 × 8' }, { value: 10, label: '10 × 10' }]}
        onPick={(size) => { pickOptions({ ...shownOptions, size }) }}
        disabled={lockOptions}
      />
      <OptionButtons
        label="Mode"
        value={shownOptions.rules}
        options={[{ value: 'most', label: 'Most discs' }, { value: 'fewest', label: 'Fewest discs' }]}
        onPick={(rules) => { pickOptions({ ...shownOptions, rules }) }}
        disabled={lockOptions}
        hint={[shownOptions.rules === 'fewest' ? 'Fewest discs wins, so try not to flip.' : 'Most discs wins when nobody can move.', optionsHint(mode === 'computer', !!view, untouched)].filter(Boolean).join(' ')}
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
        <h1 className="ml-auto text-2xl font-extrabold text-ink">Reversi</h1>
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
                ? difficulty === 'chill' ? 'Plays the move that flips the fewest discs.' : 'Flips little and leaves the corners to you.'
                : difficulty === 'chill'
                ? 'Plays the move that flips the most discs.'
                : 'Grabs corners and steers away from the squares that feed them.'}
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
              ? 'A quick game of Reversi against the computer. Trap discs between two of yours to flip them. Wins here stay on this device and never count toward the household tallies.'
              : `Play Reversi with ${partner.display_name}. Trap discs between two of yours to flip them. Every move syncs to their phone right away.`}
          </p>
          {optionPickers}
          <button
            type="button"
            onClick={() => { if (mode === 'computer') { startLocalGame() } else { void startGame() } }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card">
            {mode === 'computer' ? 'Play vs computer' : 'Start game'}
          </button>
          <p className="text-xs text-muted">
            A player with no legal move passes.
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

          {/* The wooden panel: the 8 x 8 board, the disc counts on a dark
              inset (white small text fails contrast on the light oak), and
              the line saying what just happened. */}
          <div className="max-w-sm mx-auto mancala-board rounded-3xl p-2 space-y-2">
            <SquareBoard size={size} gap={size === 10 ? 3 : 4}>
              {view.board.map((cellValue, cell) => {
                const isLegal = myTurn && legalCells.has(cell)
                const isLast = view.lastMove !== null && view.lastMove.cell === cell
                const discPlayer: Player | null = cellValue === 1 ? 0 : cellValue === 2 ? 1 : null
                const label = discPlayer === null
                  ? `${cellToCoord(cell, size).toUpperCase()}, ${isLegal ? 'legal move' : 'empty'}`
                  : `${cellToCoord(cell, size).toUpperCase()}, ${discPlayer === myPlayer ? 'your disc' : 'their disc'}`
                return (
                  <button
                    key={cell}
                    type="button"
                    disabled={!isLegal}
                    onClick={() => { void play(cell) }}
                    aria-label={label}
                    className={`relative min-w-0 min-h-0 rounded-md bg-c4-hole ${isLegal ? 'reversi-ready' : ''}`}>
                    {discPlayer !== null && (
                      <span
                        className={`absolute inset-[10%] rounded-full c4-disc ${isLast ? 'reversi-last c4-drop' : ''}`}
                        style={{ backgroundColor: discColor(discPlayer, view.startedBy) }}
                      />
                    )}
                  </button>
                )
              })}
            </SquareBoard>
            <div className="bg-mancala-hole rounded-2xl px-3 py-2 space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-bold text-white truncate min-w-0">
                  {me.display_name} <span className="text-lg font-extrabold tabular-nums">{scores ? scores[myPlayer] : 0}</span>
                </p>
                <p className="text-sm font-bold text-white truncate min-w-0 text-right">
                  {rivalName} <span className="text-lg font-extrabold tabular-nums">{scores ? scores[other(myPlayer)] : 0}</span>
                </p>
              </div>
              <p className="text-center text-xs text-white/80">{actionLine}</p>
            </div>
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
