import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { queryClient } from '../lib/queryClient'
import { supabase } from '../lib/supabase'
import { getPushStatus, subscribeToPush } from '../lib/notifications'
import { applyMancalaMove, emptyMancalaBoard, mancalaScores, other, pitsOf, storeOf, opponentStoreOf, type Player } from './mancalaRules'
import { shouldBuzz } from './connect4'
import { saveMancalaGame, type MancalaGame } from './mancalaApi'
import { notifyTurnPush } from './connect4Api'
import { useMancalaGame } from './useMancalaGame'
import { isC4SoundEnabled, setC4SoundEnabled, playTurnChime, unlockAudio } from './c4Sound'

// Mancala (Kalah) against the other person in your household, sharing one row
// in Supabase like Connect Four, with the same turn cues: vibrate on Android,
// pulse the status pill, chime if the sound opt-in is on, and a web push when
// the app is closed (same connect4_push opt-in and edge function).

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

// The pits hold real seeds: glossy gold marbles, like the game on the table.
// Small counts get big marbles; past a dozen the pile turns back into a
// number, because counting individual marbles stops being possible.
const SEED_SHOWN_MAX = 12

const seedSize = (count: number) => (count <= 4 ? 11 : count <= 9 ? 8 : 6)

function Seeds({ count }: { count: number }) {
  if (count === 0) return null
  if (count > SEED_SHOWN_MAX) {
    return <span className="text-white font-bold tabular-nums">{count}</span>
  }
  const size = seedSize(count)
  return (
    <span aria-hidden="true" className="flex flex-wrap content-center items-center justify-center gap-0.5 w-full h-full p-[14%]">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="mancala-seed" style={{ width: size, height: size }} />
      ))}
    </span>
  )
}

