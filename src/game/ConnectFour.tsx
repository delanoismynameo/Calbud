import { useState } from 'react'
import type { Profile } from '../lib/types'
import { queryClient } from '../lib/queryClient'
import { applyMove, COLS, emptyBoard, other, ROWS, type Player } from './connect4'
import { saveConnect4Game, type Connect4Game } from './connect4Api'
import { useConnect4Game } from './useConnect4Game'

// Connect Four against the other person in your household. Both phones share
// one row in Supabase, so every drop shows up on the other device right away.
interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function ConnectFour({ householdId, me, partner, onBack }: Props) {
  const { game, loading, error } = useConnect4Game(householdId)
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const myPlayer: Player = game ? (game.player_one === me.id ? 0 : 1) : 0
  const myTurn = !!game && game.status === 'playing' && game.turn === myPlayer && !busy

  const statusText = !game
    ? null
    : game.status === 'won'
      ? game.winner === myPlayer ? 'You win!' : `${partner.display_name} wins!`
      : game.status === 'draw'
        ? "It's a draw!"
        : game.turn === myPlayer
          ? 'Your turn'
          : `${partner.display_name}'s turn`

  // Show the new state right away; realtime keeps the other phone in step.
  const showGame = (next: Connect4Game) => {
    queryClient.setQueryData(['connect4', householdId], next)
  }

  const startGame = async () => {
    setBusy(true)
    setSaveError(null)
    const next: Connect4Game = {
      household_id: householdId,
      player_one: me.id,
      cells: emptyBoard(),
      started_by: 0,
      turn: 0,
      status: 'playing',
      winner: null,
      win_line: null,
      updated_at: new Date().toISOString(),
    }
    try {
      await saveConnect4Game(next)
      showGame(next)
    } catch {
      setSaveError('Could not start the game. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const drop = async (col: number) => {
    if (!game || !myTurn) return
    const outcome = applyMove(game.cells, col, myPlayer)
    if (!outcome) return
    const next: Connect4Game = {
      household_id: householdId,
      player_one: game.player_one,
      cells: outcome.board,
      started_by: game.started_by,
      turn: outcome.nextTurn,
      status: outcome.status,
      winner: outcome.winner,
      win_line: outcome.winLine,
      updated_at: new Date().toISOString(),
    }
    setBusy(true)
    setSaveError(null)
    try {
      await saveConnect4Game(next)
      showGame(next)
    } catch {
      setSaveError('Could not make that move. Try again.')
    } finally {
      setBusy(false)
    }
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
      updated_at: new Date().toISOString(),
    }
    setBusy(true)
    setSaveError(null)
    try {
      await saveConnect4Game(next)
      showGame(next)
    } catch {
      setSaveError('Could not start a new game. Try again.')
    } finally {
      setBusy(false)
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
      {backButton}
      <h1 className="text-center text-2xl font-extrabold text-ink">Connect Four</h1>
      {(error || saveError) && <p className="text-center text-danger">{error ?? saveError}</p>}

      {!game ? (
        <div className="text-center space-y-3 pt-2">
          <p className="text-muted">Play Connect Four with {partner.display_name}. Every drop syncs to their phone right away.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => { void startGame() }}
            className="px-6 py-2 bg-coral-deep hover:bg-coral-deeper text-white rounded-2xl font-bold disabled:opacity-60">
            Start game
          </button>
        </div>
      ) : (
        <>
          <p className="text-center font-semibold text-ink">{statusText}</p>

          <div className="max-w-sm mx-auto bg-coral-deep rounded-3xl shadow-card p-2">
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: ROWS * COLS }, (_, i) => {
                const col = i % COLS
                const cell = game.cells[i]
                const inWinLine = game.win_line?.includes(i) ?? false
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!myTurn}
                    onClick={() => { void drop(col) }}
                    aria-label={`Drop a disc in column ${col + 1}`}
                    className="aspect-square rounded-full bg-c4-hole flex items-center justify-center disabled:cursor-default">
                    {cell !== null && (
                      <span
                        className={`w-full h-full rounded-full ${inWinLine ? 'ring-4 ring-warn' : ''}`}
                        style={{ backgroundColor: cell === 0 ? me.color : partner.color }}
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
              className="px-6 py-2 bg-coral-light text-link rounded-2xl font-semibold hover:bg-coral-light/70 disabled:opacity-60">
              {game.status === 'playing' ? 'New game' : 'Play again'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}