import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { applyMove, CELLS, C4_PALETTE, DEFAULT_WIN_LENGTH, defaultColorsOrdered, defaultGameColors, discGradient, dimsFor, emptyBoard, findWinLine, formatClock, isBoardFull, isWinLength, lastLandedCell, other, similarColors, sizeOfCells, SUPER_CELLS, timerRemaining, type Board, type DiscColors, type GameStatus, type GameTimer, type MoveOutcome, type Player, type WinLength } from './connect4'
import { BoardSizePicker } from './BoardSizePicker'
import { loadBoardSize, saveBoardSize, type BoardSize } from './boardSize'
import { WinLengthPicker } from './WinLengthPicker'
import { loadWinLength, saveWinLength } from './winLength'
import { computerColumn } from './c4Computer'
import { notifyGameOverPush, notifyTurnPush, saveConnect4Game, type C4LastMove, type Connect4Game } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { CONNECT4_SOURCE, useConnect4Game } from './useConnect4Game'
import { isWaiting, useCatchUp } from './sharedGame'
import { timeoutRow } from './timeoutRow'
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
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'

// Connect Four against the other person in your household. Both phones share
// one row in Supabase, so every drop shows up on the other device right away.

// Disc style plus the CSS variable that tells the drop animation where to
// start (see .c4-drop in index.css).
type DiscStyle = CSSProperties & Record<'--drop-from', string>

// Clock lengths offered for a timed game; null is "no clock".
const TIMER_OPTIONS: (number | null)[] = [null, 3, 5, 10]

// The mode chip's pick lives in gameMode.ts ("partner" or "computer"); this
// game remembers it under its own key.
const MODE_KEY = 'calbud-c4-mode'
// The board size this device starts new games with, remembered across reloads.
const SIZE_KEY = 'calbud-c4-size'
// The win length (how many in a row) this device starts new games with.
const WIN_KEY = 'calbud-c4-win'
const localKey = (householdId: string) => `calbud-c4-local-${householdId}`

// A pre-move snapshot of a computer game, for undo. The tallies and the win
// length never change mid-game, so they are not snapshotted.
interface LocalC4Snapshot {
  cells: Board
  turn: Player
  status: GameStatus
  winner: Player | null
  winLine: number[] | null
  lastMove: C4LastMove | null
}

// This device's game against the computer, kept in localStorage.
interface LocalC4 {
  cells: Board
  turn: Player
  status: GameStatus
  winner: Player | null
  winLine: number[] | null
  startedBy: Player
  // The column dropped last on this device, or null before the first drop.
  lastMove: C4LastMove | null
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
  // How many in a row won this game. Older saves predate it; missing counts
  // as the classic 4.
  winLength?: WinLength
  // Pre-move snapshots for undo. Older saves predate it; missing is empty.
  history?: LocalC4Snapshot[]
}

// What the board draws: the shared household game, or the local computer game.
interface C4View {
  cells: Board
  turn: Player
  status: GameStatus
  winner: Player | null
  win_line: number[] | null
  wins_one: number
  wins_two: number
  colors: DiscColors
  // The drop that landed last, or null on a fresh game or a reset.
  last_move: C4LastMove | null
  timer: GameTimer | null
  // How many in a row win this game (the shared row's win_length, or this
  // device's pick for the computer game).
  winLength: WinLength
}

const isCells = (value: unknown): value is Board =>
  Array.isArray(value) &&
  (value.length === CELLS || value.length === SUPER_CELLS) &&
  value.every((cell) => cell === null || cell === 0 || cell === 1)

