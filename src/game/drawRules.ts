import { isRecord } from './localGame'
import { MAX_WORD_LENGTH, type WordLevel } from './drawWords'

// Draw & Guess, kept apart from the screen so it can be tested. One player
// picks a word and draws it; the other watches the drawing and guesses. The
// two never need to be online together: `turn` says who has something to do.
// After guessing it is the guesser's turn to draw, so the turn stays with
// them. Each player draws `rounds` times, then the higher score wins.
//
// A guessed word gives the drawer its level in points (1 to 3), so drawing
// well pays. The guesser gets the same, one more for a quick guess and one
// less per hint, but never less than 1. Giving up scores nothing.

export type Player = 0 | 1
export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export const DRAW_ROUNDS = [3, 2, 5] as const
export const DRAW_CHOICES = { rounds: DRAW_ROUNDS }
export const QUICK_GUESS_MS = 45_000
const USED_WORDS_KEPT = 80

// ---- The drawing ----

// Drawings live on a square of this many units a side, whatever the screen.
export const CANVAS_SIZE = 1000
export const PAPER = '#fffdf7'
export const INKS = [
  { name: 'Black', color: '#292524' },
  { name: 'Red', color: '#dc2626' },
  { name: 'Orange', color: '#f97316' },
  { name: 'Yellow', color: '#facc15' },
  { name: 'Green', color: '#16a34a' },
  { name: 'Blue', color: '#2563eb' },
  { name: 'Purple', color: '#9333ea' },
  { name: 'Brown', color: '#92400e' },
] as const
export const ERASER = -1
export const PEN_WIDTHS = [8, 20, 48] as const
// Keeps a drawing small enough to save and send in one go.
export const MAX_POINTS = 5000

export interface Stroke {
  // An index into INKS, or ERASER.
  ink: number
  // An index into PEN_WIDTHS.
  width: number
  // x, y, x, y … in whole canvas units.
  points: number[]
}

export function isStroke(value: unknown): value is Stroke {
  return (
    isRecord(value) &&
    typeof value.ink === 'number' && (value.ink === ERASER || value.ink in INKS) &&
    typeof value.width === 'number' && value.width in PEN_WIDTHS &&
    Array.isArray(value.points) && value.points.length >= 2 && value.points.length % 2 === 0 &&
    value.points.every((n) => typeof n === 'number' && Number.isFinite(n))
  )
}

export const pointCount = (strokes: Stroke[]): number => strokes.reduce((sum, stroke) => sum + stroke.points.length / 2, 0)

// The first `count` points of a drawing, for replaying it bit by bit.
export function firstPoints(strokes: Stroke[], count: number): Stroke[] {
  const shown: Stroke[] = []
  let left = Math.floor(count)
  for (const stroke of strokes) {
    if (left <= 0) break
    shown.push({ ...stroke, points: stroke.points.slice(0, left * 2) })
    left -= stroke.points.length / 2
  }
  return shown
}

// ---- Words and guesses ----

// What counts when comparing: letters and digits, without case, accents,
// punctuation or a leading "a", "an" or "the".
export function normalizeGuess(text: string): string {
  const plain = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').trim()
  const kept = plain.replace(/^(a|an|the)\s+(?=\S)/, '').replace(/[^\p{L}\p{N}]/gu, '')
  return kept || plain.replace(/[^\p{L}\p{N}]/gu, '')
}

const singular = (word: string): string => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word)

export function isRightGuess(word: string, guess: string): boolean {
  const wanted = normalizeGuess(word)
  const given = normalizeGuess(guess)
  return given !== '' && (given === wanted || singular(given) === singular(wanted))
}

