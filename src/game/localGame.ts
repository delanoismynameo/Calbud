// Storage for the "vs computer" games. Those games live on this device only:
// they never touch the shared Supabase rows, so they can run while a
// household game is active and their wins never count toward the tallies.
// One small key per game and household, kept in localStorage.

// The slice of localStorage these helpers need; tests pass a stub.
export interface LocalStorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

// The browser's localStorage, or null when it is missing or blocked
// (private mode, disabled storage).
function browserStorage(): LocalStorageLike | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

// A plain object with string keys, for validating saved data.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// The saved value when it parses AND passes isValid, else null (a corrupt or
// outdated save simply starts a fresh game).
export function loadLocalGame<T>(
  key: string,
  isValid: (value: unknown) => value is T,
  storage: LocalStorageLike | null = browserStorage(),
): T | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    return isValid(value) ? value : null
  } catch {
    return null
  }
}

export function saveLocalGame(
  key: string,
  value: unknown,
  storage: LocalStorageLike | null = browserStorage(),
): void {
  if (!storage) return
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage can be full or blocked; the game just won't survive a reload.
  }
}