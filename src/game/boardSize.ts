// The board size a device starts new games with: 'standard' (Connect Four
// 7 x 6, Mancala 6 pits with 4 seeds) or 'super' (Connect Four 10 x 8,
// Mancala 8 pits with 6 seeds). Remembered per device under each game's own
// key (calbud-c4-size, calbud-mancala-size), like the mode and difficulty.
import { loadLocalGame, saveLocalGame } from './localGame'

export type BoardSize = 'standard' | 'super'

export const isBoardSize = (value: unknown): value is BoardSize =>
  value === 'standard' || value === 'super'

export function loadBoardSize(key: string): BoardSize {
  return loadLocalGame(key, isBoardSize) ?? 'standard'
}

export function saveBoardSize(key: string, size: BoardSize): void {
  saveLocalGame(key, size)
}