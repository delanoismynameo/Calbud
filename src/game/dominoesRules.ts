import { isRecord } from './localGame'

// Dominoes with a double-six or double-nine set, kept apart from the screen so
// it can be tested. Each side gets seven tiles (nine from the bigger set) and
// the rest form the pile. Any
// tile opens; every later tile must match an open end of the chain. When
// nothing fits you draw from the pile until something does. Once the pile is
// empty a side that can't play is skipped, and when neither side can play the
// game is blocked: the fewest pips left in hand wins (equal pips draw).
// Playing your last tile wins at once. In the "block" game nobody draws: the
// pile stays face down and a side that can't play is skipped.
//
// The chain reads left to right: each tile's left half equals the right half
// of the tile before it, so tiles are turned as they are stored.

export type Player = 0 | 1
export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type Tile = [number, number]
export const DOMINOES_SETS = [6, 9] as const
export type DominoesSet = (typeof DOMINOES_SETS)[number]
export const DOMINOES_RULES = ['draw', 'block'] as const
export type DominoesRules = (typeof DOMINOES_RULES)[number]
export const DOMINOES_CHOICES = { set: DOMINOES_SETS, rules: DOMINOES_RULES }
export type DominoesEnd = 'left' | 'right'
export type DominoesStatus = 'playing' | 'finished'

export interface DominoesState {
  hands: [Tile[], Tile[]]
  pile: Tile[]
  chain: Tile[]
  // Where the first tile of the game sits in the chain. The board is drawn
  // around it, so tiles on the table stay put as the ends grow.
  opener: number
  turn: Player
  // Missing in saves from before the block game: a draw game.
  rules?: DominoesRules
}

// The latest action. `drew` counts the tiles drawn this turn, `skipped` says
// the other side had no move, so the turn came straight back.
export interface DominoesLastMove {
  player: Player
  tile: Tile | null
  end: DominoesEnd | null
  drew: number
  skipped: boolean
}

export interface DominoesResult {
  state: DominoesState
  finished: boolean
  winner: Player | null
  skipped: boolean
}

const handSize = (set: DominoesSet): number => (set === 6 ? 7 : 9)

export function fullDeck(set: DominoesSet = 6): Tile[] {
  const deck: Tile[] = []
  for (let a = 0; a <= set; a++) for (let b = a; b <= set; b++) deck.push([a, b])
  return deck
}

// Which set a game is played with. Every tile is always somewhere in it.
export const setOf = ({ hands, pile, chain }: DominoesState): DominoesSet =>
  hands[0].length + hands[1].length + pile.length + chain.length > 28 ? 9 : 6

export function dealDominoes(
  starter: Player,
  random: () => number = Math.random,
  { set = 6, rules = 'draw' }: { set?: DominoesSet; rules?: DominoesRules } = {},
): DominoesState {
  const deck = fullDeck(set)
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const n = handSize(set)
  return { hands: [deck.slice(0, n), deck.slice(n, 2 * n)], pile: deck.slice(2 * n), chain: [], opener: 0, turn: starter, rules }
}

// True while there is a pile to draw from.
const canDraw = ({ pile, rules }: DominoesState): boolean => rules !== 'block' && pile.length > 0

export const pipSum = (tiles: Tile[]): number => tiles.reduce((sum, [a, b]) => sum + a + b, 0)

// The ends `tile` can join. On an empty table it simply opens, on 'right'.
export function legalEnds(chain: Tile[], [a, b]: Tile): DominoesEnd[] {
  if (chain.length === 0) return ['right']
  const left = chain[0][0]
  const right = chain[chain.length - 1][1]
  const ends: DominoesEnd[] = []
  if (a === left || b === left) ends.push('left')
  if (a === right || b === right) ends.push('right')
  return ends
}

export const hasPlayable = (hand: Tile[], chain: Tile[]): boolean => hand.some((tile) => legalEnds(chain, tile).length > 0)

// The chain with `tile` turned to fit on `end`, or null when it doesn't.
export function joinChain(chain: Tile[], tile: Tile, end: DominoesEnd): Tile[] | null {
  if (chain.length === 0) return [tile]
  if (!legalEnds(chain, tile).includes(end)) return null
  const [a, b] = tile
  if (end === 'left') return [b === chain[0][0] ? [a, b] : [b, a], ...chain]
  return [...chain, a === chain[chain.length - 1][1] ? [a, b] : [b, a]]
}

