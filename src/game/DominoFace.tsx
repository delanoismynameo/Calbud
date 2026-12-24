// The dot layout of one half of an upright tile, as cells of a 3 x 3 grid.
const PIPS: readonly (readonly number[])[] = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8],
  [0, 2, 3, 4, 5, 6, 8], [0, 1, 2, 3, 5, 6, 7, 8], [0, 1, 2, 3, 4, 5, 6, 7, 8]]

function Half({ value, vertical }: { value: number; vertical: boolean }) {
  return (
    <span className="flex-1 min-w-0 min-h-0 grid grid-cols-3 grid-rows-3 place-items-center p-[7%]">
      {Array.from({ length: 9 }, (_, i) => {
        // A tile lying on its side has its dots turned with it.
        const cell = vertical ? i : (i % 3) * 3 + Math.floor(i / 3)
        return <span key={i} className={`w-[68%] aspect-square rounded-full ${PIPS[value].includes(cell) ? 'bg-pig-pip' : ''}`} />
      })}
    </span>
  )
}

// A face-up domino: `a` is the top or left half, `b` the bottom or right one.
export function DominoFace({ a, b, vertical, marked = false, className = '' }: {
  a: number
  b: number
  vertical: boolean
  marked?: boolean
  className?: string
}) {
  return (
    <span aria-hidden="true" className={`domino-tile flex rounded-[4px] ${vertical ? 'flex-col' : ''} ${marked ? 'domino-marked' : ''} ${className}`}>
      <Half value={a} vertical={vertical} />
      <span className={`shrink-0 bg-pig-pip/40 ${vertical ? 'h-px mx-[12%]' : 'w-px my-[12%]'}`} />
      <Half value={b} vertical={vertical} />
    </span>
  )
}
