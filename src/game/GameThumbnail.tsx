import { C4_PALETTE } from './connect4'
import { DieFace } from './DieFace'
import { DominoFace } from './DominoFace'

// A small decorative board icon for the games hub rows: the same wood, pit,
// marble and die tokens the real boards use, so a thumbnail never drifts
// from the game it stands for. Purely visual (aria-hidden), no text, no
// interaction — the row button itself carries the accessible name.
export function GameThumbnail({ game }: { game: 'connect4' | 'mancala' | 'pig' | 'meal-match' | 'reversi' | 'dots' | 'tic-tac-toe' | 'gomoku' | 'dominoes' | 'bank' | 'draw' }) {
  if (game === 'dots') {
    // The wooden panel with a dark inset holding a tiny dot grid: one square
    // already taken and one line drawn, like a game in its first minutes.
    // The inset is what lets the cream dots and red square clear 3:1.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1">
        <span className="w-full h-full rounded-lg bg-c4-hole grid grid-cols-3 grid-rows-3 gap-0.5 p-0.5">
          <span className="flex items-center justify-center"><span className="w-1.5 h-1.5 rounded-full bg-game-dot" /></span>
          <span className="flex items-center"><span className="w-full h-[3px] rounded-full" style={{ backgroundColor: C4_PALETTE[0] }} /></span>
          <span className="flex items-center justify-center"><span className="w-1.5 h-1.5 rounded-full bg-game-dot" /></span>
          <span className="flex items-center"><span className="h-full w-[3px] rounded-full bg-white/40" /></span>
          <span className="rounded-[3px] flex items-center justify-center" style={{ backgroundColor: C4_PALETTE[0] }} />
          <span className="flex items-center"><span className="h-full w-[3px] rounded-full bg-white/40" /></span>
          <span className="flex items-center justify-center"><span className="w-1.5 h-1.5 rounded-full bg-game-dot" /></span>
          <span className="flex items-center"><span className="w-full h-[3px] rounded-full bg-white/40" /></span>
          <span className="flex items-center justify-center"><span className="w-1.5 h-1.5 rounded-full bg-game-dot" /></span>
        </span>
      </span>
    )
  }
  if (game === 'tic-tac-toe') {
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1 grid grid-cols-3 grid-rows-3 gap-0.5">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="rounded-[3px] bg-c4-hole flex items-center justify-center min-h-0 text-[10px] leading-none font-extrabold text-white">
            {i === 0 || i === 8 ? 'X' : i === 4 ? 'O' : ''}
          </span>
        ))}
      </span>
    )
  }
  if (game === 'gomoku') {
    // A diagonal run of dark stones with light ones beside it.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1 grid grid-cols-3 gap-0.5">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="rounded-[3px] bg-c4-hole flex items-center justify-center p-px">
            {i % 4 === 0 && <span className="w-full h-full rounded-full c4-disc bg-stone-dark" />}
            {(i === 1 || i === 5) && <span className="w-full h-full rounded-full c4-disc bg-game-dot" />}
          </span>
        ))}
      </span>
    )
  }
  if (game === 'dominoes') {
    // Two joined tiles, matching threes touching.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1 flex flex-col items-center justify-center gap-0.5">
        <DominoFace a={6} b={3} vertical={false} className="w-8 h-4" />
        <DominoFace a={3} b={5} vertical={false} className="w-8 h-4" />
      </span>
    )
  }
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
  if (game === 'draw') {
    // A sheet of paper with a pencil on it.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1.5">
        <span className="flex h-full w-full items-center justify-center rounded-md bg-pig-die text-lg leading-none">✏️</span>
      </span>
    )
  }
  if (game === 'bank') {
    // Two dice showing a double, which doubles the pot.
    return (
      <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl c4-board p-1 flex items-center justify-center gap-0.5">
        <DieFace value={4} className="w-4 h-4 p-px" />
        <DieFace value={4} className="w-4 h-4 p-px" />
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