export default function Mancala({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useMancalaGame(householdId)
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showAlerts, setShowAlerts] = useState(false)
  // Drives the one-shot pulse on the status pill when the turn passes to you.
  const [pulsing, setPulsing] = useState(false)
  // The device's turn-chime opt-in, read from localStorage on mount.
  const [soundOn, setSoundOn] = useState(() => isC4SoundEnabled())
  // Push notifications: the opt-in flag lives on the profile (shared with
  // Connect Four); these two track an in-flight write and explain a failure.
  const [pushBusy, setPushBusy] = useState(false)
  const [pushNote, setPushNote] = useState<string | null>(null)
  const pushEnabled = !!me.connect4_push

  const myPlayer: Player = game ? (game.player_one === me.id ? 0 : 1) : 0
  const myTurn = !!game && game.status === 'playing' && game.turn === myPlayer && !busy

  const statusText = !game
    ? null
    : game.status === 'finished'
      ? game.winner === myPlayer
        ? 'You win!'
        : game.winner === null
          ? "It's a draw!"
          : `${partner.display_name} wins!`
      : game.turn === myPlayer
        ? 'Your turn'
        : `${partner.display_name}'s turn`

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
      updated_at: new Date().toISOString(),
    }
    await persist(next, 'Could not start the game. Try again.')
  }

  const move = async (pit: number) => {
    if (!game || !myTurn) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    const outcome = applyMancalaMove(game.board, pit, myPlayer)
    if (!outcome) return
    const winner = outcome.winner
    const next: MancalaGame = {
      ...game,
      board: outcome.board,
      turn: outcome.nextTurn,
      status: outcome.status,
      winner,
      wins_one: game.wins_one + (winner === 0 ? 1 : 0),
      wins_two: game.wins_two + (winner === 1 ? 1 : 0),
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not make that move. Try again.')
    // The move hands the turn over unless the game just ended: nudge their phone.
    if (saved && next.status === 'playing') void notifyTurnPush(householdId, session?.access_token, 'mancala')
  }

  const newGame = async () => {
    if (!game || busy) return
    // The next game starts with the other player, so neither starts twice.
    const nextStarter = other(game.started_by)
    const next: MancalaGame = {
      ...game,
      board: emptyMancalaBoard(),
      started_by: nextStarter,
      turn: nextStarter,
      status: 'playing',
      winner: null,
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
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          {backButton}
          <h1 className="flex-1 text-center text-2xl font-extrabold text-ink">Mancala</h1>
        </div>
        {game && (
          <div className="flex items-center justify-end gap-1.5">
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
          <p className="text-muted">Play Mancala with {partner.display_name}. Every move syncs to their phone right away.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => { void startGame() }}
            className="px-6 py-2.5 bg-c4-board-a text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            Start game
          </button>
        </div>
      ) : (
        <>
          <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {([myPlayer, other(myPlayer)] as Player[]).map((player, idx) => {
              const wins = player === 0 ? game.wins_one : game.wins_two
              const name = player === myPlayer ? me.display_name : partner.display_name
              const active = game.status === 'playing' && game.turn === player
              return (
                <div key={player} className="contents">
                  {idx === 1 && <span aria-hidden="true" className="text-lg font-extrabold text-muted">–</span>}
                  <div className={`bg-card rounded-2xl shadow-card p-3 ${active ? 'ring-2 ring-c4-gold' : ''}`}>
                    <p className="text-sm font-bold text-ink truncate">{name}</p>
                    <p className="text-lg font-extrabold text-ink leading-none">
                      {wins} <span className="text-xs font-semibold text-muted">wins</span>
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="text-center">
            <span
              className={`inline-flex items-center gap-2 bg-c4-board-a text-white font-bold text-sm rounded-full px-4 py-2 ${pulsing ? 'c4-turn-pulse' : ''}`}
              onAnimationEnd={(event) => { if (event.target === event.currentTarget) setPulsing(false) }}
            >
              {statusText}
            </span>
          </div>

          {/* The board: my pits along the bottom (sowing order, left to
              right), the opponent's along the top (mirrored so the loop
              reads counter-clockwise), my store on the right, theirs on the
              left — exactly the path the seeds travel. */}
          <div className="max-w-sm mx-auto c4-board rounded-3xl p-2.5">
            <div className="flex items-stretch gap-1.5">
              <div
                aria-label={`${partner.display_name}'s store: ${game.board[opponentStoreOf(myPlayer)]} seeds`}
                className="w-11 shrink-0 rounded-2xl bg-c4-hole shadow-inner flex flex-col items-center justify-center px-1 py-2 text-white">
                <span className="text-[10px] font-semibold uppercase opacity-80 text-center leading-tight break-words">{partner.display_name}</span>
                <span className="text-xl font-extrabold tabular-nums">{game.board[opponentStoreOf(myPlayer)]}</span>
              </div>
              <div className="flex-1 grid grid-rows-2 gap-1.5">
                <div className="grid grid-cols-6 gap-1.5">
                  {pitsOf(other(myPlayer)).slice().reverse().map((pit) => (
                    <button
                      key={pit}
                      type="button"
                      disabled
                      aria-label={`${partner.display_name}'s pit: ${game.board[pit]} seeds`}
                      className="aspect-square rounded-full bg-c4-hole shadow-inner overflow-hidden flex items-center justify-center text-white/90 font-bold tabular-nums cursor-default">
                      <Seeds count={game.board[pit]} />
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {pitsOf(myPlayer).map((pit) => (
                    <button
                      key={pit}
                      type="button"
                      disabled={!myTurn || game.board[pit] === 0}
                      onClick={() => { void move(pit) }}
                      aria-label={`Your pit: ${game.board[pit]} seeds. Tap to sow ${game.board[pit]}.`}
                      className="aspect-square rounded-full bg-c4-hole shadow-inner overflow-hidden flex items-center justify-center text-white font-bold tabular-nums disabled:cursor-default">
                      <Seeds count={game.board[pit]} />
                    </button>
                  ))}
                </div>
              </div>
              <div
                aria-label={`Your store: ${game.board[storeOf(myPlayer)]} seeds`}
                className="w-11 shrink-0 rounded-2xl bg-c4-hole shadow-inner flex flex-col items-center justify-center px-1 py-2 text-white">
                <span className="text-[10px] font-semibold uppercase opacity-80 text-center leading-tight">You</span>
                <span className="text-xl font-extrabold tabular-nums">{game.board[storeOf(myPlayer)]}</span>
              </div>
            </div>
          </div>
          <p className="text-center text-xs text-muted">
            Store totals: {mancalaScores(game.board)[0]} – {mancalaScores(game.board)[1]}
          </p>

          <div className="text-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => { void newGame() }}
              className="px-6 py-2.5 bg-c4-board-a text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
              {game.status === 'playing' ? 'New game' : 'Play again'}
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
                  className={`shrink-0 px-4 py-1.5 rounded-xl border text-sm font-bold shadow-card ${soundOn ? 'bg-c4-board-a text-white border-c4-board-a' : 'bg-card text-ink border-line'}`}>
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
                  className={`shrink-0 px-4 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${pushEnabled ? 'bg-c4-board-a text-white border-c4-board-a' : 'bg-card text-ink border-line'}`}>
                  {pushEnabled ? 'On' : 'Off'}
                </button>
              </div>
              {pushNote && <p className="text-xs text-danger">{pushNote}</p>}
            </div>
          )}
        </>
      )}
    </div>
  )
}