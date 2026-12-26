import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import {
  applyTicTacToeMove,
  cellToCoord,
  findTicTacToeWinLine,
  isTicTacToeBoard,
  isTicTacToeLastMove,
  isTicTacToeMarks,
  legalMoves,
  other,
  sizeOfTicTacToe,
  startingBoard,
  TIC_TAC_TOE_CHOICES,
  ticTacToeScores,
  vanishingCell,
  winLengthOf,
  type Player,
  type TicTacToeBoard,
  type TicTacToeLastMove,
  type TicTacToeMoveResult,
  type TicTacToeRules,
  type TicTacToeStatus,
} from './ticTacToeRules'
import { computerTicTacToeMove } from './ticTacToeComputer'
import { saveTicTacToeGame, type TicTacToeGame } from './ticTacToeApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { TIC_TAC_TOE_SOURCE, useTicTacToeGame } from './useTicTacToeGame'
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

const MODE_KEY = 'calbud-tic-tac-toe-mode'
const OPTIONS_KEY = 'calbud-tic-tac-toe-options'
const localKey = (householdId: string) => `calbud-tic-tac-toe-local-${householdId}`

interface LocalTicTacToeSnapshot {
  board: TicTacToeBoard
  marks?: number[]
  turn: Player
  status: TicTacToeStatus
  winner: Player | null
  lastMove: TicTacToeLastMove | null
}

interface LocalTicTacToe {
  board: TicTacToeBoard
  // Missing in older saves, which are classic games.
  rules?: TicTacToeRules
  // The marked cells, oldest first.
  marks?: number[]
  turn: Player
  status: TicTacToeStatus
  winner: Player | null
  startedBy: Player
  lastMove: TicTacToeLastMove | null
  wins: [number, number]
  history?: LocalTicTacToeSnapshot[]
}

interface TicTacToeView {
  board: TicTacToeBoard
  rules: TicTacToeRules
  marks: number[]
  turn: Player
  status: TicTacToeStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  lastMove: TicTacToeLastMove | null
}

