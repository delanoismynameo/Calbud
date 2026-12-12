import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { queryClient } from '../lib/queryClient'
import { supabase } from '../lib/supabase'
import { getPushStatus, subscribeToPush } from '../lib/notifications'
import { applyMove, C4_PALETTE, COLS, defaultGameColors, discGradient, emptyBoard, formatClock, other, ROWS, shouldBuzz, timerRemaining, type Board, type DiscColors, type GameTimer, type Player } from './connect4'
import { notifyTurnPush, saveConnect4Game, type Connect4Game } from './connect4Api'
import { useConnect4Game } from './useConnect4Game'
import { isC4SoundEnabled, setC4SoundEnabled, playTurnChime, unlockAudio } from './c4Sound'
import { gameOutcome } from './gameOutcome'
import GameResult from './GameResult'

// Connect Four against the other person in your household. Both phones share
// one row in Supabase, so every drop shows up on the other device right away.

// Disc style plus the CSS variable that tells the drop animation where to
// start (see .c4-drop in index.css).
type DiscStyle = CSSProperties & Record<'--drop-from', string>

// Clock lengths offered for a timed game; null is "no clock".
const TIMER_OPTIONS: (number | null)[] = [null, 3, 5, 10]

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function ConnectFour({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useConnect4Game(householdId)
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showColors, setShowColors] = useState(false)
  const [showTimer, setShowTimer] = useState(false)
  const [showAlerts, setShowAlerts] = useState(false)
  // Drives the one-shot pulse on the status pill when the turn passes to you.
  const [pulsing, setPulsing] = useState(false)
  // The device's turn-chime opt-in, read from localStorage on mount.
  const [soundOn, setSoundOn] = useState(() => isC4SoundEnabled())
  // Push notifications: the opt-in flag lives on the profile; these two track
  // an in-flight write and explain a failed opt-in.
  const [pushBusy, setPushBusy] = useState(false)
  const [pushNote, setPushNote] = useState<string | null>(null)
  const pushEnabled = !!me.connect4_push
  // Ticks once a second so the clocks count down between saves.
  const [nowMs, setNowMs] = useState(() => Date.now())

  const myPlayer: Player = game ? (game.player_one === me.id ? 0 : 1) : 0
  const myTurn = !!game && game.status === 'playing' && game.turn === myPlayer && !busy

  const statusText = !game
    ? null
    : game.status === 'won'
      ? game.winner === myPlayer ? 'You win!' : `${partner.display_name} wins!`
      : game.status === 'draw'
        ? "It's a draw!"
        : game.status === 'timeout'
          ? game.winner === myPlayer
            ? `You win — ${partner.display_name} ran out of time!`
            : `${partner.display_name} wins — you ran out of time!`
          : game.turn === myPlayer
            ? 'Your turn'
            : `${partner.display_name}'s turn`

  // The shared end-of-game screen: shows whenever the game is over. A
  // timeout keeps its "ran out of time" reason as the headline.
  const outcome = game ? gameOutcome(game.status !== 'playing', game.winner, myPlayer) : null
  // The series tally for the card, mapped to this player.
  const mySeriesWins = game ? (myPlayer === 0 ? game.wins_one : game.wins_two) : 0
  const theirSeriesWins = game ? (game.wins_one + game.wins_two) - mySeriesWins : 0

  // Seconds left on both clocks, or null when the game has no timer.
  const remaining = game?.timer ? timerRemaining(game.timer, game.turn, game.status, nowMs) : null

  // The clock can only be chosen at the start of a match: before the first
  // disc lands. Changing it mid-game would reset both clocks.
  const boardEmpty = game ? game.cells.every((cell) => cell === null) : true

  // Disc colors: a color picked in the game wins; otherwise the two people's
  // Calbud colors, or red/blue when those are too similar to tell apart.
  const [calbudA, calbudB] = defaultGameColors(me.color, partner.color)
  const discColor = (player: Player): string => {
    const picked = game?.colors?.[player]
    return picked ?? (player === 0 ? calbudA : calbudB)
  }

  // Cells that just got a disc, so they can animate dropping in. The previous
  // board is kept in a ref: first load shows no animation, only changes do.
  const prevCells = useRef<Board | null>(null)
  const dropping = useMemo(() => {
    const set = new Set<number>()
    if (prevCells.current && game) {
      for (let i = 0; i < game.cells.length; i++) {
        if (game.cells[i] !== null && prevCells.current[i] === null) set.add(i)
      }
    }
    return set
  }, [game?.cells])
  useEffect(() => {
    prevCells.current = game ? [...game.cells] : null
  }, [game?.cells])

  // Cue when the turn passes to this phone: vibrate (Android), pulse the
  // status pill (every device) and chime if the sound opt-in is on. No cue on
  // the first load — only when the turn actually changes hands.
  const prevTurn = useRef<Player | null>(null)
  useEffect(() => {
    const turn = game?.turn ?? null
    if (game && game.status === 'playing' && game.turn === myPlayer && shouldBuzz(prevTurn.current, turn)) {
      navigator.vibrate?.(80)
      setPulsing(true)
      if (isC4SoundEnabled()) playTurnChime()
    }
    prevTurn.current = turn
  }, [game, myPlayer])

  // Keep the clocks ticking while a timed game is in progress.
  useEffect(() => {
    if (!game || game.status !== 'playing' || !game.timer) return
    const id = window.setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => window.clearInterval(id)
  }, [game?.status, game?.timer])

  // Show the new state right away; realtime keeps the other phone in step.
  const showGame = (next: Connect4Game) => {
    queryClient.setQueryData(['connect4', householdId], next)
  }

  // Saves the shared row. The return value says whether the save landed, so
  // callers that depend on it (the turn nudge) can react only on success.
  const persist = async (next: Connect4Game, failMessage: string): Promise<boolean> => {
    setBusy(true)
    setSaveError(null)
    try {
      await saveConnect4Game(next)
      showGame(next)
      return true
    } catch {
      setSaveError(failMessage)
      return false
    } finally {
      setBusy(false)
    }
  }

  const startGame = async () => {
    const next: Connect4Game = {
      household_id: householdId,
      player_one: me.id,
      cells: emptyBoard(),
      started_by: 0,
      turn: 0,
      status: 'playing',
      winner: null,
      win_line: null,
      wins_one: 0,
      wins_two: 0,
      colors: {},
      timer: null,
      updated_at: new Date().toISOString(),
    }
    await persist(next, 'Could not start the game. Try again.')
  }

  const drop = async (col: number) => {
    if (!game || !myTurn) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    const outcome = applyMove(game.cells, col, myPlayer)
    if (!outcome) return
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
    const saved = await persist(next, 'Could not make that move. Try again.')
    // The move hands the turn over unless the game just ended: nudge their phone.
    if (saved && next.status === 'playing') void notifyTurnPush(householdId, session?.access_token)
  }

  const newGame = async () => {
    if (!game || busy) return
    // The next game starts with the other player, so neither has first move twice.
    const nextStarter = other(game.started_by)
    const next: Connect4Game = {
      ...game,
      cells: emptyBoard(),
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
      win_line: null,
      // A new game starts both clocks fresh.
      timer: game.timer
        ? { seconds: game.timer.seconds, times: [game.timer.seconds, game.timer.seconds], last: new Date().toISOString() }
        : null,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.')
    // Whoever starts the new game gets the nudge; the edge function decides.
    if (saved) void notifyTurnPush(householdId, session?.access_token)
  }

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    setC4SoundEnabled(next)
  }

  // Turn push notifications on or off. Opting in first subscribes the device
  // (which may ask for permission); the flag on the profile is what the edge
  // function checks before sending a "your turn" notification. Turning it off
  // keeps the subscription, which meal reminders still use.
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

  const setTimer = async (minutes: number | null) => {
    // Only at the start of a match: changing the clock mid-game resets it.
    if (!game || busy || !boardEmpty) return
    const timer: GameTimer | null = minutes === null
      ? null
      : { seconds: minutes * 60, times: [minutes * 60, minutes * 60], last: new Date().toISOString() }
    await persist({ ...game, timer, updated_at: new Date().toISOString() }, 'Could not change the clock. Try again.')
  }

  // A clock that hits zero ends the game: the side to move loses on time.
  useEffect(() => {
    if (!game || busy || game.status !== 'playing' || !game.timer) return
    const left = timerRemaining(game.timer, game.turn, game.status, nowMs)[game.turn]
    if (left > 0) return
    const times: [number, number] = [game.timer.times[0], game.timer.times[1]]
    times[game.turn] = 0
    void persist(
      {
        ...game,
        status: 'timeout',
        winner: other(game.turn),
        timer: { ...game.timer, times, last: new Date().toISOString() },
        updated_at: new Date().toISOString(),
      },
      'Could not record the timeout. Try again.',
    )
  }, [game, busy, nowMs])

  const pickColor = async (player: Player, color: string) => {
    if (!game || busy) return
    const colors: DiscColors = { ...game.colors, [player]: color }
    await persist({ ...game, colors, updated_at: new Date().toISOString() }, 'Could not change the color. Try again.')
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
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          {backButton}
          <h1 className="flex-1 text-center text-2xl font-extrabold text-ink">Connect Four</h1>
        </div>
        {game && (
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => { setShowColors(!showColors) }}
              aria-expanded={showColors}
              className="px-3 py-1.5 bg-card border border-line rounded-xl text-sm font-bold text-ink shadow-card">
              Colors
            </button>
            <button
              type="button"
              onClick={() => { setShowTimer(!showTimer) }}
              aria-expanded={showTimer}
              className="px-3 py-1.5 bg-card border border-line rounded-xl text-sm font-bold text-ink shadow-card">
              Timer
            </button>
            <button
              type="button"
              onClick={() => { setShowAlerts(!showAlerts) }}
              aria-expanded={showAlerts}
              className="px-3 py-1.5 bg-card border border-line rounded-xl text-sm font-bold text-ink shadow-card">
              Alerts
            </button>
          </div>
        )}
      </div>
      {(error || saveError) && <p className="text-center text-danger">{error ?? saveError}</p>}

      {!game ? (
        <div className="text-center space-y-3 pt-2">
          <p className="text-muted">Play Connect Four with {partner.display_name}. Every drop syncs to their phone right away.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => { void startGame() }}
            className="px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            Start game
          </button>
        </div>
      ) : (
        <>
          <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {([myPlayer, other(myPlayer)] as Player[]).map((player, idx) => {
              const wins = player === 0 ? game.wins_one : game.wins_two
              const name = player === myPlayer ? me.display_name : partner.display_name
              const color = discColor(player)
              const gradient = discGradient(color)
              const active = game.status === 'playing' && game.turn === player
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
                      <p className="text-sm font-bold text-ink truncate">{name}</p>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-lg font-extrabold text-ink leading-none">
                          {wins} <span className="text-xs font-semibold text-muted">wins</span>
                        </p>
                        {remaining && (
                          <p className={`text-sm font-extrabold tabular-nums ${active ? 'text-ink' : 'text-muted'}`}>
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
              onAnimationEnd={(event) => { if (event.target === event.currentTarget) setPulsing(false) }}
            >
              {game.status === 'playing' && (
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full ring-1 ring-white/70"
                  style={{ backgroundColor: discColor(game.turn) }}
                />
              )}
              {statusText}
            </span>
          </div>

          <div className="max-w-sm mx-auto c4-board rounded-3xl p-2.5">
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: ROWS * COLS }, (_, i) => {
                const col = i % COLS
                const row = Math.floor(i / COLS)
                const cell = game.cells[i]
                const inWinLine = game.win_line?.includes(i) ?? false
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
                    disabled={!myTurn}
                    onClick={() => { void drop(col) }}
                    aria-label={`Drop a disc in column ${col + 1}`}
                    className="aspect-square rounded-full bg-c4-hole shadow-inner flex items-center justify-center disabled:cursor-default">
                    {cell !== null && color !== null && (
                      <span
                        className={`w-full h-full rounded-full c4-disc ${inWinLine ? 'c4-win' : ''} ${dropping.has(i) ? 'c4-drop' : ''}`}
                        style={discStyle}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="text-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => { void newGame() }}
              className="px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
              {game.status === 'playing' ? 'New game' : 'Play again'}
            </button>
          </div>

          {showColors && (
            <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-2">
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
          )}

          {showTimer && (
            <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-2">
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
          )}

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

          {game && outcome && (
            <GameResult
              outcome={outcome}
              partnerName={partner.display_name}
              headline={game.status === 'timeout' ? statusText ?? undefined : undefined}
              detail={`${me.display_name} ${mySeriesWins} – ${theirSeriesWins} ${partner.display_name}`}
              onPlayAgain={() => { void newGame() }}
              busy={busy}
            />
          )}
        </>
      )}
    </div>
  )
}