import type { BoardSize } from './boardSize'

// The board-size buttons both mini games offer, on the start screen and in
// the Options card. Same look as the difficulty buttons. Mancala also offers
// the two zigzag boards, so it passes its own list of sizes.
interface Props {
  value: BoardSize
  onPick: (size: BoardSize) => void
  disabled?: boolean
  /** The sizes to offer; the classic pair when omitted. */
  sizes?: BoardSize[]
  /** Small note under the buttons; omitted when null or undefined. */
  hint?: string
}

const LABELS: Record<BoardSize, string> = {
  standard: 'Standard',
  super: 'Super',
  zigzag: 'Zigzag',
  zigzagSuper: 'Zigzag Super',
}

export function BoardSizePicker({ value, onPick, disabled = false, sizes, hint }: Props) {
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5">
        {(sizes ?? (['standard', 'super'] as BoardSize[])).map((size) => (
          <button
            key={size}
            type="button"
            disabled={disabled}
            aria-pressed={value === size}
            onClick={() => { onPick(size) }}
            className={`px-3 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${value === size ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
            {LABELS[size]}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}