// One letter wrong, missing or extra: worth telling the guesser.
export function isCloseGuess(word: string, guess: string): boolean {
  const a = normalizeGuess(word)
  const b = normalizeGuess(guess)
  if (a.length < 4 || a === b || Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  return Math.max(a.length, b.length) - start - end <= 1
}

// A word a player adds: tidy spaces, a sensible length, something to guess.
export function cleanOwnWord(text: string): string | null {
  const word = text.trim().replace(/\s+/g, ' ')
  return word.length <= MAX_WORD_LENGTH && normalizeGuess(word).length >= 2 ? word : null
}

const isLetter = (char: string): boolean => /[\p{L}\p{N}]/u.test(char)

export const maxHints = (word: string): number => Math.min(3, Math.floor([...word].filter(isLetter).length / 2))

// The word as the guesser sees it, one entry per character: null for a
// hidden letter. Hints show the first letter, then ones spread over the rest.
export function maskWord(word: string, hints: number): (string | null)[] {
  const chars = [...word]
  const letters = chars.flatMap((char, i) => (isLetter(char) ? [i] : []))
  const order = [0, Math.floor(letters.length / 2), letters.length - 1]
  const shown = new Set(order.slice(0, Math.min(hints, maxHints(word))).map((i) => letters[i]))
  return chars.map((char, i) => (!isLetter(char) || shown.has(i) ? char : null))
}

// ---- The game ----

export type DrawPhase = 'draw' | 'guess'
export type DrawStatus = 'playing' | 'finished'

// How the last drawing went, for both screens.
export interface DrawResult {
  drawer: Player
  word: string
  guessed: boolean
  drawerPoints: number
  guesserPoints: number
  // True when the quick guess point was earned.
  quick: boolean
}

export interface DrawState {
  // How many times each player draws.
  rounds: number
  // Drawings finished so far, by both together.
  drawn: number
  phase: DrawPhase
  turn: Player
  status: DrawStatus
  winner: Player | null
  scores: [number, number]
  // The word on the table while guessing, else null.
  word: string | null
  level: WordLevel | null
  // The drawing being guessed, or the last one once it is over.
  strokes: Stroke[]
  hints: number
  // The wrong guesses so far.
  guesses: string[]
  // When the guesser first opened the drawing, or null.
  guess_started_at: string | null
  // Words used lately, so they don't come up again soon.
  used: string[]
  last_result: DrawResult | null
}

export function emptyDrawState(rounds: number, starter: Player, used: string[] = []): DrawState {
  return {
    rounds, drawn: 0, phase: 'draw', turn: starter, status: 'playing', winner: null, scores: [0, 0],
    word: null, level: null, strokes: [], hints: 0, guesses: [], guess_started_at: null, used, last_result: null,
  }
}

export function sendDrawing(state: DrawState, word: string, level: WordLevel, strokes: Stroke[]): DrawState | null {
  if (state.status !== 'playing' || state.phase !== 'draw' || strokes.length === 0) return null
  return {
    ...state,
    phase: 'guess',
    turn: other(state.turn),
    word,
    level,
    strokes,
    hints: 0,
    guesses: [],
    guess_started_at: null,
    used: [...state.used.filter((w) => w !== word), word].slice(-USED_WORDS_KEPT),
  }
}

const isGuessing = (state: DrawState): state is DrawState & { word: string; level: WordLevel } =>
  state.status === 'playing' && state.phase === 'guess' && state.word !== null && state.level !== null

// Opening the drawing starts the clock for the quick guess, once.
export function openDrawing(state: DrawState, now: number): DrawState | null {
  if (!isGuessing(state) || state.guess_started_at !== null) return null
  return { ...state, guess_started_at: new Date(now).toISOString() }
}

export function quickMsLeft(state: DrawState, now: number): number {
  if (state.guess_started_at === null) return QUICK_GUESS_MS
  return Math.max(0, QUICK_GUESS_MS - (now - Date.parse(state.guess_started_at)))
}

export function takeHint(state: DrawState): DrawState | null {
  if (!isGuessing(state) || state.hints >= maxHints(state.word)) return null
  return { ...state, hints: state.hints + 1 }
}

function endDrawing(state: DrawState & { word: string; level: WordLevel }, guessed: boolean, quick: boolean): DrawState {
  const guesser = state.turn
  const drawer = other(guesser)
  const drawerPoints = guessed ? state.level : 0
  const guesserPoints = guessed ? Math.max(1, state.level + (quick ? 1 : 0) - state.hints) : 0
  const scores: [number, number] = [state.scores[0], state.scores[1]]
  scores[drawer] += drawerPoints
  scores[guesser] += guesserPoints
  const drawn = state.drawn + 1
  const finished = drawn >= state.rounds * 2
  return {
    ...state,
    drawn,
    phase: 'draw',
    word: null,
    level: null,
    scores,
    status: finished ? 'finished' : 'playing',
    winner: !finished || scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1,
    last_result: { drawer, word: state.word, guessed, drawerPoints, guesserPoints, quick: guessed && quick },
  }
}

// One guess: right ends the drawing, wrong is remembered. Null for nothing
// to compare, or a guess already made.
export function makeGuess(state: DrawState, text: string, now: number): DrawState | null {
  const guess = text.trim().slice(0, MAX_WORD_LENGTH * 2)
  if (!isGuessing(state) || normalizeGuess(guess) === '') return null
  if (isRightGuess(state.word, guess)) return endDrawing(state, true, quickMsLeft(state, now) > 0)
  if (state.guesses.some((made) => normalizeGuess(made) === normalizeGuess(guess))) return null
  return { ...state, guesses: [...state.guesses, guess] }
}

export function giveUpGuessing(state: DrawState): DrawState | null {
  return isGuessing(state) ? endDrawing(state, false, false) : null
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0
const isPlayer = (value: unknown): value is Player => value === 0 || value === 1
export const isWords = (value: unknown): value is string[] => Array.isArray(value) && value.every((word) => typeof word === 'string')

function isResult(value: unknown): value is DrawResult {
  return isRecord(value) && isPlayer(value.drawer) && typeof value.word === 'string' && typeof value.guessed === 'boolean' &&
    isCount(value.drawerPoints) && isCount(value.guesserPoints) && typeof value.quick === 'boolean'
}

// Validates a state read from the shared row. A malformed value means "no
// game" on the screen, never a crash.
export function isDrawState(value: unknown): value is DrawState {
  return (
    isRecord(value) &&
    isCount(value.rounds) && value.rounds > 0 &&
    isCount(value.drawn) &&
    (value.phase === 'draw' || value.phase === 'guess') &&
    isPlayer(value.turn) &&
    (value.status === 'playing' || value.status === 'finished') &&
    (value.winner === null || isPlayer(value.winner)) &&
    Array.isArray(value.scores) && value.scores.length === 2 && value.scores.every(isCount) &&
    (value.word === null || typeof value.word === 'string') &&
    (value.level === null || value.level === 1 || value.level === 2 || value.level === 3) &&
    (value.phase === 'draw' || (value.word !== null && value.level !== null)) &&
    Array.isArray(value.strokes) && value.strokes.every(isStroke) &&
    isCount(value.hints) &&
    isWords(value.guesses) &&
    (value.guess_started_at === null || typeof value.guess_started_at === 'string') &&
    isWords(value.used) &&
    (value.last_result === null || isResult(value.last_result))
  )
}
