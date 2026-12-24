import type { ReactNode } from 'react'

export interface ScoreSide {
  name: string
  score: number
  // The side's piece (a color square, a stone, X or O), so the strip doubles
  // as the key to who plays what.
  mark?: ReactNode
}

// The dark strip under a game board: both sides' counts, an optional middle
// number, and one line saying what just happened.
export function ScoreStrip({ sides, middle, line }: { sides: [ScoreSide, ScoreSide]; middle?: string; line: string }) {
  return (
    <div className="bg-mancala-hole rounded-2xl px-3 py-2 space-y-1">
      <div className="flex items-center justify-between gap-2">
        {sides.map((side, idx) => (
          <div key={idx} className="contents">
            {idx === 1 && middle && <p className="shrink-0 text-xs font-semibold text-white/80">{middle}</p>}
            <p className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-white">
              {side.mark !== undefined && <span aria-hidden="true" className="shrink-0 flex">{side.mark}</span>}
              <span className="truncate">{side.name}</span>
              <span className="text-lg font-extrabold tabular-nums leading-none">{side.score}</span>
            </p>
          </div>
        ))}
      </div>
      <p className="text-center text-xs text-white/80">{line}</p>
    </div>
  )
}
