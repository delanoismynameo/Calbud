import { useState } from 'react'

// The "Resign game" control both mini games offer in their Options card. It
// takes two taps — once to ask, once to confirm — so a stray tap never hands
// the game to the opponent. The caller decides what resigning means: the
// shared row in the partner game, the local game against the computer.

interface Props {
  onResign: () => void
  disabled?: boolean
  /** Who the game is handed to, for the confirmation line: the partner's
      name, or "Computer". */
  rivalName: string
}

export function ResignButton({ onResign, disabled, rivalName }: Props) {
  const [confirming, setConfirming] = useState(false)

  if (confirming) {
    return (
      <div className="space-y-1.5">
        <p className="text-sm text-ink">Give this game to {rivalName}?</p>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => { setConfirming(false); onResign() }}
            className="px-3 py-1.5 rounded-xl border-2 border-danger bg-card text-danger text-sm font-bold shadow-card disabled:opacity-60">
            Yes, resign
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => { setConfirming(false) }}
            className="px-3 py-1.5 rounded-xl border border-line bg-card text-ink text-sm font-bold shadow-card disabled:opacity-60">
            Cancel
          </button>
        </div>
      </div>
    )
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => { setConfirming(true) }}
      className="w-full px-3 py-1.5 rounded-xl border-2 border-danger bg-card text-danger text-sm font-bold shadow-card disabled:opacity-60">
      Resign game
    </button>
  )
}