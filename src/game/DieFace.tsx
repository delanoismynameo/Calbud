// The pips of a die face, as cell indexes of a 3x3 grid (row-major).
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

// The die itself: a warm white cube with dark pips, on the wooden panel like
// a real die on a table. Purely visual (aria-hidden) — the status text, the
// scores and the action line carry the meaning for screen readers.
export function DieFace({ value, className = '' }: { value: number | null; className?: string }) {
  return (
    <span aria-hidden="true" className={`pig-die grid grid-cols-3 grid-rows-3 place-items-center ${className}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="flex h-full w-full items-center justify-center">
          {value !== null && PIPS[value].includes(i) && <span className="pig-pip" />}
        </span>
      ))}
    </span>
  )
}
