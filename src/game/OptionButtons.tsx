// One row of choices (board size, mode) on a game's start screen and in its
// Options card. Same look as the difficulty buttons.
interface Props<T extends string | number> {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onPick: (value: T) => void
  disabled?: boolean
  /** Small note under the buttons. */
  hint?: string
}

export function OptionButtons<T extends string | number>({ label, value, options, onPick, disabled = false, hint }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5 text-left">
      <p className="text-sm font-semibold text-ink">{label}</p>
      <div className={`grid gap-1.5 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            aria-pressed={value === option.value}
            onClick={() => { onPick(option.value) }}
            className={`px-2 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${value === option.value ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}