const isLocalC4 = (value: unknown): value is LocalC4 =>
  isRecord(value) &&
  isCells(value.cells) &&
  (value.turn === 0 || value.turn === 1) &&
  (value.status === 'playing' || value.status === 'won' || value.status === 'draw' || value.status === 'timeout') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.winLine === null || Array.isArray(value.winLine)) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  // Older saved games predate lastMove; anything missing counts as "no mark".
  (value.lastMove === undefined ||
    value.lastMove === null ||
    (isRecord(value.lastMove) &&
      typeof value.lastMove.col === 'number' &&
      (value.lastMove.player === 0 || value.lastMove.player === 1))) &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number') &&
  // Older saved games predate winLength; anything missing counts as 4.
  (value.winLength === undefined || isWinLength(value.winLength)) &&
  // Older saved games predate the undo history; a malformed one just means
  // no undo until the next move starts recording.
  (value.history === undefined ||
    (Array.isArray(value.history) && value.history.every(isRecord)))

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function ConnectFour({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useConnect4Game(householdId)
  const { busy, saveError, persist, persistQuiet } = useGameSave(['connect4', householdId], saveConnect4Game)
  const [showOptions, setShowOptions] = useState(false)
  // Partner game or the local computer game; remembered across reloads.
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(CONNECT4_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  // The board size this device starts new games with (standard 7 x 6 or
  // super 10 x 8), remembered across reloads.
  const [boardSizePref, setBoardSizePref] = useState<BoardSize>(() => loadBoardSize(SIZE_KEY))
  const pickBoardSize = (size: BoardSize) => {
    setBoardSizePref(size)
    saveBoardSize(SIZE_KEY, size)
  }
  // How many in a row win new games (3, 4 or 5), remembered across reloads.
  const [winLengthPref, setWinLengthPref] = useState<WinLength>(() => loadWinLength(WIN_KEY))
  const pickWinLength = (length: WinLength) => {
    setWinLengthPref(length)
    saveWinLength(WIN_KEY, length)
  }
  // How hard the computer plays (shared by both mini games).
  const [difficulty, switchDifficulty] = useDifficulty()
  // Whether the partner's phone is on the household presence channel.
  const partnerOnline = usePartnerOnline()
  // The computer game lives on this device only, in localStorage.
  const [local, setLocal] = useState<LocalC4 | null>(() => loadLocalGame(localKey(householdId), isLocalC4))
  // Turn alerts: the chime opt-in and the push opt-in, shared with Mancala.
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  // Ticks once a second so the clocks count down between saves.
  const [nowMs, setNowMs] = useState(() => Date.now())

  const myPlayer: Player = mode === 'computer' ? 0 : game ? (game.player_one === me.id ? 0 : 1) : 0
  // What the board shows: the shared household game, or this device's game
  // against the computer.
  const view: C4View | null = mode === 'computer'
    ? local && {
        cells: local.cells,
        turn: local.turn,
        status: local.status,
        winner: local.winner,
        win_line: local.winLine,
        wins_one: local.wins[0],
        wins_two: local.wins[1],
        colors: {},
        last_move: local.lastMove ?? null,
        timer: null,
        winLength: local.winLength ?? DEFAULT_WIN_LENGTH,
      }
    : game && {
        ...game,
        last_move: game.last_move ?? null,
        // A row that predates the win_length column plays the classic 4.
        winLength: isWinLength(game.win_length) ? game.win_length : DEFAULT_WIN_LENGTH,
      }
  // The game is decided (by a line or by the clock) and the board still has
  // room: the winner stands, and the board can be filled. While finishing,
  // drops land and hand the turn over, but never touch the result, the
  // winner, the winning line or the tallies — a new line only celebrates.
  const finished = !!view && (view.status === 'won' || view.status === 'timeout') && view.winner !== null
  const boardFull = view ? isBoardFull(view.cells) : false
  const filling = finished && !boardFull
  // Whose move it is: the side to turn while the game plays; while finishing
  // a decided board, this device's player keeps dropping. Against the
  // computer the machine never fills — the human does. With a partner the
  // turns alternate like normal.
  const canDrop = !!view && !busy && (
    view.status === 'playing'
      ? view.turn === myPlayer
      : filling && (mode === 'computer' || view.turn === myPlayer)
  )
  // The opponent's name on the cards and the end screen.
  const rivalName = mode === 'computer' ? 'Computer' : partner.display_name

  // The timeout reason, for the end card. The card always names the clock as
  // the reason: while the board is being filled the pill switches to whose
  // turn it is, but the card must not lose the "ran out of time" headline.
  const timeoutLine = view && view.status === 'timeout'
    ? view.winner === myPlayer
      ? `You win — ${rivalName} ran out of time!`
      : `${rivalName} wins — you ran out of time!`
    : null

  const statusText = !view
    ? null
    : filling
      // While finishing the board the game plays on, so say whose turn it
      // is. Against the computer the human always drops.
      ? mode === 'computer' || view.turn === myPlayer
        ? 'Your turn'
        : `${rivalName}'s turn`
      : view.status === 'won'
      ? view.winner === myPlayer ? 'You win!' : `${rivalName} wins!`
      : view.status === 'draw'
        ? "It's a draw!"
        : view.status === 'timeout'
          ? timeoutLine
          : view.turn === myPlayer
            ? 'Your turn'
            : mode === 'computer'
              ? 'Computer is thinking…'
              : `${rivalName}'s turn`

  // The shared end-of-game screen: shows whenever the game is over. A
  // timeout keeps its "ran out of time" reason as the headline.
  const outcome = view ? gameOutcome(view.status !== 'playing', view.winner, myPlayer) : null
  // The series tally for the card, mapped to this player. Against the
  // computer these are the wins of the games played on this device.
  const mySeriesWins = view ? (myPlayer === 0 ? view.wins_one : view.wins_two) : 0
  const theirSeriesWins = view ? (view.wins_one + view.wins_two) - mySeriesWins : 0

  // Seconds left on both clocks, or null when the game has no timer.
  const remaining = view?.timer ? timerRemaining(view.timer, view.turn, view.status, nowMs) : null

  // The clock can only be chosen at the start of a match: before the first
  // disc lands. Changing it mid-game would reset both clocks.
  const boardEmpty = view ? view.cells.every((cell) => cell === null) : true
  // The dimensions the board draws with: dimsFor reads them from the board's
  // own length (the super board is 10 x 8, the standard 7 x 6).
  const boardDims = dimsFor(view?.cells ?? [])
  // A game already under way: "New game" asks first, so a stray tap never
  // wipes a live board. "Play again" after a finished game needs no ask.
  const midGame = view ? view.status === 'playing' && !boardEmpty : false
  // The "New game" confirm step (two taps, like ResignButton).
  const [confirmNewGame, setConfirmNewGame] = useState(false)

  // The cell the last disc landed in, to wear a light ring while the game
  // runs: the freshest move to spot when you come back to a game that moved
  // while you were away. Discs stack from the bottom, so the topmost disc in
  // the recorded column is the one that landed (lastLandedCell in connect4.ts).
  const lastMove = view?.last_move ?? null
  const lastDiscCell = view && lastMove && (view.status === 'playing' || filling)
    ? lastLandedCell(view.cells, lastMove.col)
    : null

  // Disc colors: a color picked in the game wins; otherwise the two people's
  // Calbud colors, or red/blue when those are too similar to tell apart.
  // Against the computer you keep your own color and the computer takes the
  // first palette color that is easy to tell apart from yours.
  const [calbudA, calbudB] = defaultGameColors(me.color, partner.color)
  const discColor = (player: Player): string => {
    if (mode === 'computer') {
      if (player === 0) return me.color
      return C4_PALETTE.find((color) => !similarColors(me.color, color)) ?? C4_PALETTE[0]
    }
    const picked = view?.colors?.[player]
    // Player 0 is player_one, which is not always "me": order the default
    // pair by who created the row so each person's discs stay their color.
    // Only the partner branch reaches here, and there player_one comes off
    // the shared row; no game yet means no discs, so the pair is unswapped.
    const ordered = defaultColorsOrdered(game ? game.player_one === me.id : true, calbudA, calbudB)
    return picked ?? ordered[player]
  }

  // Cells that just got a disc, so they can animate dropping in. The previous
  // board is kept in a ref: first load shows no animation, only changes do.
  const prevCells = useRef<Board | null>(null)
  const dropping = useMemo(() => {
    const set = new Set<number>()
    if (prevCells.current && view) {
      for (let i = 0; i < view.cells.length; i++) {
        if (view.cells[i] !== null && prevCells.current[i] === null) set.add(i)
      }
    }
    return set
  }, [view?.cells])
  useEffect(() => {
    prevCells.current = view ? [...view.cells] : null
  }, [view?.cells])

  // A thud when the OPPONENT's disc lands (mine is played in drop()). The
  // dropping set is rebuilt on every board change; only fresh opponent discs
  // count, so my own move — applied optimistically — never double-thuds, and
  // the realtime echo of my own disc finds no new cells.
  useEffect(() => {
    if (!view) return
    const opponentLanded = [...dropping].some((i) => view.cells[i] !== null && view.cells[i] !== myPlayer)
    if (opponentLanded && isC4SoundEnabled()) playDropThud()
  }, [dropping, view, myPlayer])

  // A new line formed while finishing the board: show the win screen, but
  // nothing counts — the first win stands. Only drops made after the game
  // was already decided can do this: the winning drop itself flips the
  // status in this same update, and wasDecided guards that.
  const [fillFlash, setFillFlash] = useState<{ line: number[]; n: number } | null>(null)
  // Lines completed by drops made WHILE finishing the board: they glow like
  // the winning line (without counting) and stay lit until the next game.
  const [fillLines, setFillLines] = useState<number[][]>([])
  const wasDecidedRef = useRef(false)
  useEffect(() => {
    const decided = view?.status === 'won' || view?.status === 'timeout'
    const alreadyDecided = wasDecidedRef.current
    wasDecidedRef.current = decided
    if (!decided || !view) {
      setFillFlash(null)
      setFillLines([])
      return
    }
    if (!alreadyDecided) return
    // The disc that just landed: does it complete a line of the win length?
    // (Even the last disc of a full board counts — a new line always
    // celebrates; only the first win is rewarded.)
    for (const i of dropping) {
      const row = Math.floor(i / boardDims.cols)
      const col = i % boardDims.cols
      const line = findWinLine(view.cells, row, col, view.winLength)
      if (line !== null) {
        setFillLines((prev) => (prev.some((l) => l.join() === line.join()) ? prev : [...prev, line]))
        setFillFlash((prev) => ({ line, n: (prev?.n ?? 0) + 1 }))
        return
      }
    }
  }, [view?.status, view?.cells, view?.winLength, dropping, boardDims.cols])

  // Cue when the turn passes to this phone: vibrate (Android), pulse the
  // status pill (every device) and chime if the sound opt-in is on. No cue on
  // the first load — only when the turn actually changes hands.
  // While finishing with a partner the turns still change hands, so the cue
  // runs there too. Against the computer the human always drops: no cue.
  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, view?.status === 'playing' || (filling && mode === 'partner'))

  // Keep the clocks ticking while a timed game is in progress.
  useEffect(() => {
    if (!view || view.status !== 'playing' || !view.timer) return
    const id = window.setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => window.clearInterval(id)
  }, [view?.status, view?.timer])

  // The "New game" confirm only exists while the board is live: drop it if
  // the game ends or resets underneath it.
  useEffect(() => {
    if (!midGame) setConfirmNewGame(false)
  }, [midGame])

  // The computer game lives on this device only: apply one move to it and
  // remember it, so it survives a reload. Nothing here touches the shared row.
  // The landed cell is the one disc that just appeared, so it can wear the
  // last-move ring too.
  const setLocalMove = (outcome: MoveOutcome, mover: Player, keepResult = false) => {
    setLocal((prev) => {
      if (!prev) return prev
      const landed = prev.cells.findIndex((cell, i) => cell === null && outcome.board[i] !== null)
      const next: LocalC4 = {
        ...prev,
        cells: outcome.board,
        turn: outcome.nextTurn,
        // A filling drop keeps the decided result: the win stands and the
        // tallies stay put.
        status: keepResult ? prev.status : outcome.status,
        winner: keepResult ? prev.winner : outcome.winner,
        winLine: keepResult ? prev.winLine : outcome.winLine,
        lastMove: landed >= 0 ? { col: landed % dimsFor(prev.cells).cols, player: mover } : prev.lastMove,
        wins: keepResult
          ? prev.wins
          : [
              prev.wins[0] + (outcome.winner === 0 ? 1 : 0),
              prev.wins[1] + (outcome.winner === 1 ? 1 : 0),
            ],
        // Remember where the game stood before this move, so undo can take
        // the last move (and the computer's answer to it) back.
        history: pushUndo(prev.history ?? [], {
          cells: prev.cells,
          turn: prev.turn,
          status: prev.status,
          winner: prev.winner,
          winLine: prev.winLine,
          lastMove: prev.lastMove ?? null,
        }),
      }
      saveLocalGame(localKey(householdId), next)
      return next
    })
  }

  // Undo (computer games only): one tap takes back the computer's answer to
  // your last move — or your own last move when the computer has not
  // answered yet. Only while the game plays; a finished board starts over
  // with "Play again" instead.
  const canUndoMove = mode === 'computer' && !!local && local.status === 'playing'
    && undoSteps(local.history ?? [], (snapshot) => snapshot.turn, 0) > 0
  const undo = () => {
    if (!local || local.status !== 'playing') return
    const history = local.history ?? []
    const steps = undoSteps(history, (snapshot) => snapshot.turn, 0)
    if (steps === 0) return
    const target = undoTo(history, (snapshot) => snapshot.turn, 0)
    if (!target) return
    const next: LocalC4 = {
      ...local,
      cells: target.cells,
      turn: target.turn,
      status: target.status,
      winner: target.winner,
      winLine: target.winLine,
      lastMove: target.lastMove,
      history: history.slice(0, history.length - steps),
    }
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  const startLocalGame = () => {
    const next: LocalC4 = {
      cells: emptyBoard(boardSizePref),
      turn: 0,
      status: 'playing',
      winner: null,
      winLine: null,
      startedBy: 0,
      lastMove: null,
      wins: [0, 0],
      winLength: winLengthPref,
      history: [],
    }
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  // Switching mode closes the Options panel: it belongs to the partner game.
  const changeMode = (next: GameMode) => {
    switchMode(next)
    setShowOptions(false)
  }

  // The computer's turn: think for a moment, then drop. This game never
  // touches the shared row, so a household game can run alongside it.
  useEffect(() => {
    if (mode !== 'computer' || !local || local.status !== 'playing' || local.turn !== 1) return
    let cancelled = false
    const id = window.setTimeout(() => {
      if (cancelled) return
      const winLength = local.winLength ?? DEFAULT_WIN_LENGTH
      const col = computerColumn(local.cells, 1, difficulty, winLength)
      if (col === null) return
      const outcome = applyMove(local.cells, col, 1, winLength)
      if (outcome) setLocalMove(outcome, 1)
    }, 650)
    return () => { cancelled = true; window.clearTimeout(id) }
  }, [mode, local, difficulty])

  const startGame = async () => {
    const next: Connect4Game = {
      household_id: householdId,
      player_one: me.id,
      cells: emptyBoard(boardSizePref),
      started_by: 0,
      turn: 0,
      status: 'playing',
      winner: null,
      win_line: null,
      win_length: winLengthPref,
      wins_one: 0,
      wins_two: 0,
      colors: {},
      last_move: null,
      timer: null,
      updated_at: new Date().toISOString(),
    }
    // `game` is the row this screen holds (null on the start screen): the
    // save is refused if the other phone wrote a row in the meantime.
    await persist(next, 'Could not start the game. Try again.', game)
  }

  const drop = async (col: number) => {
    if (!view || !canDrop) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    if (soundOn) playDropThud()
    const outcome = applyMove(view.cells, col, myPlayer, view.winLength)
    if (!outcome) return
    if (mode === 'computer') {
      setLocalMove(outcome, myPlayer, filling)
      return
    }
    if (!game) return
    if (filling) {
      // Finish the board: the disc lands and the turn hands over, but the
      // win, the winner, the winning line and the tallies stand. A new line
      // only celebrates (see the fill-flash effect below).
      const next: Connect4Game = {
        ...game,
        cells: outcome.board,
        turn: outcome.nextTurn,
        // Record the drop so both phones can ring the disc that landed.
        last_move: { col, player: myPlayer },
        updated_at: new Date().toISOString(),
      }
      await persist(next, 'Could not make that move. Try again.', game)
      return
    }
    const winner = outcome.winner
    const next: Connect4Game = {
      ...game,
      cells: outcome.board,
      turn: outcome.nextTurn,
      status: outcome.status,
      winner,
      win_line: outcome.winLine,
      wins_one: game.wins_one + (winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (winner === 1 ? 1 : 0),
      // Record the drop so both phones can ring the disc that landed.
      last_move: { col, player: myPlayer },
      // The mover's clock pays for the time this turn took.
      timer: game.timer
        ? {
            ...game.timer,
            times: timerRemaining(game.timer, myPlayer, 'playing', Date.now()),
            last: new Date().toISOString(),
          }
        : null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not make that move. Try again.', game)
    // The move hands the turn over unless the game just ended: nudge their phone.
    if (saved && next.status === 'playing') void notifyTurnPush(householdId, session?.access_token)
  }

  const newGame = async () => {
    if (busy) return
    if (mode === 'computer') {
      if (!local) return
      // The next game starts with the other side, so neither goes first twice.
      const nextStarter = other(local.startedBy)
      const next: LocalC4 = {
        cells: emptyBoard(sizeOfCells(local.cells)),
        turn: nextStarter,
        status: 'playing',
        winner: null,
        winLine: null,
        startedBy: nextStarter,
        lastMove: null,
        wins: local.wins,
        // The next game keeps this board's win length, like its size.
        winLength: local.winLength ?? DEFAULT_WIN_LENGTH,
        history: [],
      }
      setLocal(next)
      saveLocalGame(localKey(householdId), next)
      return
    }
    if (!game) return
    // The next game starts with the other player, so neither has first move twice.
    const nextStarter = other(game.started_by)
    const next: Connect4Game = {
      ...game,
      cells: emptyBoard(sizeOfCells(game.cells)),
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      win_line: null,
      last_move: null,
      // A new game starts both clocks fresh.
      timer: game.timer
        ? { seconds: game.timer.seconds, times: [game.timer.seconds, game.timer.seconds], last: new Date().toISOString() }
        : null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.', game)
    // Whoever starts the new game gets the nudge; the edge function decides.
    if (saved) void notifyTurnPush(householdId, session?.access_token)
  }

  const setTimer = async (minutes: number | null) => {
    // Only at the start of a match: changing the clock mid-game resets it.
    if (!game || busy || !boardEmpty) return
    const timer: GameTimer | null = minutes === null
      ? null
      : { seconds: minutes * 60, times: [minutes * 60, minutes * 60], last: new Date().toISOString() }
    await persist({ ...game, timer, updated_at: new Date().toISOString() }, 'Could not change the clock. Try again.', game)
  }

  // The win length can only be chosen at the start of a match, like the
  // clock and the board size: a new rule mid-game would rewrite history.
  const setWinLength = async (length: WinLength) => {
    if (!game || busy || !boardEmpty) return
    await persist({ ...game, win_length: length, updated_at: new Date().toISOString() }, 'Could not change the win length. Try again.', game)
  }

  // Resigning hands the game over: the opponent gets the win and the tally.
  // Partner mode writes the shared row; the computer game stays on this
  // device and the computer takes the win.
  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const next: LocalC4 = {
        ...local,
        status: 'won',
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
        status: 'won',
        winner,
        wins_one: game.wins_one + (winner === 0 ? 1 : 0),
        wins_two: game.wins_two + (winner === 1 ? 1 : 0),
        updated_at: new Date().toISOString(),
      },
      'Could not record the resignation. Try again.',
      game,
    )
  }

  // A clock that hits zero ends the game: the side to move loses on time.
  // Only the partner game has a clock. Both phones notice the timeout and
  // both may record it: saveGameRow's updated_at check counts the win once
  // (the second phone's save is refused), and persistQuiet keeps that second
  // phone's screen quiet while it loads the counted row.
  useEffect(() => {
    if (mode !== 'partner' || !game || busy || game.status !== 'playing' || !game.timer) return
    const left = timerRemaining(game.timer, game.turn, game.status, nowMs)[game.turn]
    if (left > 0) return
    void persistQuiet(timeoutRow(game, new Date().toISOString()), 'Could not record the timeout. Try again.', game)
  }, [mode, game, busy, nowMs])

  // A game that just ended — by line, draw, clock or resignation — nudges
  // the partner's phone once per finish, so it lands even with the app
  // closed. Only a playing -> ended transition this device observes fires
  // it: opening an already-finished game does not re-nudge, and the edge
  // function builds the message from the row, not from this claim.
  const prevStatusRef = useRef<GameStatus | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'connect4')
    }
  }, [mode, game?.status])

  const pickColor = async (player: Player, color: string) => {
    if (!game || busy) return
    const colors: DiscColors = { ...game.colors, [player]: color }
    await persist({ ...game, colors, updated_at: new Date().toISOString() }, 'Could not change the color. Try again.', game)
  }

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
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        {backButton}
        {(mode === 'computer' || (mode === 'partner' && game)) && (
          <GameChip label="•••" ariaLabel="Options" expanded={showOptions} onClick={() => { setShowOptions(!showOptions) }} />
        )}
        <GameChip
          label={mode === 'partner' ? 'vs Computer' : 'With partner'}
          onClick={() => { changeMode(mode === 'partner' ? 'computer' : 'partner') }}
        />
        <h1 className="ml-auto text-lg sm:text-2xl font-extrabold text-ink">Connect Four</h1>
      </div>
      {(error || saveError) && <p className="text-center text-danger">{error ?? saveError}</p>}

      {showOptions && mode === 'computer' && (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">Computer difficulty</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(['chill', 'savy'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={difficulty === level}
                  onClick={() => { switchDifficulty(level) }}
                  className={`px-3 py-1.5 rounded-xl border text-sm font-bold shadow-card ${difficulty === level ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                  {level === 'chill' ? 'Chill' : 'Savy'}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">Chill plays the friendly basics. Savy grows its own lines and plays to win.</p>
          </div>
          <div className="mt-4 space-y-2">
            <p className="text-sm font-semibold text-ink">Board size</p>
            <BoardSizePicker
              value={boardSizePref}
              onPick={(size) => {
                pickBoardSize(size)
                // An untouched board switches over right away; a live game
                // keeps its size until the next one starts.
                if (local && local.cells.every((cell) => cell === null)) {
                  const next: LocalC4 = { ...local, cells: emptyBoard(size) }
                  setLocal(next)
                  saveLocalGame(localKey(householdId), next)
                }
              }}
              hint="Applies when you start a game; an empty board switches over right away."
            />
          </div>
          <div className="mt-4 space-y-2">
            <p className="text-sm font-semibold text-ink">Win length</p>
            <WinLengthPicker
              value={local ? (local.winLength ?? DEFAULT_WIN_LENGTH) : winLengthPref}
              onPick={(length) => {
                pickWinLength(length)
                // Like the partner game, an untouched board switches over
                // right away; a live game keeps its rule until the next one
                // starts. Without this the pick only ever reached the next
                // start screen, which a saved computer game never shows.
                if (local && local.cells.every((cell) => cell === null)) {
                  const next: LocalC4 = { ...local, winLength: length }
                  setLocal(next)
                  saveLocalGame(localKey(householdId), next)
                }
              }}
              disabled={busy || !boardEmpty}
              hint={boardEmpty
                ? 'How many in a row wins. 4 is classic Connect Four. It locks in with the first disc.'
                : 'The win length is locked once the first disc drops.'}
            />
          </div>
          {local && local.status === 'playing' && (
            <div className="mt-4 space-y-2">
              <p className="text-sm font-semibold text-ink">Give up</p>
              <ResignButton rivalName={rivalName} disabled={busy} onResign={() => { void resign() }} />
            </div>
          )}
        </div>
      )}

      {!view ? (
        <div className="text-center space-y-3 pt-2">
          {mode === 'computer' ? (
            <>
              <p className="text-muted">A quick game against the computer. Wins here stay on this device and never count toward the household tallies.</p>
              <BoardSizePicker
                value={boardSizePref}
                onPick={pickBoardSize}
                hint="Standard is a 7 x 6 board. Super is a 10 x 8 board."
              />
              <WinLengthPicker
                value={winLengthPref}
                onPick={pickWinLength}
                hint="How many in a row wins: 3 is quick, 4 is classic, 5 takes longer."
              />
              <button
                type="button"
                disabled={busy}
                onClick={startLocalGame}
                className="px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                Play vs computer
              </button>
            </>
          ) : (
            <>
              <p className="text-muted">Play Connect Four with {partner.display_name}. Every drop syncs to their phone right away.</p>
              <BoardSizePicker
                value={boardSizePref}
                onPick={pickBoardSize}
                hint="Standard is a 7 x 6 board. Super is a 10 x 8 board."
              />
              <WinLengthPicker
                value={winLengthPref}
                onPick={pickWinLength}
                hint="How many in a row wins: 3 is quick, 4 is classic, 5 takes longer."
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => { void startGame() }}
                className="px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                Start game
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {([myPlayer, other(myPlayer)] as Player[]).map((player, idx) => {
              const wins = player === 0 ? view.wins_one : view.wins_two
              const name = player === myPlayer ? me.display_name : rivalName
              const color = discColor(player)
              const gradient = discGradient(color)
              const active = view.status === 'playing' && view.turn === player
              return (
                <div key={player} className="contents">
                  {idx === 1 && <span aria-hidden="true" className="text-lg font-extrabold text-muted">–</span>}
                  <div className={`bg-card rounded-2xl shadow-card p-3 flex items-center gap-2.5 ${active ? 'ring-2 ring-c4-gold' : ''}`}>
                    <span
                      aria-hidden="true"
                      className="w-8 h-8 rounded-full border-2 border-ink shrink-0"
                      style={{ backgroundColor: color, backgroundImage: gradient ?? undefined }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-bold text-ink truncate min-w-0">{name}</p>
                        {/* A small green dot while the partner is connected:
                            you can tell they are really there while waiting
                            for their move. Offline is the pill below. */}
                        {mode === 'partner' && player !== myPlayer && partnerOnline === true && (
                          <span
                            className="w-2 h-2 rounded-full bg-emerald-600 ring-1 ring-ink shrink-0"
                            title={`${rivalName} is online`}
                            aria-label={`${rivalName} is online`}
                          />
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-lg font-extrabold text-ink leading-none">
                          {wins} <span className="text-xs font-semibold text-muted">wins</span>
                        </p>
                        {remaining && (
                          <p
                            className={`text-sm font-extrabold tabular-nums ${active ? 'text-ink' : 'text-muted'} ${
                              active && remaining[player] <= 20 ? 'c4-clock-low' : ''
                            }`}>
                            {formatClock(remaining[player])}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="text-center">
            <span
              className={`inline-flex items-center gap-2 bg-game-accent text-white font-bold text-sm rounded-full px-4 py-2 ${pulsing ? 'c4-turn-pulse' : ''}`}
              onAnimationEnd={(event) => { if (event.target === event.currentTarget) clearPulse() }}
            >
              {(view.status === 'playing' || (filling && mode === 'partner')) && (
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full ring-1 ring-white/70"
                  style={{ backgroundColor: discColor(view.turn) }}
                />
              )}
              {statusText}
            </span>
            {/* Screen readers hear every turn change and the result, even
                though the pill itself is silent to them. */}
            <span aria-live="polite" className="sr-only">{statusText ?? ''}</span>
          </div>

          <div className="max-w-sm mx-auto c4-board rounded-3xl p-2.5">
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${boardDims.cols}, minmax(0, 1fr))` }}>
              {view.cells.map((cell, i) => {
                const col = i % boardDims.cols
                const row = Math.floor(i / boardDims.cols)
                const inWinLine = view.win_line?.includes(i) ?? false
                // A line completed by a filling drop glows too (it doesn't
                // count — the first win stands).
                const inLine = inWinLine || fillLines.some((line) => line.includes(i))
                // Once a line wins, the other discs fade back so the winning
                // line reads first — except while finishing the board, where
                // play goes on and every disc stays full strength (the lit
                // lines keep their gold glow either way).
                const dimmed = !filling && view.win_line !== null && cell !== null && !inLine
                const color = cell !== null ? discColor(cell) : null
                // The drop starts just above the top of the board: the disc's
                // top edge sits a little above the board for every row, so it
                // reads as entering from above and falls to its landing cell.
                const discStyle: DiscStyle = {
                  backgroundColor: color ?? undefined,
                  backgroundImage: discGradient(color ?? '') ?? undefined,
                  '--drop-from': `calc((${row} * (100% + 0.375rem) + 1.25rem) * -1)`,
                }
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!canDrop}
                    data-col={col}
                    onClick={() => { void drop(col) }}
                    aria-label={`Drop a disc in column ${col + 1}`}
                    className="relative aspect-square rounded-full bg-c4-hole shadow-inner disabled:cursor-default">
                    {cell !== null && color !== null && (
                      <span
                        className={`absolute inset-0 rounded-full c4-disc ${inLine ? 'c4-win' : ''} ${!inLine && lastDiscCell === i ? 'c4-last' : ''} ${dimmed ? 'c4-dim' : ''} ${dropping.has(i) ? 'c4-drop' : ''}`}
                        style={discStyle}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {finished && (
            <div className="max-w-sm mx-auto bg-card rounded-2xl shadow-card border border-line p-3 text-center space-y-0.5">
              <p className="text-sm font-bold text-ink">Finish the board</p>
              <p className="text-xs text-muted">
                {boardFull
                  ? 'The board is full — that was the last disc. Play again for another game.'
                  : 'Keep dropping discs to fill the board. New lines don\'t count — the first win stands.'}
              </p>
            </div>
          )}

          <div className="text-center">
            {midGame && confirmNewGame ? (
              <div className="space-y-1.5">
                <p className="text-sm text-ink">Start a new game and clear this board?</p>
                <div className="flex justify-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { setConfirmNewGame(false); void newGame() }}
                    className="px-3 py-1.5 rounded-xl border-2 border-danger bg-card text-danger text-sm font-bold shadow-card disabled:opacity-60">
                    Yes, new game
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { setConfirmNewGame(false) }}
                    className="px-3 py-1.5 rounded-xl border border-line bg-card text-ink text-sm font-bold shadow-card disabled:opacity-60">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  // Mid-game asks first; a finished game or an empty board
                  // starts right away.
                  if (midGame) { setConfirmNewGame(true); return }
                  void newGame()
                }}
                className="px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                {view.status === 'playing' ? 'New game' : 'Play again'}
              </button>
            )}
            {canUndoMove && (
              <button
                type="button"
                onClick={undo}
                aria-label="Undo your last move"
                className="mt-1.5 px-3 py-1.5 rounded-xl border border-line bg-card text-ink text-sm font-bold shadow-card">
                Undo
              </button>
            )}
          </div>

          {showOptions && mode === 'partner' && game && (
            <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
              <div className="space-y-2">
                <p className="text-sm font-semibold text-ink">Board size</p>
                <BoardSizePicker
                  value={sizeOfCells(game.cells)}
                  onPick={(size) => {
                    pickBoardSize(size)
                    // Like the clock, the size can only change before the
                    // first disc: the new empty board is saved for both phones.
                    if (boardEmpty) {
                      void persist({ ...game, cells: emptyBoard(size), updated_at: new Date().toISOString() }, 'Could not change the board size. Try again.', game)
                    }
                  }}
                  disabled={busy || !boardEmpty}
                  hint={boardEmpty
                    ? 'Super is a 10 x 8 board. The size locks in with the first disc.'
                    : 'The board size is locked once the first disc drops.'}
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-ink">Win length</p>
                <WinLengthPicker
                  value={isWinLength(game.win_length) ? game.win_length : DEFAULT_WIN_LENGTH}
                  onPick={(length) => { void setWinLength(length) }}
                  disabled={busy || !boardEmpty}
                  hint={boardEmpty
                    ? 'How many in a row wins. 4 is classic Connect Four. It locks in with the first disc.'
                    : 'The win length is locked once the first disc drops.'}
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-ink">Disc colors</p>
                {([0, 1] as Player[]).map((player) => (
                  <div key={player} className="flex items-center gap-2">
                    <span className="text-sm text-muted w-20 shrink-0">
                      {player === myPlayer ? 'You' : partner.display_name}
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {C4_PALETTE.map((color) => {
                        const picked = game.colors[player] === color
                        return (
                          <button
                            key={color}
                            type="button"
                            disabled={busy}
                            aria-label={`Set ${player === myPlayer ? 'your' : partner.display_name + "'s"} disc color to ${color}`}
                            aria-pressed={picked}
                            onClick={() => { void pickColor(player, color) }}
                            className={`w-6 h-6 rounded-full border-2 border-ink disabled:opacity-60 ${picked ? 'ring-2 ring-ink' : ''}`}
                            style={{ backgroundColor: color }}
                          />
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold text-ink">Game clock</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {TIMER_OPTIONS.map((minutes) => {
                    const picked = game.timer === null ? minutes === null : game.timer.seconds === (minutes ?? 0) * 60
                    return (
                      <button
                        key={String(minutes)}
                        type="button"
                        disabled={busy || !boardEmpty}
                        aria-pressed={picked}
                        onClick={() => { void setTimer(minutes) }}
                        className={`px-2 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${picked ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                        {minutes === null ? 'Off' : `${minutes} min`}
                      </button>
                    )
                  })}
                </div>
                <p className="text-xs text-muted">
                  {boardEmpty
                    ? "Each player's clock only runs on their turn. Run out of time and you lose."
                    : "The clock is locked once the game starts. It can only be set before the first move."}
                </p>
              </div>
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
              headline={timeoutLine ?? undefined}
              detail={tallyLine(me.display_name, mySeriesWins, theirSeriesWins, rivalName)}
              timedOut={view.status === 'timeout'}
              onPlayAgain={() => { void newGame() }}
              busy={busy}
            />
          )}

          {fillFlash && (
            <GameResult
              key={fillFlash.n}
              outcome="win"
              partnerName={rivalName}
              headline="Another line!"
              detail="It doesn't count — the first win stands."
              primaryLabel="Keep filling"
              onPlayAgain={() => { setFillFlash(null) }}
            />
          )}
        </>
      )}
      {mode === 'partner' && partnerOnline === false && <PartnerOfflinePill name={rivalName} />}
    </div>
  )
}
