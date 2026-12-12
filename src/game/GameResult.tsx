import { useState } from 'react'
import type { GameOutcome } from './gameOutcome'

// The end-of-game screen every mini game shares: one card over the board
// with the result, a Play again button, and a way to peek at the final
// board. Any game can reuse it by mapping its own status to a GameOutcome
// (see gameOutcome.ts); nothing here knows about Connect Four or Mancala.

interface Props {
  outcome: GameOutcome
  /** Partner's display name, for the headline when they win. */
  partnerName: string
  /** Replaces the default headline, e.g. a timeout reason. */
  headline?: string
  /** A small line under the headline, e.g. the final score or series. */
  detail?: string
  onPlayAgain: () => void
  busy?: boolean
}

const FACE: Record<GameOutcome, string> = {
  win: '🎉',
  loss: '😮',
  draw: '🤝',
}

function defaultHeadline(outcome: GameOutcome, partnerName: string): string {
  if (outcome === 'win') return 'You win!'
  if (outcome === 'draw') return "It's a draw!"
  return `${partnerName} wins!`
}

export default function GameResult({ outcome, partnerName, headline, detail, onPlayAgain, busy }: Props) {
  // "See the board" hides the card so the final position can be looked at;
  // a new game unmounts this component, so it comes back next time.
  const [dismissed, setDismissed] = useState(false)
  if (dismissed) return null

  const title = headline ?? defaultHeadline(outcome, partnerName)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        className={`game-result-pop w-full max-w-xs bg-card rounded-3xl shadow-card border border-line p-6 text-center space-y-2 ${
          outcome === 'win' ? 'ring-2 ring-c4-gold' : ''
        }`}>
        <p aria-hidden="true" className="text-5xl leading-none">{FACE[outcome]}</p>
        <h2 className="text-2xl font-extrabold text-ink">{title}</h2>
        {detail && <p className="text-sm text-muted">{detail}</p>}
        <div className="pt-2 space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={onPlayAgain}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            Play again
          </button>
          <button
            type="button"
            onClick={() => { setDismissed(true) }}
            className="w-full py-1.5 text-sm font-semibold text-muted">
            See the board
          </button>
        </div>
      </div>
    </div>
  )
}