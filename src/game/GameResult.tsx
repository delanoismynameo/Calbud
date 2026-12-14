import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { GameOutcome } from './gameOutcome'
import { isC4SoundEnabled, playLoseTone, playTimeoutTone, playWinJingle } from './c4Sound'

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
  /** A small line under the headline, e.g. the series tally. */
  detail?: string
  /** Replaces the primary button's label (default "Play again"). */
  primaryLabel?: string
  /** The game ended on a clock timeout: the buzzer plays instead of the
      win/loss jingles, so a timeout does not sound like simply losing. */
  timedOut?: boolean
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

// The eight sparkles of the win burst, each flung out at its own angle
// (see .game-result-sparkle in index.css).
type SparkleStyle = CSSProperties & Record<'--spark-angle', string>

export default function GameResult({ outcome, partnerName, headline, detail, primaryLabel, timedOut, onPlayAgain, busy }: Props) {
  // A short jingle when the card appears: an arpeggio on a win, a soft
  // falling tone on a loss (nothing on a draw). A timeout gets its buzzer
  // instead, whatever side won. Same opt-in as the game sounds; a gesture
  // has usually unlocked audio by the time a game ends.
  useEffect(() => {
    if (!isC4SoundEnabled()) return
    if (timedOut) playTimeoutTone()
    else if (outcome === 'win') playWinJingle()
    else if (outcome === 'loss') playLoseTone()
  }, [outcome, timedOut])

  // "See the board" hides the card so the final position can be looked at;
  // the floating Result pill brings it back. A new game unmounts this
  // component, so the pill and the card both come back next time.
  const [dismissed, setDismissed] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const playRef = useRef<HTMLButtonElement>(null)

  // Focus "Play again" when the card appears or comes back, so a keyboard or
  // screen-reader user lands on the main action right away.
  useEffect(() => {
    if (!dismissed) playRef.current?.focus()
  }, [dismissed])

  // While the card is open: Escape closes it (like "See the board") and Tab
  // cycles inside the card instead of wandering to the page behind it.
  useEffect(() => {
    if (dismissed) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDismissed(true)
        return
      }
      if (event.key !== 'Tab') return
      const card = cardRef.current
      if (!card) return
      const buttons = Array.from(card.querySelectorAll<HTMLButtonElement>('button:not([disabled])'))
      if (buttons.length === 0) return
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      const active = document.activeElement
      const inside = active instanceof HTMLElement && card.contains(active)
      if (event.shiftKey ? active === first || !inside : active === last) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dismissed])

  const title = headline ?? defaultHeadline(outcome, partnerName)

  if (dismissed) {
    return (
      <button
        type="button"
        onClick={() => { setDismissed(false) }}
        className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-5 py-2 bg-game-accent text-white text-sm font-bold rounded-full shadow-card">
        Result
      </button>
    )
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        ref={cardRef}
        className={`game-result-pop relative w-full max-w-xs bg-card rounded-3xl shadow-card border border-line p-6 text-center space-y-2 ${
          outcome === 'win' ? 'ring-2 ring-c4-gold' : ''
        }`}>
        {outcome === 'win' && (
          <span aria-hidden="true" className="absolute inset-0 pointer-events-none">
            {Array.from({ length: 8 }, (_, i) => {
              const style: SparkleStyle = { '--spark-angle': `${i * 45}deg` }
              return <span key={i} className="game-result-sparkle" style={style} />
            })}
          </span>
        )}
        <p aria-hidden="true" className="text-5xl leading-none">{FACE[outcome]}</p>
        <h2 className="text-2xl font-extrabold text-ink">{title}</h2>
        {detail && <p className="text-sm text-muted">{detail}</p>}
        <div className="pt-2 space-y-2">
          <button
            ref={playRef}
            type="button"
            disabled={busy}
            onClick={onPlayAgain}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            {primaryLabel ?? 'Play again'}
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