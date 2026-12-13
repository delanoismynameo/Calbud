import { Fragment, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { queryClient } from '../lib/queryClient'
import { supabase } from '../lib/supabase'
import { getPushStatus, subscribeToPush } from '../lib/notifications'
import { applyMancalaMove, emptyMancalaBoard, MANCALA_SLOTS, mancalaScores, mancalaSowPath, other, PITS_PER_SIDE, pitsOf, sideEmpty, storeOf, opponentStoreOf, type MancalaBoard, type MancalaStatus, type MoveOutcome, type Player } from './mancalaRules'
import { computerPit } from './mancalaComputer'
import { shouldBuzz } from './connect4'
import { saveMancalaGame, type MancalaGame } from './mancalaApi'
import { emptyTracker, ingest, replayLanded, type QueuedReplay, type ReplayTracker } from './remoteSow'
import { notifyTurnPush } from './connect4Api'
import { useMancalaGame } from './useMancalaGame'
import { isC4SoundEnabled, setC4SoundEnabled, playTurnChime, unlockAudio } from './c4Sound'
import { gameOutcome } from './gameOutcome'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'
import GameResult from './GameResult'

// Mancala (Kalah) against the other person in your household, sharing one row
// in Supabase like Connect Four, with the same turn cues: vibrate on Android,
// pulse the status pill, chime if the sound opt-in is on, and a web push when
// the app is closed (same connect4_push opt-in and edge function).

// The two ways to play: with the household partner on the shared Supabase
// row, or against the computer on this device only. The computer game never
// touches the shared row, so it can run while a household game is active and
// its wins never count toward the tallies.
type Mode = 'partner' | 'computer'

const MODE_KEY = 'calbud-mancala-mode'
const localKey = (householdId: string) => `calbud-mancala-local-${householdId}`

// This device's game against the computer, kept in localStorage.
interface LocalMancala {
  board: MancalaBoard
  turn: Player
  status: MancalaStatus
  winner: Player | null
  startedBy: Player
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
}

// What the board draws: the shared household game, or the local computer game.
interface MancalaView {
  board: MancalaBoard
  turn: Player
  status: MancalaStatus
  winner: Player | null
  wins_one: number
  wins_two: number
}

const isMode = (value: unknown): value is Mode => value === 'partner' || value === 'computer'

const isBoard = (value: unknown): value is MancalaBoard =>
  Array.isArray(value) &&
  value.length === MANCALA_SLOTS &&
  value.every((n) => Number.isInteger(n) && n >= 0 && n <= 48)

const isLocalMancala = (value: unknown): value is LocalMancala =>
  isRecord(value) &&
  isBoard(value.board) &&
  (value.turn === 0 || value.turn === 1) &&
  (value.status === 'playing' || value.status === 'finished') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number')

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

function Seeds({ count }: { count: number }) {
  if (count === 0) return null
  const size = seedSize(count)
  return (
    <span aria-hidden="true" className="flex flex-wrap content-center items-center justify-center w-full h-full p-[10%]" style={{ gap: SEED_GROUP_GAP }}>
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
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showAlerts, setShowAlerts] = useState(false)
  // Partner game or the local computer game; remembered across reloads.
  const [mode, setMode] = useState<Mode>(() => loadLocalGame(MODE_KEY, isMode) ?? 'partner')
  // The computer game lives on this device only, in localStorage.
  const [local, setLocal] = useState<LocalMancala | null>(() => loadLocalGame(localKey(householdId), isLocalMancala))
  // Drives the one-shot pulse on the status pill when the turn passes to you.
  const [pulsing, setPulsing] = useState(false)
  // The device's turn-chime opt-in, read from localStorage on mount.
  const [soundOn, setSoundOn] = useState(() => isC4SoundEnabled())
  // Push notifications: the opt-in flag lives on the profile (shared with
  // Connect Four); these two track an in-flight write and explain a failure.
  const [pushBusy, setPushBusy] = useState(false)
  const [pushNote, setPushNote] = useState<string | null>(null)
  const pushEnabled = !!me.connect4_push

  const myPlayer: Player = mode === 'computer' ? 0 : game ? (game.player_one === me.id ? 0 : 1) : 0
  // What the board shows: the shared household game, or this device's game
  // against the computer.
  const view: MancalaView | null = mode === 'computer'
    ? local && {
        board: local.board,
        turn: local.turn,
        status: local.status,
        winner: local.winner,
        wins_one: local.wins[0],
        wins_two: local.wins[1],
      }
    : game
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

  // Animate the seeds of one move travelling around the board the way they
  // are sown by hand: one marble at a time, each hopping from the previous
  // slot to the next and landing before the next one leaves. When the move
  // empties the mover's side, the leftover seeds are gathered into the store.
  const animateMove = async (board: MancalaBoard, pit: number, player: Player): Promise<void> => {
    const path = mancalaSowPath(board, pit, player)
    const origin = slotCenter(pit)
    if (!path || !origin || !boardRef.current) return
    let from = origin
    for (const slot of path.slots) {
      const to = slotCenter(slot)
      if (!to) continue
      await flySeed(from, to, 0)
      pulseSlot(slot, 0)
      from = to
    }
    if (sideEmpty(path.afterSow, player)) {
      // The sweep: the leftover seeds are gathered into the store together.
      const store = slotCenter(storeOf(player))
      if (store) {
        const flights: Promise<void>[] = []
        let extra = 0
        for (const i of pitsOf(player)) {
          for (let n = 0; n < path.afterSow[i]; n += 1) {
            const src = slotCenter(i)
            if (src) flights.push(flySeed(src, store, extra * 30))
            extra += 1
          }
        }
        await Promise.all(flights)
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

  // Fly one replayed move, then land it: catch up to the board it produced
  // and replay a queued extra turn when remoteSow hands one back.
  const startReplay = (replay: QueuedReplay) => {
    replayRunning.current = true
    setBusy(true)
    setHeldGame(replay.base)
    void animateMove(replay.base.board, replay.pit, replay.player).finally(() => {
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
      setHeldGame(null)
      return
    }
    if (!g) {
      trackerRef.current = emptyTracker()
      setHeldGame(null)
      return
    }
    const canAnimate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const { tracker, step } = ingest(trackerRef.current, g, myPlayer, replayRunning.current, canAnimate)
    trackerRef.current = tracker
    if (step.kind === 'show') {
      setHeldGame(null)
      return
    }
    if (step.kind === 'queued') return
    startReplay(step)
  }, [sharedGame, myPlayer, mode])

  const statusText = !view
    ? null
    : view.status === 'finished'
      ? view.winner === myPlayer
        ? 'You win!'
        : view.winner === null
          ? "It's a draw!"
          : `${rivalName} wins!`
      : view.turn === myPlayer
        ? 'Your turn'
        : mode === 'computer'
          ? 'Computer is moving…'
          : `${rivalName}'s turn`

  // The score columns beside the board show both stores' totals.
  const scores: [number, number] = view ? mancalaScores(view.board) : [0, 0]
  const myScore = myPlayer === 0 ? scores[0] : scores[1]
  const theirScore = myPlayer === 0 ? scores[1] : scores[0]

  // The shared end-of-game screen: shows whenever the game is over, with
  // the final store totals on the card.
  const outcome = view ? gameOutcome(view.status !== 'playing', view.winner, myPlayer) : null

  // Cue when the turn passes to this phone: vibrate (Android), pulse the
  // status pill (every device) and chime if the sound opt-in is on. No cue on
  // the first load — only when the turn actually changes hands. While the
  // opponent's move animation is flying the cue waits, so the pulse lands
  // when the board swaps in rather than before the seeds have moved.
  const prevTurn = useRef<Player | null>(null)
  useEffect(() => {
    if (replayRunning.current) return
    const turn = view?.turn ?? null
    if (view && view.status === 'playing' && view.turn === myPlayer && shouldBuzz(prevTurn.current, turn)) {
      navigator.vibrate?.(80)
      setPulsing(true)
      if (isC4SoundEnabled()) playTurnChime()
    }
    prevTurn.current = turn
  }, [view, myPlayer])

  // Show the new state right away; realtime keeps the other phone in step.
  const showGame = (next: MancalaGame) => {
    queryClient.setQueryData(['mancala', householdId], next)
  }

  // Saves the shared row. The return value says whether the save landed, so
  // callers that depend on it (the turn nudge) can react only on success.
  const persist = async (next: MancalaGame, failMessage: string): Promise<boolean> => {
    setBusy(true)
    setSaveError(null)
    try {
      await saveMancalaGame(next)
      showGame(next)
      return true
    } catch {
      setSaveError(failMessage)
      return false
    } finally {
      setBusy(false)
    }
  }

  // This device's game against the computer: apply one move and remember it,
  // so it survives a reload. Nothing here touches the shared row.
  const setLocalOutcome = (outcome: MoveOutcome) => {
    setLocal((prev) => {
      if (!prev) return prev
      const next: LocalMancala = {
        ...prev,
        board: outcome.board,
        turn: outcome.nextTurn,
        status: outcome.status,
        winner: outcome.winner,
        wins: [
          prev.wins[0] + (outcome.winner === 0 ? 1 : 0),
          prev.wins[1] + (outcome.winner === 1 ? 1 : 0),
        ],
      }
      saveLocalGame(localKey(householdId), next)
      return next
    })
  }

  const startLocalGame = () => {
    const next: LocalMancala = {
      board: emptyMancalaBoard(),
      turn: 0,
      status: 'playing',
      winner: null,
      startedBy: 0,
      wins: [0, 0],
    }
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  const switchMode = (next: Mode) => {
    setMode(next)
    // The Alerts panel belongs to the partner game.
    setShowAlerts(false)
    saveLocalGame(MODE_KEY, next)
  }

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
  }, [mode, local])

  const runComputerMove = async () => {
    if (!local) return
    const pit = computerPit(local.board, 1)
    if (pit === null) return
    setBusy(true)
    try {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await animateMove(local.board, pit, 1)
      }
      const outcome = applyMancalaMove(local.board, pit, 1)
      if (outcome) setLocalOutcome(outcome)
    } finally {
      setBusy(false)
    }
  }

  const startGame = async () => {
    const next: MancalaGame = {
      household_id: householdId,
      player_one: me.id,
      board: emptyMancalaBoard(),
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

  const move = async (pit: number) => {
    if (!view || !myTurn) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    const outcome = applyMancalaMove(view.board, pit, myPlayer)
    if (!outcome) return
    // Fly the seeds around the board first (unless the user prefers reduced
    // motion), then save the move once the last seed has landed.
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setBusy(true)
      try {
        await animateMove(view.board, pit, myPlayer)
      } finally {
        setBusy(false)
      }
    }
    if (mode === 'computer') {
      setLocalOutcome(outcome)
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
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not make that move. Try again.')
    // The move hands the turn over unless the game just ended: nudge their phone.
    if (saved && next.status === 'playing') void notifyTurnPush(householdId, session?.access_token, 'mancala')
  }

  const newGame = async () => {
    if (busy) return
    if (mode === 'computer') {
      if (!local) return
      // The next game starts with the other side, so neither starts twice.
      const nextStarter = other(local.startedBy)
      const next: LocalMancala = {
        board: emptyMancalaBoard(),
        turn: nextStarter,
        status: 'playing',
        winner: null,
        startedBy: nextStarter,
        wins: local.wins,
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
      board: emptyMancalaBoard(),
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      // A reset clears the recorded move: there is nothing to replay.
      last_move: null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.')
    // Whoever starts the new game gets the nudge; the edge function decides.
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'mancala')
  }

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    setC4SoundEnabled(next)
  }

  // Turn push notifications on or off. Same opt-in flag and edge function as
  // Connect Four (the game parameter picks the table and the title): opting
  // in first subscribes the device (which may ask for permission); turning it
  // off keeps the subscription, which meal reminders still use.
  const togglePush = async () => {
    if (pushBusy) return
    const target = !pushEnabled
    setPushBusy(true)
    setPushNote(null)
    try {
      if (target) {
        const endpoint = await subscribeToPush(me.id).catch(() => null)
        if (!endpoint) {
          const status = await getPushStatus().catch(() => 'unsupported' as const)
          setPushNote(
            status === 'denied'
              ? 'Notifications are blocked. Allow them in your browser settings.'
              : "This device can't send notifications. On iPhone, add the app to your Home Screen (iOS 16.4 or newer).",
          )
          return
        }
      }
      const { error } = await supabase
        .from('profiles')
        .update({ connect4_push: target })
        .eq('id', me.id)
      if (error) throw error
      await queryClient.invalidateQueries({ queryKey: ['household-data'] })
    } catch {
      setPushNote('Could not save the notification setting. Try again.')
    } finally {
      setPushBusy(false)
    }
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
        {mode === 'partner' && game && (
          <button
            type="button"
            onClick={() => { setShowAlerts(!showAlerts) }}
            aria-expanded={showAlerts}
            className="px-3 py-1.5 bg-card border border-line rounded-xl text-sm font-bold text-ink shadow-card">
            Alerts
          </button>
        )}
        <button
          type="button"
          onClick={() => { switchMode(mode === 'partner' ? 'computer' : 'partner') }}
          className="px-3 py-1.5 bg-card border border-line rounded-xl text-sm font-bold text-ink shadow-card">
          {mode === 'partner' ? 'vs Computer' : 'With partner'}
        </button>
        <h1 className="ml-auto text-2xl font-extrabold text-ink">Mancala</h1>
      </div>
      {(error || saveError) && <p className="text-center text-danger">{error ?? saveError}</p>}

      {!view ? (
        <div className="text-center space-y-3 pt-2">
          {mode === 'computer' ? (
            <>
              <p className="text-muted">A quick game against the computer. Wins here stay on this device and never count toward the household tallies.</p>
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
                    <span
                      className={`inline-flex items-center bg-game-accent text-white font-bold text-xs rounded-full px-3 py-1.5 ${pulsing ? 'c4-turn-pulse' : ''}`}
                      onAnimationEnd={(event) => { if (event.target === event.currentTarget) setPulsing(false) }}
                    >
                      {statusText}
                    </span>
                  )}
                  <div className={`bg-card rounded-2xl shadow-card p-1.5 ${active ? 'ring-2 ring-c4-gold' : ''}`}>
                    <p className="text-sm font-bold text-ink truncate">{name}</p>
                    <p className="text-lg font-extrabold text-ink leading-none">
                      {wins} <span className="text-xs font-semibold text-muted">wins</span>
                    </p>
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
              <p className="text-2xl font-extrabold text-ink tabular-nums leading-none">{myScore}</p>
            </div>
            <div ref={boardRef} className="relative shrink-0 w-full max-w-44 mancala-board rounded-3xl p-2">
              <div ref={overlayRef} aria-hidden="true" className="absolute inset-0 pointer-events-none" />
              <div className="space-y-0.5">
                <div
                  data-slot={opponentStoreOf(myPlayer)}
                  aria-label={`${rivalName}'s store: ${view.board[opponentStoreOf(myPlayer)]} seeds`}
                  className="min-h-14 rounded-2xl bg-mancala-hole shadow-inner px-2 py-1.5 flex flex-col items-center justify-center text-white">
                  <StoreSeeds count={view.board[opponentStoreOf(myPlayer)]} />
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {Array.from({ length: PITS_PER_SIDE }, (_, row) => {
                    const myPit = pitsOf(myPlayer)[row]
                    const theirPit = pitsOf(other(myPlayer))[PITS_PER_SIDE - 1 - row]
                    return (
                      <Fragment key={row}>
                        <button
                          type="button"
                          disabled={!myTurn || view.board[myPit] === 0}
                          data-slot={myPit}
                          onClick={() => { void move(myPit) }}
                          aria-label={`Your pit: ${view.board[myPit]} seeds. Tap to sow ${view.board[myPit]}.`}
                          className="aspect-[7/5] rounded-full bg-mancala-hole shadow-inner overflow-hidden flex items-center justify-center text-white font-bold tabular-nums disabled:cursor-default">
                          <Seeds count={view.board[myPit]} />
                        </button>
                        <button
                          type="button"
                          disabled
                          data-slot={theirPit}
                          aria-label={`${rivalName}'s pit: ${view.board[theirPit]} seeds`}
                          className="aspect-[7/5] rounded-full bg-mancala-hole shadow-inner overflow-hidden flex items-center justify-center text-white/90 font-bold tabular-nums cursor-default">
                          <Seeds count={view.board[theirPit]} />
                        </button>
                      </Fragment>
                    )
                  })}
                </div>
                <div
                  data-slot={storeOf(myPlayer)}
                  aria-label={`Your store: ${view.board[storeOf(myPlayer)]} seeds`}
                  className="min-h-14 rounded-2xl bg-mancala-hole shadow-inner px-2 py-1.5 flex flex-col items-center justify-center text-white">
                  <StoreSeeds count={view.board[storeOf(myPlayer)]} />
                </div>
              </div>
            </div>
            <div className="flex-1 min-w-0 text-center">
              <p className="text-xs font-semibold text-muted truncate">{rivalName}</p>
              <p className="text-2xl font-extrabold text-ink tabular-nums leading-none">{theirScore}</p>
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
          </div>

          {showAlerts && (
            <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-3">
              <p className="text-sm font-semibold text-ink">Turn alerts</p>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-ink">Sound on your turn</p>
                  <p className="text-xs text-muted">A soft chime. Off by default.</p>
                </div>
                <button
                  type="button"
                  aria-pressed={soundOn}
                  onClick={toggleSound}
                  className={`shrink-0 px-4 py-1.5 rounded-xl border text-sm font-bold shadow-card ${soundOn ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                  {soundOn ? 'On' : 'Off'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-ink">Notifications when the app is closed</p>
                  <p className="text-xs text-muted">On iPhone: iOS 16.4 or newer, with the app added to your Home Screen.</p>
                </div>
                <button
                  type="button"
                  disabled={pushBusy}
                  aria-pressed={pushEnabled}
                  onClick={() => { void togglePush() }}
                  className={`shrink-0 px-4 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${pushEnabled ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                  {pushEnabled ? 'On' : 'Off'}
                </button>
              </div>
              {pushNote && <p className="text-xs text-danger">{pushNote}</p>}
            </div>
          )}

          {outcome && (
            <GameResult
              outcome={outcome}
              partnerName={rivalName}
              detail={`${me.display_name} ${myScore} – ${theirScore} ${rivalName}`}
              onPlayAgain={() => { void newGame() }}
              busy={busy}
            />
          )}
        </>
      )}
    </div>
  )
}