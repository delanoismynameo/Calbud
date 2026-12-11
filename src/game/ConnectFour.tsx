import { useEffect, useMemo, useRef, useState } from 'react'
import type { Profile } from '../lib/types'
import { queryClient } from '../lib/queryClient'
import { applyMove, C4_PALETTE, COLS, defaultGameColors, emptyBoard, other, ROWS, type Board, type DiscColors, type Player } from './connect4'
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

  // The win tally, seen from my side: wins for me and for the partner.
  const winsMe = game ? (myPlayer === 0 ? game.wins_one : game.wins_two) : 0
  const winsThem = game ? (myPlayer === 0 ? game.wins_two : game.wins_one) : 0
  const tallyText = game
    ? `${myPlayer === 0 ? me.display_name : partner.display_name} ${myPlayer === 0 ? game.wins_one : game.wins_two} – ${myPlayer === 0 ? game.wins_two : game.wins_one} ${myPlayer === 0 ? partner.display_name : me.display_name}`
    : null

  const statusText = !game
    ? null
    : game.status === 'won'
      ? game.winner === myPlayer ? 'You win!' : `${partner.display_name} wins!`
      : game.status === 'draw'
        ? "It's a draw!"
        : game.turn === myPlayer
          ? 'Your turn'
          : `${partner.display_name}'s turn`

  // Disc colours: a colour picked in the game wins; otherwise the two people's
  // Calbud colours, or red/blue when those are too similar to tell apart.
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

  // Show the new state right away; realtime keeps the other phone in step.
  const showGame = (next: Connect4Game) => {
    queryClient.setQueryData(['connect4', householdId], next)
  }

  const persist = async (next: Connect4Game, failMessage: string) => {
    setBusy(true)
    setSaveError(null)
    try {
      await saveConnect4Game(next)
      showGame(next)
    } catch {
      setSaveError(failMessage)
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
      updated_at: new Date().toISOString(),
    }
    await persist(next, 'Could not start the game. Try again.')
  }

  const drop = async (col: number) => {
    if (!game || !myTurn) return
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
      updated_at: new Date().toISOString(),
    }
    await persist(next, 'Could not make that move. Try again.')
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
    await persist(next, 'Could not start a new game. Try again.')
  }

  const pickColor = async (player: Player, color: string) => {
    if (!game || busy) return
    const colors: DiscColors = { ...game.colors, [player]: color }
    await persist({ ...game, colors, updated_at: new Date().toISOString() }, 'Could not change the colour. Try again.')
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
          <div className="text-center space-y-2">
            <p className="font-semibold text-ink">{statusText}</p>
            {tallyText && <p className="text-sm text-muted">{tallyText}</p>}
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() => { void newGame() }}
                className="px-6 py-2 bg-coral-light text-link rounded-2xl font-semibold hover:bg-coral-light/70 disabled:opacity-60">
                {game.status === 'playing' ? 'New game' : 'Play again'}
              </button>
            </div>
          </div>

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
                    className="aspect-square rounded-full bg-c4-hole overflow-hidden flex items-center justify-center disabled:cursor-default">
                    {cell !== null && (
                      <span
                        className={`w-full h-full rounded-full ${inWinLine ? 'ring-4 ring-warn' : ''} ${dropping.has(i) ? 'c4-drop' : ''}`}
                        style={{ backgroundColor: discColor(cell) }}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-2">
            <p className="text-sm font-semibold text-ink">Disc colours</p>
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
                        aria-label={`Set ${player === myPlayer ? 'your' : partner.display_name + "'s"} disc colour to ${color}`}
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
        </>
      )}
    </div>
  )
}