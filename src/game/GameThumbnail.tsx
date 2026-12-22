import { C4_PALETTE } from './connect4'
import { DieFace } from './Pig'

// A small decorative board icon for the games hub rows: the same wood, pit,
// marble and die tokens the real boards use, so a thumbnail never drifts
// from the game it stands for. Purely visual (aria-hidden), no text, no
// interaction — the row button itself carries the accessible name.
export function GameThumbnail({ game }: { game: 'connect4' | 'mancala' | 'pig' | 'meal-match' | 'reversi' }) {
  if (game === 'reversi') {
    // The wooden panel with two facing discs, like the opening position:
    // black on one side, white on the other.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1 grid grid-cols-3 gap-0.5">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="rounded-[3px] bg-c4-hole flex items-center justify-center">
            {i === 3 && <span className="w-full h-full rounded-full c4-disc" style={{ backgroundColor: '#1c1917' }} />}
            {i === 5 && <span className="w-full h-full rounded-full c4-disc" style={{ backgroundColor: '#fdf6ec' }} />}
          </span>
        ))}
      </span>
    )
  }
  if (game === 'pig') {
    // The wooden panel with the die on it, showing a five.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1.5 flex items-center justify-center">
        <DieFace value={5} className="w-8 h-8 p-1" />
      </span>
    )
  }
  if (game === 'connect4') {
    // A wood board with a winning column: two discs stacked in the middle.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1 grid grid-cols-3 gap-0.5">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="rounded-full bg-c4-hole flex items-center justify-center">
            {i === 4 && (
              <span className="w-full h-full rounded-full c4-disc" style={{ backgroundColor: C4_PALETTE[0] }} />
            )}
            {i === 7 && (
              <span className="w-full h-full rounded-full c4-disc" style={{ backgroundColor: C4_PALETTE[1] }} />
            )}
          </span>
        ))}
      </span>
    )
  }
  if (game === 'meal-match') {
    // The wooden panel with four of the real cards on it: a matched pair of
    // apples face up on top, two face-down cards below.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1 grid grid-cols-2 gap-0.5">
        {Array.from({ length: 4 }, (_, i) => (
          <span
            key={i}
            className={`rounded-[4px] flex items-center justify-center leading-none ${
              i < 2 ? 'bg-coral-light text-[11px]' : 'bg-game-accent text-white text-[10px] font-extrabold'
            }`}>
            {i < 2 ? '🍎' : '?'}
          </span>
        ))}
      </span>
    )
  }
  // A wood board with two pits holding gold marbles.
  return (
    <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl mancala-board p-1 grid grid-cols-2 gap-0.5">
      {Array.from({ length: 4 }, (_, i) => (
        <span key={i} className="rounded-full bg-mancala-hole flex items-center justify-center">
          {i >= 2 && <span className="mancala-seed" style={{ width: 9, height: 9 }} />}
        </span>
      ))}
    </span>
  )
}