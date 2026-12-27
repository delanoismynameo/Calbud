import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { applyMancalaMove, emptyMancalaBoard, isMancalaBoard, mancalaConfig, mancalaScores, mancalaSowPath, other, pitsOf, sizeOfBoard, sizeOfGameRow, sideEmpty, storeOf, storeSlotsOf, slotsForSize, opponentStoreOf, SUPER_MANCALA_SLOTS, type LastMove, type MancalaBoard, type MancalaStatus, type MoveOutcome, type Player, zigzagColumnsFor } from './mancalaRules'
import { BoardSizePicker } from './BoardSizePicker'
import { isBoardSize, isZigzagSize, loadBoardSize, saveBoardSize, type BoardSize } from './boardSize'
import { computerPit } from './mancalaComputer'
import { saveMancalaGame, type MancalaGame } from './mancalaApi'
import { emptyTracker, ingest, replayLanded, type QueuedReplay, type ReplayTracker } from './remoteSow'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { MANCALA_SOURCE, useMancalaGame } from './useMancalaGame'
import { isWaiting, useCatchUp } from './sharedGame'
import { timeoutRow } from './timeoutRow'
import { unlockAudio, playSeedTick, isC4SoundEnabled } from './c4Sound'
import { formatClock, timerRemaining, type GameTimer } from './connect4'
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

// Mancala (Kalah) against the other person in your household, sharing one row
// in Supabase like Connect Four, with the same turn cues: vibrate on Android,
// pulse the status pill, chime if the sound opt-in is on, and a web push when
// the app is closed (same connect4_push opt-in and edge function).

// The mode chip's pick lives in gameMode.ts ("partner" or "computer"); this
// game remembers it under its own key.
const MODE_KEY = 'calbud-mancala-mode'
// The board size this device starts new games with, remembered across reloads.
const SIZE_KEY = 'calbud-mancala-size'
const localKey = (householdId: string) => `calbud-mancala-local-${householdId}`

// Clock lengths offered for a timed game; null is "no clock" (same choices as
// Connect Four).
const TIMER_OPTIONS: (number | null)[] = [null, 3, 5, 10]

// Every board size Mancala offers, including the two zigzag boards.
const MANCALA_SIZES: BoardSize[] = ['standard', 'super', 'zigzag', 'zigzagSuper']

// A pre-move snapshot of a computer game, for undo. The tallies and the
// board size never change mid-game, so they are not snapshotted.
interface LocalMancalaSnapshot {
  board: MancalaBoard
  turn: Player
  status: MancalaStatus
  winner: Player | null
  lastMove: LastMove | null
}

// This device's game against the computer, kept in localStorage.
interface LocalMancala {
  board: MancalaBoard
  // The board layout; absent on saves from before the zigzag boards, which
  // read the classic layout from the board's own length.
  size?: BoardSize
  turn: Player
  status: MancalaStatus
  winner: Player | null
  startedBy: Player
  // The pit sown last on this device, or null before the first move.
  lastMove: LastMove | null
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
  // Pre-move snapshots for undo. Older saves predate it; missing is empty.
  history?: LocalMancalaSnapshot[]
}

// What the board draws: the shared household game, or the local computer game.
interface MancalaView {
  board: MancalaBoard
  size: BoardSize
  turn: Player
  status: MancalaStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  // The move sown last, or null on a fresh game or a reset.
  last_move: LastMove | null
  // Chess-style clock, or null when the game has none (computer games never do).
  timer: GameTimer | null
}

const isLocalMancala = (value: unknown): value is LocalMancala =>
  isRecord(value) &&
  isMancalaBoard(value.board) &&
  (value.size === undefined || isBoardSize(value.size)) &&
  (value.turn === 0 || value.turn === 1) &&
  (value.status === 'playing' || value.status === 'finished' || value.status === 'timeout') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  // Older saved games predate lastMove; anything missing counts as "no mark".
  (value.lastMove === undefined ||
    value.lastMove === null ||
    (isRecord(value.lastMove) &&
      typeof value.lastMove.pit === 'number' &&
      (value.lastMove.player === 0 || value.lastMove.player === 1))) &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number') &&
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

// The pits hold real seeds: glossy gold marbles, like the game on the table.
// The pile shrinks as it grows so every count stays visible — even a huge
// pile is marbles, never a bare number. Marbles are grouped in PAIRS so a
// count reads in 2s: an odd count ends in a lone marble.
const seedSize = (count: number) =>
  count <= 4 ? 15 : count <= 9 ? 11 : count <= 12 ? 8 : count <= 18 ? 6 : count <= 24 ? 5 : 4

// Zigzag pits are small circles (four columns share one board), so its marbles
// run one step smaller and the pile stays inside the circle as it grows.
const zigzagSeedSize = (count: number) =>
  count <= 4 ? 11 : count <= 9 ? 9 : count <= 14 ? 7 : count <= 28 ? 5 : 4

// One pair (or a lone marble): the two marbles sit tight, pairs sit apart.
const SEED_PAIR_GAP = 1
const SEED_GROUP_GAP = 2

