import type { ReactNode } from 'react'

// A square board of size x size cells. The board itself is the square and the
// rows share its height evenly, so a cell can never stretch the board. (Cells
// that sized themselves from their own padding and disc made Reversi tall in
// Safari.) Cells position their contents absolutely, for the same reason.
export function SquareBoard({ size, gap, children }: { size: number; gap: number; children: ReactNode }) {
  const tracks = `repeat(${size}, minmax(0, 1fr))`
  return (
    <div className="grid w-full aspect-square" style={{ gridTemplateColumns: tracks, gridTemplateRows: tracks, gap }}>
      {children}
    </div>
  )
}