// Hands the turn on after `mover` is done: to the other side if it can play
// or draw, back to the mover if not, and to nobody when both are stuck.
function passTurn(state: DominoesState, mover: Player): DominoesResult {
  const canAct = (player: Player) => canDraw(state) || hasPlayable(state.hands[player], state.chain)
  if (canAct(other(mover))) return { state: { ...state, turn: other(mover) }, finished: false, winner: null, skipped: false }
  if (canAct(mover)) return { state: { ...state, turn: mover }, finished: false, winner: null, skipped: true }
  const [one, two] = [pipSum(state.hands[0]), pipSum(state.hands[1])]
  return { state, finished: true, winner: one === two ? null : one < two ? 0 : 1, skipped: false }
}

const withHand = (state: DominoesState, player: Player, hand: Tile[]): [Tile[], Tile[]] =>
  player === 0 ? [hand, state.hands[1]] : [state.hands[0], hand]

export function playDomino(state: DominoesState, tileIndex: number, end: DominoesEnd): DominoesResult | null {
  const mover = state.turn
  const tile = state.hands[mover][tileIndex]
  const chain = tile && joinChain(state.chain, tile, end)
  if (!chain) return null
  const hand = state.hands[mover].filter((_, i) => i !== tileIndex)
  const next: DominoesState = {
    ...state,
    hands: withHand(state, mover, hand),
    chain,
    opener: state.chain.length > 0 && end === 'left' ? state.opener + 1 : state.opener,
  }
  if (hand.length === 0) return { state: next, finished: true, winner: mover, skipped: false }
  return passTurn(next, mover)
}

export const mustDraw = (state: DominoesState): boolean =>
  canDraw(state) && !hasPlayable(state.hands[state.turn], state.chain)

// Draws one tile; only allowed when nothing in hand fits. The turn stays
// unless that was the last tile of the pile and it doesn't fit either.
export function drawDomino(state: DominoesState): DominoesResult | null {
  if (!mustDraw(state)) return null
  const mover = state.turn
  const hand = [...state.hands[mover], state.pile[0]]
  const next: DominoesState = { ...state, hands: withHand(state, mover, hand), pile: state.pile.slice(1) }
  if (next.pile.length > 0 || hasPlayable(hand, next.chain)) return { state: next, finished: false, winner: null, skipped: false }
  return passTurn(next, mover)
}

const isTile = (value: unknown): value is Tile =>
  Array.isArray(value) && value.length === 2 && value.every((n) => Number.isInteger(n) && n >= 0 && n <= 9)
const isTiles = (value: unknown): value is Tile[] => Array.isArray(value) && value.every(isTile)

// Checks a game read from the shared row or a saved game: every tile of
// its set once each, and a chain that joins up. Anything else counts as "no game".
export function isDominoesState(value: unknown): value is DominoesState {
  if (!isRecord(value)) return false
  const { hands, pile, chain, opener, turn, rules } = value
  if (!Array.isArray(hands) || hands.length !== 2 || !isTiles(hands[0]) || !isTiles(hands[1])) return false
  if (!isTiles(pile) || !isTiles(chain) || (turn !== 0 && turn !== 1)) return false
  if (rules !== undefined && rules !== 'draw' && rules !== 'block') return false
  if (typeof opener !== 'number' || !Number.isInteger(opener) || opener < 0 || opener >= Math.max(1, chain.length)) return false
  const all = [...hands[0], ...hands[1], ...pile, ...chain]
  const unique = new Set(all.map(([a, b]) => (a < b ? `${a}${b}` : `${b}${a}`)))
  const set = DOMINOES_SETS.find((n) => fullDeck(n).length === all.length)
  if (set === undefined || all.some((tile) => Math.max(...tile) > set)) return false
  return unique.size === all.length && chain.every((tile, i) => i === 0 || tile[0] === chain[i - 1][1])
}

export function isDominoesLastMove(value: unknown): value is DominoesLastMove {
  if (!isRecord(value)) return false
  return (
    (value.player === 0 || value.player === 1) &&
    (value.tile === null || isTile(value.tile)) &&
    (value.end === null || value.end === 'left' || value.end === 'right') &&
    typeof value.drew === 'number' &&
    typeof value.skipped === 'boolean'
  )
}