function SeedPair({ size, lone = false }: { size: number; lone?: boolean }) {
  if (lone) return <span className="mancala-seed" style={{ width: size, height: size }} />
  return (
    <span className="inline-flex" style={{ gap: SEED_PAIR_GAP }}>
      <span className="mancala-seed" style={{ width: size, height: size }} />
      <span className="mancala-seed" style={{ width: size, height: size }} />
    </span>
  )
}

// The marbles of one pile, wrapped in pairs that fill the box in rows.
function seedPiles(count: number, size: number) {
  const pairs = Array.from({ length: Math.floor(count / 2) }, (_, i) => (
    <SeedPair key={i} size={size} />
  ))
  return count % 2 === 1 ? [...pairs, <SeedPair key="lone" size={size} lone />] : pairs
}

function Seeds({ count, compact = false }: { count: number; compact?: boolean }) {
  if (count === 0) return null
  const size = compact ? zigzagSeedSize(count) : seedSize(count)
  return (
    <span aria-hidden="true" className="absolute inset-[10%] flex flex-wrap content-center items-center justify-center" style={{ gap: SEED_GROUP_GAP }}>
      {seedPiles(count, size)}
    </span>
  )
}

// The stores pile their marbles too — a store filling up, like the real game.
// Same pair grouping as the pits, in bigger marbles, so a full store wraps
// into several rows and fills the store. No text in the stores at all: the
// counts live in the score columns beside the board.
function StoreSeeds({ count }: { count: number }) {
  if (count === 0) return null
  const size = 10
  return (
    <span aria-hidden="true" className="flex-1 min-h-0 w-full flex flex-wrap content-end items-center justify-center overflow-hidden" style={{ gap: SEED_GROUP_GAP }}>
      {seedPiles(count, size)}
    </span>
  )
}

// Seed flight: one marble travels from a pit to its landing slot, the way
// seeds are sown by hand. Durations in ms.
const FLIGHT_MS = 220
const FLY_SEED_SIZE = 10