const isLocalTicTacToe = (value: unknown): value is LocalTicTacToe =>
  isRecord(value) &&
  isTicTacToeBoard(value.board) &&
  (value.rules === undefined || value.rules === 'classic' || (value.rules === 'vanishing' && isTicTacToeMarks(value.marks, value.board))) &&
  (value.turn === 0 || value.turn === 1) &&
  (value.status === 'playing' || value.status === 'finished') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  (value.lastMove === undefined || value.lastMove === null || isTicTacToeLastMove(value.lastMove)) &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0) &&
  (value.history === undefined || (Array.isArray(value.history) && value.history.every(isRecord)))

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function TicTacToe({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useTicTacToeGame(householdId)
  const { busy, setBusy, saveError, persist } = useGameSave(['tic-tac-toe', householdId], saveTicTacToeGame)
  const [showOptions, setShowOptions] = useState(false)
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(TIC_TAC_TOE_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  const [difficulty, switchDifficulty] = useDifficulty()
  // The board and mode new games start with on this device.
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, TIC_TAC_TOE_CHOICES)
  const partnerOnline = usePartnerOnline()
  const [local, setLocal] = useState<LocalTicTacToe | null>(() => loadLocalGame(localKey(householdId), isLocalTicTacToe))
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  const actingRef = useRef(false)

  const myPlayer: Player = mode === 'computer' ? 0 : game ? (game.player_one === me.id ? 0 : 1) : 0
  const rivalName = mode === 'computer' ? 'Computer' : partner.display_name

  const sharedView: TicTacToeView | null = game !== null && isTicTacToeBoard(game.board) && (game.turn === 0 || game.turn === 1)
    ? {
        board: game.board,
        // A row whose marks don't add up plays on as a classic game.
        rules: game.rules === 'vanishing' && isTicTacToeMarks(game.marks, game.board) ? 'vanishing' : 'classic',
        marks: isTicTacToeMarks(game.marks, game.board) ? game.marks : [],
        turn: game.turn,
        status: game.status,
        winner: game.winner,
        wins_one: game.wins_one,
        wins_two: game.wins_two,
        lastMove: isTicTacToeLastMove(game.last_move) ? game.last_move : null,
      }
    : null
  const localView: TicTacToeView | null = local !== null && isTicTacToeBoard(local.board)
    ? {
        board: local.board,
        rules: local.rules ?? 'classic',
        marks: local.marks ?? [],
        turn: local.turn,
        status: local.status,
        winner: local.winner,
        wins_one: local.wins[0],
        wins_two: local.wins[1],
        lastMove: local.lastMove ?? null,
      }
    : null
  const view: TicTacToeView | null = mode === 'computer' ? localView : sharedView
  const myTurn = !!view && view.status === 'playing' && view.turn === myPlayer && !busy && !actingRef.current
  const legalCells = view && myTurn ? new Set(legalMoves(view.board)) : new Set<number>()
  const scores = view ? ticTacToeScores(view.board) : null
  const size = view ? sizeOfTicTacToe(view.board) : 3
  // The mark that goes when the side to move places its next one.
  const leaving = view?.status === 'playing' ? vanishingCell(view, view.turn) : null
  const winLine = view && view.status === 'finished' && view.winner !== null
    ? findTicTacToeWinLine(view.board, view.winner)
    : null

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

  const actionLine = (() => {
    const move = view?.lastMove ?? null
    if (!move) return `First to ${winLengthOf(size)} in a row wins`
    const who = move.player === myPlayer ? 'You' : rivalName
    if (view?.status === 'finished') {
      return view.winner === null ? `${who} played ${cellToCoord(move.cell, size)} — it's a draw` : `${who} played ${cellToCoord(move.cell, size)} and won`
    }
    return `${who} played ${cellToCoord(move.cell, size)}`
  })()

  const outcome = view ? gameOutcome(view.status === 'finished', view.winner, myPlayer) : null
  const mySeriesWins = view ? (myPlayer === 0 ? view.wins_one : view.wins_two) : 0
  const theirSeriesWins = view ? view.wins_one + view.wins_two - mySeriesWins : 0
  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, view?.status === 'playing')

  const setLocalOutcome = (result: TicTacToeMoveResult, mover: Player, cell: number) => {
    setLocal((prev) => {
      if (!prev) return prev
      const nextLocal: LocalTicTacToe = {
        ...prev,
        board: result.board,
        marks: result.marks,
        turn: result.turn,
        status: result.finished ? 'finished' : 'playing',
        winner: result.finished ? result.winner : null,
        lastMove: { player: mover, cell },
        wins: [
          prev.wins[0] + (result.winner === 0 ? 1 : 0),
          prev.wins[1] + (result.winner === 1 ? 1 : 0),
        ],
        history: pushUndo(prev.history ?? [], {
          board: prev.board,
          marks: prev.marks,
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

  const landShared = async (result: TicTacToeMoveResult, mover: Player, cell: number) => {
    if (!game) return
    const nextRow: TicTacToeGame = {
      ...game,
      board: result.board,
      marks: result.marks,
      turn: result.turn,
      status: result.finished ? 'finished' : 'playing',
      winner: result.finished ? result.winner : null,
      wins_one: game.wins_one + (result.winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (result.winner === 1 ? 1 : 0),
      last_move: { player: mover, cell },
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(nextRow, 'Could not make that move. Try again.')
    if (saved && !result.finished && result.turn !== myPlayer) {
      void notifyTurnPush(householdId, session?.access_token, 'tic-tac-toe')
    }
  }

  const play = async (cell: number) => {
    if (!view || !myTurn || actingRef.current) return
    unlockAudio()
    actingRef.current = true
    try {
      const result = applyTicTacToeMove(view, cell)
      if (!result) return
      if (isC4SoundEnabled()) playDropThud()
      if (mode === 'computer') setLocalOutcome(result, myPlayer, cell)
      else await landShared(result, myPlayer, cell)
    } finally {
      actingRef.current = false
    }
  }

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
      const cell = computerTicTacToeMove(local.board, 1, difficulty, Math.random, local)
      if (cell === null) return
      const result = applyTicTacToeMove(local, cell)
      if (!result) return
      if (isC4SoundEnabled()) playDropThud()
      setLocalOutcome(result, 1, cell)
    } finally {
      setBusy(false)
      actingRef.current = false
    }
  }

  const canUndoMove = mode === 'computer' && !busy && !!local && local.status === 'playing'
    && undoSteps(local.history ?? [], (snapshot) => snapshot.turn, 0) > 0
  const undo = () => {
    if (!local || local.status !== 'playing') return
    const history = local.history ?? []
    const steps = undoSteps(history, (snapshot) => snapshot.turn, 0)
    if (steps === 0) return
    const target = undoTo(history, (snapshot) => snapshot.turn, 0)
    if (!target) return
    const next: LocalTicTacToe = {
      ...local,
      board: target.board,
      marks: target.marks,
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
    const next: LocalTicTacToe = {
      board: startingBoard(options.size),
      rules: options.rules,
      marks: [],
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

  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'tic-tac-toe')
    }
  }, [mode, game?.status])

  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const next: LocalTicTacToe = {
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

  const newGame = async () => {
    if (busy || actingRef.current) return
    if (mode === 'computer') {
      if (!local) return
      const nextStarter = other(local.startedBy)
      const next: LocalTicTacToe = {
        board: startingBoard(options.size),
        rules: options.rules,
        marks: [],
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
    const next: TicTacToeGame = {
      ...game,
      board: startingBoard(size),
      marks: [],
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      last_move: null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.')
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'tic-tac-toe')
  }

  const startGame = async () => {
    const next: TicTacToeGame = {
      household_id: householdId,
      player_one: me.id,
      board: startingBoard(options.size),
      rules: options.rules,
      marks: [],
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
  const pickOptions = (next: OptionsOf<typeof TIC_TAC_TOE_CHOICES>) => {
    setOptions(next)
    if (!untouched) return
    if (mode === 'computer') {
      if (!local) return
      const restarted: LocalTicTacToe = { ...local, board: startingBoard(next.size), rules: next.rules, marks: [], turn: local.startedBy, lastMove: null, history: [] }
      setLocal(restarted)
      saveLocalGame(localKey(householdId), restarted)
    } else if (game) {
      void persist({ ...game, board: startingBoard(next.size), rules: next.rules, marks: [], updated_at: new Date().toISOString() }, 'Could not change that. Try again.')
    }
  }
  const lockOptions = busy || (mode === 'partner' && !!view && !untouched)
  const optionPickers = (
    <>
      <OptionButtons
        label="Board"
        value={shownOptions.size}
        options={[{ value: 3, label: '3 × 3' }, { value: 4, label: '4 × 4' }, { value: 5, label: '5 × 5' }]}
        onPick={(size) => { pickOptions({ ...shownOptions, size }) }}
        disabled={lockOptions}
      />
      <OptionButtons
        label="Mode"
        value={shownOptions.rules}
        options={[{ value: 'classic', label: 'Classic' }, { value: 'vanishing', label: 'Vanishing' }]}
        onPick={(rules) => { pickOptions({ ...shownOptions, rules }) }}
        disabled={lockOptions}
        hint={[shownOptions.rules === 'vanishing' ? `You each keep ${winLengthOf(shownOptions.size)} marks. Your next one takes your oldest away.` : `${winLengthOf(shownOptions.size)} in a row wins.`, optionsHint(mode === 'computer', !!view, untouched)].filter(Boolean).join(' ')}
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
        <h1 className="ml-auto text-lg sm:text-2xl font-extrabold text-ink">Tic Tac Toe</h1>
      </div>

      {error && <p className="text-center text-sm text-danger">{error}</p>}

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
                ? 'Takes wins, blocks immediate losses, and otherwise plays casually.'
                : 'Reads several moves ahead. On the 3 × 3 board it never loses a classic game.'}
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
              ? 'A quick game of Tic Tac Toe against the computer. Wins here stay on this device.'
              : `Play Tic Tac Toe with ${partner.display_name}. Every move syncs to their phone right away.`}
          </p>
          {optionPickers}
          <button
            type="button"
            onClick={() => { if (mode === 'computer') { startLocalGame() } else { void startGame() } }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card">
            {mode === 'computer' ? 'Play vs computer' : 'Start game'}
          </button>
          <p className="text-xs text-muted">The starting side alternates between rematches.</p>
        </div>
      ) : (
        <>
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

          <div className="max-w-sm mx-auto mancala-board rounded-3xl p-3 space-y-3">
            <SquareBoard size={size} gap={size === 3 ? 8 : 6}>
              {view.board.map((cellValue, cell) => {
                const playable = myTurn && cellValue === 0 && legalCells.has(cell)
                const isLast = view.lastMove?.cell === cell
                const isWinning = winLine?.includes(cell) ?? false
                const label = cellValue === 0
                  ? `${cellToCoord(cell, size)}, ${playable ? 'your move' : 'empty'}`
                  : `${cellToCoord(cell, size)}, ${cellValue === (myPlayer === 0 ? 1 : 2) ? 'your mark' : 'their mark'}${leaving === cell ? ', leaves next' : ''}`
                return (
                  <button
                    key={cell}
                    type="button"
                    disabled={!playable}
                    onClick={() => { void play(cell) }}
                    aria-label={label}
                    className={`relative min-w-0 min-h-0 rounded-xl bg-c4-hole font-extrabold ${size === 3 ? 'text-5xl' : size === 4 ? 'text-4xl' : 'text-3xl'} ${playable ? 'reversi-ready' : ''} ${isWinning ? 'c4-win' : ''} ${isLast && !isWinning ? 'reversi-last' : ''}`}>
                    {cellValue !== 0 && (
                      <span aria-hidden="true" className={`absolute inset-0 flex items-center justify-center leading-none text-white ${leaving === cell ? 'opacity-40' : ''}`}>
                        <span className="tic-tac-toe-drop">{cellValue === 1 ? 'X' : 'O'}</span>
                      </span>
                    )}
                  </button>
                )
              })}
            </SquareBoard>
            <ScoreStrip
              sides={[
                { name: me.display_name, score: scores ? scores[myPlayer] : 0, mark: myPlayer === 0 ? 'X' : 'O' },
                { name: rivalName, score: scores ? scores[other(myPlayer)] : 0, mark: other(myPlayer) === 0 ? 'X' : 'O' },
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
