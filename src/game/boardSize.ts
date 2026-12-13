// The board size a device starts new games with: 'standard' (Connect Four
// 7 x 6, Mancala 6 pits with 4 seeds), 'super' (Connect Four 10 x 8, Mancala
// 8 pits with 6 seeds), or the Mancala-only 'zigzag' / 'zigzagSuper' boards:
// four sections of pits (3 or 4 a section) sown in a snake, the player owns
// sections 1 and 3, and the stores are bars spanning all four sections.
// Remembered per device under each game's own key (calbud-c4-size,
// calbud-mancala-size), like the mode and difficulty.
import { loadLocalGame, saveLocalGame } from './localGame'

export type BoardSize = 'standard' | 'super' | 'zigzag' | 'zigzagSuper'

export const isBoardSize = (value: unknown): value is BoardSize =>
  value === 'standard' || value === 'super' || value === 'zigzag' || value === 'zigzagSuper'

// True for the two four-section zigzag boards.
export const isZigzagSize = (size: BoardSize): boolean =>
  size === 'zigzag' || size === 'zigzagSuper'

export function loadBoardSize(key: string): BoardSize {
  return loadLocalGame(key, isBoardSize) ?? 'standard'
}

export function saveBoardSize(key: string, size: BoardSize): void {
  saveLocalGame(key, size)
}