export default function Mancala({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game: sharedGame, loading, error } = useMancalaGame(householdId)
  // The board the screen draws. While the opponent's move animation runs this
  // holds the pre-move board, so the seeds fly around the old board and the
  // new one only appears once the last seed has landed.
  const [heldGame, setHeldGame] = useState<MancalaGame | null>(null)
  const game = heldGame ?? sharedGame
  const { busy: saving, setBusy, saveError, persist, persistQuiet } = useGameSave(['mancala', householdId], saveMancalaGame)
  // True while the seeds of your own move fly. The move is saved meanwhile.
  const [sowing, setSowing] = useState(false)
  const busy = saving || sowing
  const [showOptions, setShowOptions] = useState(false)
  // Partner game or the local computer game; remembered across reloads.
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(MANCALA_SOURCE, householdId, mode === 'partner' && isWaiting(sharedGame, me.id))
  // The board size this device starts new games with (standard 6 pits with
  // 4 seeds, or super 8 pits with 6), remembered across reloads.
  const [boardSizePref, setBoardSizePref] = useState<BoardSize>(() => loadBoardSize(SIZE_KEY))
  const pickBoardSize = (size: BoardSize) => {
    setBoardSizePref(size)
    saveBoardSize(SIZE_KEY, size)
  }
  // How hard the computer plays (shared by both mini games).
  const [difficulty, switchDifficulty] = useDifficulty()
  // Whether the partner's phone is on the household presence channel.
  const partnerOnline = usePartnerOnline()
  // The computer game lives on this device only, in localStorage.
  const [local, setLocal] = useState<LocalMancala | null>(() => loadLocalGame(localKey(householdId), isLocalMancala))
  // Turn alerts: the chime opt-in and the push opt-in, shared with Connect Four.
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  // Ticks once a second so the clocks count down between saves.
  const [nowMs, setNowMs] = useState(() => Date.now())

  const myPlayer: Player = mode === 'computer' ? 0 : game ? (game.player_one === me.id ? 0 : 1) : 0
  // A zigzag board must carry the right slot count: rows saved before the
  // columns grew (14/18 slots with a zigzag board_size) are ignored, so the
  // start screen offers a fresh game instead of drawing a board the rules
  // cannot read.
  const boardMatchesSize = (board: MancalaBoard, size: BoardSize): boolean =>
    !isZigzagSize(size) || board.length === slotsForSize(size)
  // What the board shows: the shared household game, or this device's game
  // against the computer.
  const view: MancalaView | null = mode === 'computer'
    ? local !== null && boardMatchesSize(local.board, local.size ?? sizeOfBoard(local.board))
      ? {
          board: local.board,
          size: local.size ?? sizeOfBoard(local.board),
          turn: local.turn,
          status: local.status,
          winner: local.winner,
          wins_one: local.wins[0],
          wins_two: local.wins[1],
          last_move: local.lastMove ?? null,
          timer: null,
        }
      : null
    : game !== null && boardMatchesSize(game.board, sizeOfGameRow(game.board, game.board_size))
      ? { ...game, size: sizeOfGameRow(game.board, game.board_size), last_move: game.last_move ?? null }
      : null
  const myTurn = !!view && view.status === 'playing' && view.turn === myPlayer && !busy
  // The opponent's name on the cards and the end screen.
  const rivalName = mode === 'computer' ? 'Computer' : partner.display_name

  // The board and its flying-seed overlay, for the sowing animation.
  const boardRef = useRef<HTMLDivElement>(null)
  const overlayRef = useRef<HTMLDivElement>(null)

  // The centre of a slot (pit or store) relative to the board element.
  const slotCenter = (slot: number): { x: number; y: number } | null => {
    const board = boardRef.current
    const el = board?.querySelector<HTMLElement>(`[data-slot="${slot}"]`)
    if (!board || !el) return null
    const b = board.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2 }
  }

  // Fly one marble from one point to another; resolves when it lands.
  const flySeed = (from: { x: number; y: number }, to: { x: number; y: number }, delay: number): Promise<void> => {
    const overlay = overlayRef.current
    if (!overlay) return Promise.resolve()
    const seed = document.createElement('span')
    seed.className = 'mancala-seed absolute'
    seed.style.width = `${FLY_SEED_SIZE}px`
    seed.style.height = `${FLY_SEED_SIZE}px`
    overlay.appendChild(seed)
    const anim = seed.animate(
      [
        { transform: `translate(${from.x - FLY_SEED_SIZE / 2}px, ${from.y - FLY_SEED_SIZE / 2}px)` },
        { transform: `translate(${to.x - FLY_SEED_SIZE / 2}px, ${to.y - FLY_SEED_SIZE / 2}px)` },
      ],
      { duration: FLIGHT_MS, delay, easing: 'ease-in-out', fill: 'forwards' },
    )
    return anim.finished.catch(() => {}).then(() => { seed.remove() })
  }

  // A small bounce on a slot right as its seed lands, so the pit reacts.
  const pulseSlot = (slot: number, delay: number) => {
    const el = boardRef.current?.querySelector<HTMLElement>(`[data-slot="${slot}"]`)
    el?.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
      { duration: 160, delay },
    )
  }

  // A small bounce on a player's score number when a seed lands in their
  // store, so the tally reacts as the store fills. The score columns sit
  // beside the board, so the query starts at the board's parent row.
  const pulseScore = (player: Player) => {
    const el = boardRef.current?.parentElement?.querySelector<HTMLElement>(`[data-score-owner="${player}"]`)
    el?.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }],
      { duration: 200 },
    )
  }

  // Animate the seeds of one move travelling around the board the way they
  // are sown by hand: one marble at a time, each hopping from the previous
  // slot to the next and landing before the next one leaves. When the move
  // empties the mover's side, the leftover seeds are gathered into the store.
  const animateMove = async (board: MancalaBoard, pit: number, player: Player, size: BoardSize): Promise<void> => {
    const path = mancalaSowPath(board, pit, player, size)
    const origin = slotCenter(pit)
    if (!path || !origin || !boardRef.current) return
    let from = origin
    for (const slot of path.slots) {
      const to = slotCenter(slot)
      if (!to) continue
      await flySeed(from, to, 0)
      pulseSlot(slot, 0)
      // A tick per landing marble, and a bounce on the store's score number
      // whenever one of the marbles lands in the mover's store.
      if (isC4SoundEnabled()) playSeedTick()
      if (storeSlotsOf(board, player, size).includes(slot)) pulseScore(player)
      from = to
    }
    if (sideEmpty(path.afterSow, player, size)) {
      // The sweep: the leftover seeds are gathered into the store together.
      const store = slotCenter(storeSlotsOf(board, player, size)[0])
      if (store) {
        const flights: Promise<void>[] = []
        let extra = 0
        for (const i of pitsOf(board, player, size)) {
          for (let n = 0; n < path.afterSow[i]; n += 1) {
            const src = slotCenter(i)
            if (src) flights.push(flySeed(src, store, extra * 30))
            extra += 1
          }
        }
        await Promise.all(flights)
        pulseScore(player)
      }
    }
  }

  // Replay the opponent's move on this phone. The mover records it on the
  // shared row (last_move); when an update carries a NEW opponent move, this
  // holds the pre-move board (heldGame) while the seeds fly the same sow path
  // they flew on the mover's screen, then swaps in the new board. The replay
  // bookkeeping lives in remoteSow.ts (tested): it verifies the held board is
  // really the one the move was sown on, and queues a move that arrives
  // mid-replay (an extra turn from the opponent's store) so it animates once
  // the current one lands instead of snapping the board.
  const trackerRef = useRef<ReplayTracker>(emptyTracker())
  const replayRunning = useRef(false)
  // Your own move once it is saved, until the screen has caught up to it.
  const sownRef = useRef<MancalaGame | null>(null)

  // Fly one replayed move, then land it: catch up to the board it produced
  // and replay a queued extra turn when remoteSow hands one back.
  const startReplay = (replay: QueuedReplay) => {
    replayRunning.current = true
    setBusy(true)
    setHeldGame(replay.base)
    void animateMove(replay.base.board, replay.pit, replay.player, sizeOfGameRow(replay.base.board, replay.base.board_size)).finally(() => {
      replayRunning.current = false
      const landed = replayLanded(trackerRef.current, replay.game)
      trackerRef.current = landed.tracker
      if (landed.next && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        startReplay(landed.next)
        return
      }
      setBusy(false)
      setHeldGame(null)
    })
  }

  useEffect(() => {
    const g = sharedGame
    if (mode === 'computer') {
      // The household game keeps running in the background while this device
      // plays the computer: stay current with its row, but show no animation
      // and hold no board on this screen.
      trackerRef.current = g ? { seenAt: g.updated_at, caughtUp: g, queued: null } : emptyTracker()
      sownRef.current = null
      setHeldGame(null)
      return
    }
    if (!g) {
      trackerRef.current = emptyTracker()
      setHeldGame(null)
      return
    }
    // Your own seeds are still flying over the old board. This runs again when
    // they have landed.
    if (sowing) return
    const canAnimate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const sown = sownRef.current
    if (sown) {
      // The partner may have answered already: their move starts from the
      // board yours left.
      sownRef.current = null
      trackerRef.current = ingest(trackerRef.current, sown, myPlayer, false, canAnimate).tracker
    }
    const { tracker, step } = ingest(trackerRef.current, g, myPlayer, replayRunning.current, canAnimate)
    trackerRef.current = tracker
    if (step.kind === 'show') {
      setHeldGame(null)
      return
    }
    if (step.kind === 'queued') return
    startReplay(step)
  }, [sharedGame, myPlayer, mode, sowing])

  const statusText = !view
    ? null
    : view.status === 'finished'
      ? view.winner === myPlayer
        ? 'You win!'
        : view.winner === null
          ? "It's a draw!"
          : `${rivalName} wins!`
      : view.status === 'timeout'
        ? view.winner === myPlayer
          ? `You win — ${rivalName} ran out of time!`
          : `${rivalName} wins — you ran out of time!`
        : view.turn === myPlayer
          ? 'Your turn'
          : mode === 'computer'
            ? 'Computer is moving…'
            : `${rivalName}'s turn`

  // Seconds left on both clocks, or null when the game has no timer.
  // timerRemaining only cares whether the game is still playing; Mancala's
  // statuses map onto the clock's.
  const clockStatus = (status: MancalaStatus): 'playing' | 'won' => (status === 'playing' ? 'playing' : 'won')
  const remaining = view?.timer ? timerRemaining(view.timer, view.turn, clockStatus(view.status), nowMs) : null

  // The clock and the board size can only be chosen at the start of a match:
  // before the first seed is sown. Changing either mid-game would reset it.
  // Every store slot on the board, so the pristine check and the animation
  // can tell a store from a pit.
  const storeSlotSet = view
    ? new Set([...storeSlotsOf(view.board, 0, view.size), ...storeSlotsOf(view.board, 1, view.size)])
    : new Set<number>()
  const boardPristine = view
    ? view.board.every((n, i) => n === (storeSlotSet.has(i) ? 0 : mancalaConfig(view.board, view.size).seeds))
    : true
  // The board's layout (pits a side, seeds per pit) and whether it is the
  // super board or one of the zigzag boards. The empty fallback never
  // renders: the board only shows when a game exists.
  const boardConfig = mancalaConfig(view?.board ?? [], view?.size)
  const isZigzag = view ? isZigzagSize(view.size) : false
  const isSuperBoard = (view?.board.length ?? 0) === SUPER_MANCALA_SLOTS

  // The score columns beside the board show both stores' totals.
  const scores: [number, number] = view ? mancalaScores(view.board, view.size) : [0, 0]
  const myScore = myPlayer === 0 ? scores[0] : scores[1]
  const theirScore = myPlayer === 0 ? scores[1] : scores[0]

  // The slots this player owns on the board (columns 1 and 3, or 2 and 4 on
  // a zigzag board).
  const myPits = view ? pitsOf(view.board, myPlayer, view.size) : []

  // The shared end-of-game screen: shows whenever the game is over, with the
  // series tally on the card, like Connect Four (the store totals stay
  // visible on the board behind it).
  const outcome = view ? gameOutcome(view.status !== 'playing', view.winner, myPlayer) : null
  const mySeriesWins = view ? (myPlayer === 0 ? view.wins_one : view.wins_two) : 0
  const theirSeriesWins = view ? (view.wins_one + view.wins_two) - mySeriesWins : 0

  // Cue when the turn passes to this phone: vibrate (Android), pulse the
  // status pill (every device) and chime if the sound opt-in is on. No cue on
  // the first load — only when the turn actually changes hands. While the
  // opponent's move animation is flying the cue waits, so the pulse lands
  // when the board swaps in rather than before the seeds have moved.
  const isReplayRunning = useCallback(() => replayRunning.current, [])
  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, view?.status === 'playing', isReplayRunning)

  // This device's game against the computer: apply one move and remember it,
  // so it survives a reload. Nothing here touches the shared row. The sown
  // pit is recorded too, so it can wear the last-move ring.
  const setLocalOutcome = (outcome: MoveOutcome, pit: number, player: Player) => {
    setLocal((prev) => {
      if (!prev) return prev
      const next: LocalMancala = {
        ...prev,
        board: outcome.board,
        turn: outcome.nextTurn,
        status: outcome.status,
        winner: outcome.winner,
        lastMove: { pit, player },
        wins: [
          prev.wins[0] + (outcome.winner === 0 ? 1 : 0),
          prev.wins[1] + (outcome.winner === 1 ? 1 : 0),
        ],
        // Remember where the game stood before this move, so undo can take
        // the last move (and the computer's answers to it) back.
        history: pushUndo(prev.history ?? [], {
          board: prev.board,
          turn: prev.turn,
          status: prev.status,
          winner: prev.winner,
          lastMove: prev.lastMove ?? null,
        }),
      }
      saveLocalGame(localKey(householdId), next)
      return next
    })
  }

  // Undo (computer games only): one tap takes back the computer's answer to
  // your last move — or your own last move when the computer has not answered
  // yet, including a run of the computer's extra turns. Hidden while a sow
  // animation flies, so a move can never land on a board that moved under it.
  // Only while the game plays; a finished board starts over with "Play again".
  const canUndoMove = mode === 'computer' && !busy && !!local && local.status === 'playing'
    && undoSteps(local.history ?? [], (snapshot) => snapshot.turn, 0) > 0
  const undo = () => {
    if (!local || local.status !== 'playing') return
    const history = local.history ?? []
    const steps = undoSteps(history, (snapshot) => snapshot.turn, 0)
    if (steps === 0) return
    const target = undoTo(history, (snapshot) => snapshot.turn, 0)
    if (!target) return
    const next: LocalMancala = {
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
    const next: LocalMancala = {
      board: emptyMancalaBoard(boardSizePref),
      size: boardSizePref,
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

  // Switching mode closes the Options panel: it belongs to the partner game.
  const changeMode = (next: GameMode) => {
    switchMode(next)
    setShowOptions(false)
  }

  // Keep the clocks ticking while a timed game is in progress.
  useEffect(() => {
    if (!view || view.status !== 'playing' || !view.timer) return
    const id = window.setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => window.clearInterval(id)
  }, [view?.status, view?.timer])

  // A game that just ended — by store sweep, draw, clock or resignation —
  // nudges the partner's phone once per finish, so it lands even with the
  // app closed. Only a playing -> ended transition this device observes
  // fires it: opening an already-finished game does not re-nudge, and the
  // edge function builds the message from the row, not from this claim.
  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'mancala')
    }
  }, [mode, game?.status])

  const setTimer = async (minutes: number | null) => {
    // Only at the start of a match: changing the clock mid-game resets it.
    if (!game || busy || !boardPristine) return
    const timer: GameTimer | null = minutes === null
      ? null
      : { seconds: minutes * 60, times: [minutes * 60, minutes * 60], last: new Date().toISOString() }
    await persist({ ...game, timer, updated_at: new Date().toISOString() }, 'Could not change the clock. Try again.', game)
  }

  // Resigning hands the game over: the opponent gets the win and the tally.
  // Partner mode writes the shared row; the computer game stays on this
  // device and the computer takes the win.
  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const next: LocalMancala = {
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

  // A clock that hits zero ends the game: the side to move loses on time.
  // Only the partner game has a clock. Both phones notice the timeout and
  // both may record it: saveGameRow's updated_at check counts the win once
  // (the second phone's save is refused), and persistQuiet keeps that second
  // phone's screen quiet while it loads the counted row.
  useEffect(() => {
    if (mode !== 'partner' || !game || busy || game.status !== 'playing' || !game.timer) return
    const left = timerRemaining(game.timer, game.turn, 'playing', nowMs)[game.turn]
    if (left > 0) return
    void persistQuiet(timeoutRow(game, new Date().toISOString()), 'Could not record the timeout. Try again.', game)
  }, [mode, game, busy, nowMs])

  // The computer's turn: think for a moment, sow with the same marble-by-
  // marble animation, then apply the move. The household game keeps running
  // alongside it on the shared row.
  useEffect(() => {
    if (mode !== 'computer' || !local || local.status !== 'playing' || local.turn !== 1) return
    let cancelled = false
    const id = window.setTimeout(() => {
      if (cancelled) return
      void runComputerMove()
    }, 650)
    return () => { cancelled = true; window.clearTimeout(id) }
  }, [mode, local, difficulty])

  const runComputerMove = async () => {
    if (!local) return
    const size = local.size ?? sizeOfBoard(local.board)
    const pit = computerPit(local.board, 1, difficulty, size)
    if (pit === null) return
    setBusy(true)
    try {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await animateMove(local.board, pit, 1, size)
      }
      const outcome = applyMancalaMove(local.board, pit, 1, size)
      if (outcome) setLocalOutcome(outcome, pit, 1)
    } finally {
      setBusy(false)
    }
  }

  const startGame = async () => {
    const next: MancalaGame = {
      household_id: householdId,
      player_one: me.id,
      board: emptyMancalaBoard(boardSizePref),
      // Zigzag boards share the classic slot counts, so the layout travels
      // on the row. An upsert only touches the columns it sends, so a row
      // that already carries the column gets it cleared when the new game
      // is classic; rows without it (classic play before the migration)
      // leave it out.
      ...(isZigzagSize(boardSizePref)
        ? { board_size: boardSizePref }
        : game?.board_size != null ? { board_size: null } : {}),
      started_by: 0,
      turn: 0,
      status: 'playing',
      winner: null,
      wins_one: 0,
      wins_two: 0,
      last_move: null,
      timer: null,
      updated_at: new Date().toISOString(),
    }
    // `game` is the row this screen holds (null on the start screen, or the
    // mismatched-size row this board replaces): the save is refused if the
    // other phone wrote a row in the meantime.
    await persist(next, 'Could not start the game. Try again.', game)
  }

  const move = async (pit: number) => {
    if (!view || !myTurn) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    const outcome = applyMancalaMove(view.board, pit, myPlayer, view.size)
    if (!outcome) return
    // The seeds fly around the board, unless the user prefers reduced motion.
    const canAnimate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (mode === 'computer') {
      if (canAnimate) {
        setBusy(true)
        try {
          await animateMove(view.board, pit, myPlayer, view.size)
        } finally {
          setBusy(false)
        }
      }
      setLocalOutcome(outcome, pit, myPlayer)
      return
    }
    if (!game) return
    const winner = outcome.winner
    const next: MancalaGame = {
      ...game,
      board: outcome.board,
      turn: outcome.nextTurn,
      status: outcome.status,
      winner,
      wins_one: game.wins_one + (winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (winner === 1 ? 1 : 0),
      // Record the move so the other phone can replay the sow animation.
      last_move: { pit, player: myPlayer },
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
    const save = async () => {
      const saved = await persist(next, 'Could not make that move. Try again.', game)
      // The move hands the turn over unless the game just ended: nudge their phone.
      if (saved && next.status === 'playing') void notifyTurnPush(householdId, session?.access_token, 'mancala')
      return saved
    }
    if (!canAnimate) {
      await save()
      return
    }
    // Save while the seeds fly, so the partner doesn't wait for them. This
    // screen keeps the old board until the last seed has landed.
    setSowing(true)
    setHeldGame(game)
    try {
      const [saved] = await Promise.all([save(), animateMove(view.board, pit, myPlayer, view.size)])
      if (saved) sownRef.current = next
    } finally {
      setSowing(false)
    }
  }

  const newGame = async () => {
    if (busy) return
    if (mode === 'computer') {
      if (!local) return
      // The next game starts with the other side, so neither starts twice.
      const nextStarter = other(local.startedBy)
      const next: LocalMancala = {
        board: emptyMancalaBoard(local.size ?? sizeOfBoard(local.board)),
        size: local.size,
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
    // The next game starts with the other player, so neither starts twice.
    const nextStarter = other(game.started_by)
    const next: MancalaGame = {
      ...game,
      board: emptyMancalaBoard(sizeOfGameRow(game.board, game.board_size)),
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      // A new game starts both clocks fresh.
      timer: game.timer
        ? { seconds: game.timer.seconds, times: [game.timer.seconds, game.timer.seconds], last: new Date().toISOString() }
        : null,
      // A reset clears the recorded move: there is nothing to replay.
      last_move: null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.', game)
    // Whoever starts the new game gets the nudge; the edge function decides.
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'mancala')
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
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {backButton}
        {(mode === 'computer' || (mode === 'partner' && game)) && (
          <GameChip label="•••" ariaLabel="Options" expanded={showOptions} onClick={() => { setShowOptions(!showOptions) }} />
        )}
        <GameChip
          label={mode === 'partner' ? 'vs Computer' : 'With partner'}
          onClick={() => { changeMode(mode === 'partner' ? 'computer' : 'partner') }}
        />
        <h1 className="ml-auto text-lg sm:text-2xl font-extrabold text-ink">Mancala</h1>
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
            <p className="text-xs text-muted">Chill plays the friendly basics. Savy scores every move and plays to win.</p>
          </div>
          <div className="mt-4 space-y-2">
            <p className="text-sm font-semibold text-ink">Board size</p>
            <BoardSizePicker
              value={boardSizePref}
              sizes={MANCALA_SIZES}
              onPick={(size) => {
                pickBoardSize(size)
                // An untouched board switches over right away; a live game
                // keeps its size until the next one starts.
                if (local && local.lastMove === null) {
                  const next: LocalMancala = { ...local, board: emptyMancalaBoard(size), size }
                  setLocal(next)
                  saveLocalGame(localKey(householdId), next)
                }
              }}
              hint="Applies when you start a game; an empty board switches over right away."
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
                sizes={MANCALA_SIZES}
                onPick={pickBoardSize}
                hint="Standard is 6 pits a side with 4 seeds. Super is 8 pits with 6. Zigzag is four columns of 6 pits (8 on super) — you own the 1st and 3rd, and your store is the bottom bar, your partner's the top."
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
              <p className="text-muted">Play Mancala with {partner.display_name}. Every move syncs to their phone right away.</p>
              <BoardSizePicker
                value={boardSizePref}
                sizes={MANCALA_SIZES}
                onPick={pickBoardSize}
                hint="Standard is 6 pits a side with 4 seeds. Super is 8 pits with 6. Zigzag is four columns of 6 pits (8 on super) — you own the 1st and 3rd, and your store is the bottom bar, your partner's the top."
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
              const active = view.status === 'playing' && view.turn === player
              return (
                <div key={player} className="contents">
                  {idx === 1 && (
                    <>
                      <span
                        className={`inline-flex items-center bg-game-accent text-white font-bold text-xs rounded-full px-3 py-1.5 ${pulsing ? 'c4-turn-pulse' : ''}`}
                        onAnimationEnd={(event) => { if (event.target === event.currentTarget) clearPulse() }}
                      >
                        {statusText}
                      </span>
                      {/* Screen readers hear every turn change and the result,
                          even though the pill itself is silent to them. */}
                      <span aria-live="polite" className="sr-only">{statusText ?? ''}</span>
                    </>
                  )}
                  <div className={`bg-card rounded-2xl shadow-card p-1.5 ${active ? 'ring-2 ring-c4-gold' : ''}`}>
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
                    <div className="flex items-baseline justify-between gap-1.5">
                      <p className="text-lg font-extrabold text-ink leading-none">
                        {wins} <span className="text-xs font-semibold text-muted">wins</span>
                      </p>
                      {remaining && (
                        <p
                          className={`text-sm font-extrabold tabular-nums leading-none ${active ? 'text-ink' : 'text-muted'} ${
                            active && remaining[player] <= 20 ? 'c4-clock-low' : ''
                          }`}>
                          {formatClock(remaining[player])}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* The board stands up: the opponent's store across the top, mine
              across the bottom, and the pits in two columns — mine on the
              left sown top to bottom, theirs on the right sown bottom to
              top, so the loop still runs the same counter-clockwise path.
              The two store totals sit in columns on either side of the
              board, so the page needs no scrolling on a phone. */}
          <div className="flex items-center justify-center gap-1.5">
            <div className="flex-1 min-w-0 text-center">
              <p className="text-xs font-semibold text-muted truncate">{me.display_name}</p>
              <p data-score-owner={myPlayer} className="text-2xl font-extrabold text-ink tabular-nums leading-none">{myScore}</p>
            </div>
            <div ref={boardRef} className={`relative shrink-0 w-full ${isZigzag ? 'max-w-60' : 'max-w-44'} mancala-board rounded-3xl p-2`}>
              <div ref={overlayRef} aria-hidden="true" className="absolute inset-0 pointer-events-none" />
              {isZigzag ? (
                // The zigzag board stands up too: four pit columns and exactly
                // two stores — the partner's bar on top, mine on the bottom.
                // Player two's board is turned, so on both phones a sow out of
                // the 1st and 3rd columns (yours) runs down its column into the
                // bottom bar; a sow out of the 2nd and 4th runs up into the
                // top bar. Each bar shows the sum of that store's two slots;
                // the hidden span carries the second slot's position so the
                // sow animation can fly into it.
                <div className="space-y-0.5">
                  <div
                    data-slot={storeSlotsOf(view.board, other(myPlayer), view.size)[0]}
                    aria-label={`${rivalName}'s store: ${storeSlotsOf(view.board, other(myPlayer), view.size).reduce((n, s) => n + view.board[s], 0)} seeds`}
                    className="relative min-h-10 rounded-2xl bg-mancala-hole shadow-inner px-2 py-1 flex items-center justify-center">
                    <span aria-hidden="true" data-slot={storeSlotsOf(view.board, other(myPlayer), view.size)[1]} className="absolute inset-0" />
                    <StoreSeeds count={storeSlotsOf(view.board, other(myPlayer), view.size).reduce((n, s) => n + view.board[s], 0)} />
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {zigzagColumnsFor(myPlayer).map((column) => {
                      // My columns run down into my store, theirs run up into theirs.
                      const downward = (column % 2 === 0) === (myPlayer === 0)
                      const base = column * (boardConfig.pits + 1)
                      return (
                        <div key={column} className="flex flex-col gap-1">
                          <span aria-hidden="true" className="text-center text-[10px] font-bold leading-none text-white">
                            {downward ? '↓' : '↑'}
                          </span>
                          {Array.from({ length: boardConfig.pits }, (_, row) => {
                            const slot = downward ? base + row : base + (boardConfig.pits - 1 - row)
                            const mine = myPits.includes(slot)
                            return (
                              <button
                                key={slot}
                                type="button"
                                disabled={!mine || !myTurn || view.board[slot] === 0}
                                data-slot={slot}
                                onClick={() => { void move(slot) }}
                                aria-label={mine
                                  ? `Your pit: ${view.board[slot]} seeds. Tap to sow ${view.board[slot]}.`
                                  : `${rivalName}'s pit: ${view.board[slot]} seeds`}
                                className={`relative aspect-square rounded-full bg-mancala-hole shadow-inner overflow-hidden flex items-center justify-center text-white font-bold tabular-nums disabled:cursor-default ${
                                  mine && myTurn && view.board[slot] > 0 ? 'mancala-ready' : ''
                                } ${view.status === 'playing' && view.last_move?.pit === slot ? 'mancala-last' : ''}`}>
                                <Seeds count={view.board[slot]} compact />
                              </button>
                            )
                          })}
                        </div>
                      )
                    })}
                  </div>
                  <div
                    data-slot={storeSlotsOf(view.board, myPlayer, view.size)[0]}
                    aria-label={`Your store: ${storeSlotsOf(view.board, myPlayer, view.size).reduce((n, s) => n + view.board[s], 0)} seeds`}
                    className="relative min-h-10 rounded-2xl bg-mancala-hole shadow-inner px-2 py-1 flex items-center justify-center">
                    <span aria-hidden="true" data-slot={storeSlotsOf(view.board, myPlayer, view.size)[1]} className="absolute inset-0" />
                    <StoreSeeds count={storeSlotsOf(view.board, myPlayer, view.size).reduce((n, s) => n + view.board[s], 0)} />
                  </div>
                </div>
              ) : (
                <div className="space-y-0.5">
                  <div
                    data-slot={opponentStoreOf(view.board, myPlayer, view.size)}
                    aria-label={`${rivalName}'s store: ${view.board[opponentStoreOf(view.board, myPlayer, view.size)]} seeds`}
                    className={`${isSuperBoard ? 'min-h-16' : 'min-h-14'} rounded-2xl bg-mancala-hole shadow-inner px-2 py-1.5 flex flex-col items-center justify-center text-white`}>
                    <StoreSeeds count={view.board[opponentStoreOf(view.board, myPlayer, view.size)]} />
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {Array.from({ length: boardConfig.pits }, (_, row) => {
                      const myPit = pitsOf(view.board, myPlayer, view.size)[row]
                      const theirPit = pitsOf(view.board, other(myPlayer), view.size)[boardConfig.pits - 1 - row]
                      return (
                        <Fragment key={row}>
                          <button
                            type="button"
                            disabled={!myTurn || view.board[myPit] === 0}
                            data-slot={myPit}
                            onClick={() => { void move(myPit) }}
                            aria-label={`Your pit: ${view.board[myPit]} seeds. Tap to sow ${view.board[myPit]}.`}
                            className={`relative aspect-[7/5] rounded-full bg-mancala-hole shadow-inner overflow-hidden flex items-center justify-center text-white font-bold tabular-nums disabled:cursor-default ${
                              myTurn && view.board[myPit] > 0 ? 'mancala-ready' : ''
                            } ${view.status === 'playing' && view.last_move?.pit === myPit ? 'mancala-last' : ''}`}>
                            <Seeds count={view.board[myPit]} />
                          </button>
                          <button
                            type="button"
                            disabled
                            data-slot={theirPit}
                            aria-label={`${rivalName}'s pit: ${view.board[theirPit]} seeds`}
                            className={`relative aspect-[7/5] rounded-full bg-mancala-hole shadow-inner overflow-hidden flex items-center justify-center text-white/90 font-bold tabular-nums cursor-default ${
                              view.status === 'playing' && view.last_move?.pit === theirPit ? 'mancala-last' : ''
                            }`}>
                            <Seeds count={view.board[theirPit]} />
                          </button>
                        </Fragment>
                      )
                    })}
                  </div>
                  <div
                    data-slot={storeOf(view.board, myPlayer, view.size)}
                    aria-label={`Your store: ${view.board[storeOf(view.board, myPlayer, view.size)]} seeds`}
                    className={`${isSuperBoard ? 'min-h-16' : 'min-h-14'} rounded-2xl bg-mancala-hole shadow-inner px-2 py-1.5 flex flex-col items-center justify-center text-white`}>
                    <StoreSeeds count={view.board[storeOf(view.board, myPlayer, view.size)]} />
                  </div>
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0 text-center">
              <p className="text-xs font-semibold text-muted truncate">{rivalName}</p>
              <p data-score-owner={other(myPlayer)} className="text-2xl font-extrabold text-ink tabular-nums leading-none">{theirScore}</p>
            </div>
          </div>

          <div className="text-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => { void newGame() }}
              className="px-6 py-1.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
              {view.status === 'playing' ? 'New game' : 'Play again'}
            </button>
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
                  value={view.size}
                  sizes={MANCALA_SIZES}
                  onPick={(size) => {
                    pickBoardSize(size)
                    // Like the clock, the size can only change before the
                    // first seed: the new empty board is saved for both phones.
                    if (boardPristine) {
                      const next: MancalaGame = { ...game, board: emptyMancalaBoard(size), updated_at: new Date().toISOString() }
                      // Zigzag boards share the classic slot counts, so the
                      // layout travels on the row; classic games clear the
                      // column again (an upsert only touches the columns it
                      // sends) and read the board's own length. The column
                      // is only written once a row already carries it, so
                      // classic play still works before the migration.
                      if (isZigzagSize(size)) next.board_size = size
                      else if (game.board_size != null) next.board_size = null
                      void persist(next, 'Could not change the board size. Try again.', game)
                    }
                  }}
                  disabled={busy || !boardPristine}
                  hint={boardPristine
                    ? 'Zigzag is four columns of 6 pits (8 on super) — you own the 1st and 3rd, and your store is the bottom bar, your partner\'s the top. The size locks in with the first move.'
                    : 'The board size is locked once the first move is sown.'}
                />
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
                        disabled={busy || !boardPristine}
                        aria-pressed={picked}
                        onClick={() => { void setTimer(minutes) }}
                        className={`px-2 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${picked ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                        {minutes === null ? 'Off' : `${minutes} min`}
                      </button>
                    )
                  })}
                </div>
                <p className="text-xs text-muted">
                  {boardPristine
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
              headline={view.status === 'timeout' ? statusText ?? undefined : undefined}
              detail={tallyLine(me.display_name, mySeriesWins, theirSeriesWins, rivalName)}
              timedOut={view.status === 'timeout'}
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
