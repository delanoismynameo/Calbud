import { WIN_LENGTHS, type WinLength } from './connect4'

// The 3 / 4 / 5 "in a row" buttons Connect Four offers on the start screen
// and in the Options card, so a game can be "connect less" (3) or "connect
// more" (5) than the classic 4. Same look as the board-size buttons.
interface Props {
  value: WinLength
  onPick: (length: WinLength) => void
  disabled?: boolean
  /** Small note under the buttons; omitted when null or undefined. */
  hint?: string
}

export function WinLengthPicker({ value, onPick, disabled = false, hint }: Props) {
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        {WIN_LENGTHS.map((length) => (
          <button
            key={length}
            type="button"
            disabled={disabled}
            aria-pressed={value === length}
            onClick={() => { onPick(length) }}
            className={`px-2 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${value === length ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
            {length} in a row
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}