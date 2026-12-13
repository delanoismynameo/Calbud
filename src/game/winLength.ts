// The win length a device starts new Connect Four games with: how many in a
// row win (3 = "connect less", 4 = classic Connect Four, 5 = "connect more").
// Remembered per device under its own key (calbud-c4-win), like the board
// size and the difficulty.
import { loadLocalGame, saveLocalGame, type LocalStorageLike } from './localGame'
import { DEFAULT_WIN_LENGTH, isWinLength, type WinLength } from './connect4'

export function loadWinLength(key: string, storage?: LocalStorageLike | null): WinLength {
  return loadLocalGame(key, isWinLength, storage) ?? DEFAULT_WIN_LENGTH
}

export function saveWinLength(key: string, length: WinLength, storage?: LocalStorageLike | null): void {
  saveLocalGame(key, length, storage)
}