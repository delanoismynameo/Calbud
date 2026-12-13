// A small header chip button on the mini game screens: the Options ("•••")
// chip and the mode toggle ("vs Computer" / "With partner") look the same.
interface Props {
  label: string
  onClick: () => void
  /** Set for chips that open a panel; leaves aria-expanded off when undefined. */
  expanded?: boolean
  disabled?: boolean
  /** Screen-reader name for a chip whose label is an icon instead of a word. */
  ariaLabel?: string
}

export function GameChip({ label, onClick, expanded, disabled, ariaLabel }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-expanded={expanded}
      disabled={disabled}
      className="px-3 py-1.5 bg-card border border-line rounded-xl text-sm font-bold text-ink shadow-card disabled:opacity-60">
      {label}
    </button>
  )
}