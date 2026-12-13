import type { BoardSize } from './boardSize'

// The Standard / Super board-size buttons both mini games offer, on the start
// screen and in the Options card. Same look as the difficulty buttons.
interface Props {
  value: BoardSize
  onPick: (size: BoardSize) => void
  disabled?: boolean
  /** Small note under the buttons; omitted when null or undefined. */
  hint?: string
}

export function BoardSizePicker({ value, onPick, disabled = false, hint }: Props) {
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5">
        {(['standard', 'super'] as BoardSize[]).map((size) => (
          <button
            key={size}
            type="button"
            disabled={disabled}
            aria-pressed={value === size}
            onClick={() => { onPick(size) }}
            className={`px-3 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${value === size ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
            {size === 'standard' ? 'Standard' : 'Super'}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}