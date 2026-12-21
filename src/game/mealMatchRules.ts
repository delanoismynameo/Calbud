// Meal Match rules: a 12-card food memory game. A match keeps the turn;
// a mismatch reveals both cards briefly and passes the turn. Pure functions
// keep the rules testable and shared by partner and computer games.

export type MealMatchPlayer = 0 | 1
export type MealMatchStatus = 'playing' | 'finished'

export interface MealMatchMove {
  cards: number[]
  player: MealMatchPlayer
  // null means the first card of a turn; false means a mismatch.
  matched: boolean | null
}

export interface MealMatchState {
  // Two of each food, shuffled. The index is the card's stable position.
  foods: number[]
  // Null means unmatched; 0/1 records which player collected the pair.
  matched: (MealMatchPlayer | null)[]
  // The currently face-up, unmatched cards (one or two).
  selected: number[]
  // True while a mismatch is being shown before it is hidden.
  awaiting: boolean
  turn: MealMatchPlayer
  status: MealMatchStatus
  winner: MealMatchPlayer | null
  last_move: MealMatchMove | null
}

export const MEAL_MATCH_FOODS = [
  { emoji: '🍎', label: 'Apple' },
  { emoji: '🍌', label: 'Banana' },
  { emoji: '🥕', label: 'Carrot' },
  { emoji: '🍞', label: 'Bread' },
  { emoji: '🥚', label: 'Egg' },
  { emoji: '🧀', label: 'Cheese' },
] as const

export const MEAL_MATCH_CARD_COUNT = MEAL_MATCH_FOODS.length * 2
export const MEAL_MATCH_REVEAL_MS = 850

export const otherMealMatchPlayer = (player: MealMatchPlayer): MealMatchPlayer =>
  player === 0 ? 1 : 0

const isPlayer = (value: unknown): value is MealMatchPlayer => value === 0 || value === 1
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isMove = (value: unknown): value is MealMatchMove => {
  if (!isRecord(value) || !Array.isArray(value.cards) || value.cards.length < 1 || value.cards.length > 2) return false
  return value.cards.every((card) => Number.isInteger(card) && card >= 0 && card < MEAL_MATCH_CARD_COUNT)
    && isPlayer(value.player)
    && (value.matched === null || typeof value.matched === 'boolean')
}

// Validate saved/local data before it reaches the board. A corrupt save is
// treated as no saved game rather than crashing the screen.
export function isMealMatchState(value: unknown): value is MealMatchState {
  if (!isRecord(value)) return false
  if (!Array.isArray(value.foods) || value.foods.length !== MEAL_MATCH_CARD_COUNT) return false
  if (!value.foods.every((food) => Number.isInteger(food) && food >= 0 && food < MEAL_MATCH_FOODS.length)) return false
  for (let food = 0; food < MEAL_MATCH_FOODS.length; food += 1) {
    if (value.foods.filter((candidate) => candidate === food).length !== 2) return false
  }
  const matched = value.matched
  if (!Array.isArray(matched) || matched.length !== MEAL_MATCH_CARD_COUNT) return false
  if (!matched.every((owner) => owner === null || isPlayer(owner))) return false
  if (!Array.isArray(value.selected) || value.selected.length > 2) return false
  if (!value.selected.every((card) => Number.isInteger(card) && card >= 0 && card < MEAL_MATCH_CARD_COUNT)) return false
  if (new Set(value.selected).size !== value.selected.length) return false
  if (value.selected.some((card) => matched[card] !== null)) return false
  if (typeof value.awaiting !== 'boolean' || !isPlayer(value.turn)) return false
  if (value.status !== 'playing' && value.status !== 'finished') return false
  if (value.winner !== null && !isPlayer(value.winner)) return false
  if (value.last_move !== null && !isMove(value.last_move)) return false
  return !value.awaiting || (value.selected.length === 2 && value.last_move?.matched === false)
}

// Fisher-Yates shuffle, with an injectable random source for deterministic tests.
export function createMealMatch(
  startedBy: MealMatchPlayer = 0,
  random: () => number = Math.random,
): MealMatchState {
  const foods = Array.from({ length: MEAL_MATCH_FOODS.length }, (_, food) => [food, food]).flat()
  for (let i = foods.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[foods[i], foods[j]] = [foods[j], foods[i]]
  }
  return {
    foods,
    matched: Array<MealMatchPlayer | null>(MEAL_MATCH_CARD_COUNT).fill(null),
    selected: [],
    awaiting: false,
    turn: startedBy,
    status: 'playing',
    winner: null,
    last_move: null,
  }
}

export function mealMatchScores(matched: (MealMatchPlayer | null)[]): [number, number] {
  // Owners are stored on both cards of a pair, so count pairs rather than cards.
  return [
    matched.filter((owner) => owner === 0).length / 2,
    matched.filter((owner) => owner === 1).length / 2,
  ]
}

// Hide a mismatch after the short reveal. The turn was already passed when
// the second card was flipped, so this only clears the visible selection.
export function resolveMealMatchTurn(state: MealMatchState): MealMatchState {
  if (!state.awaiting) return state
  return { ...state, selected: [], awaiting: false }
}

// Flip one card. A mismatch keeps `awaiting` true so the board can show the
// two cards; the next flip (or resolveMealMatchTurn) clears them first.
export function flipMealMatchCard(state: MealMatchState, card: number): MealMatchState | null {
  if (state.status !== 'playing' || !Number.isInteger(card) || card < 0 || card >= MEAL_MATCH_CARD_COUNT) return null
  if (state.matched[card] !== null) return null

  // A flip after a mismatch first resolves the old pair, then starts a new
  // turn. This also makes a fast tap safe while the reveal timer is running.
  const base = state.awaiting ? resolveMealMatchTurn(state) : state
  if (base.selected.includes(card)) return null
  const selected = [...base.selected, card]
  if (selected.length > 2) return null
  const player = base.turn
  const firstMove: MealMatchMove = { cards: [card], player, matched: null }

  if (selected.length === 1) {
    return { ...base, selected, awaiting: false, last_move: firstMove }
  }

  const [first, second] = selected
  const matchedPair = base.foods[first] === base.foods[second]
  if (!matchedPair) {
    return {
      ...base,
      selected,
      awaiting: true,
      turn: otherMealMatchPlayer(player),
      last_move: { cards: selected, player, matched: false },
    }
  }

  const matched = [...base.matched]
  matched[first] = player
  matched[second] = player
  const next: MealMatchState = {
    ...base,
    matched,
    selected: [],
    awaiting: false,
    last_move: { cards: selected, player, matched: true },
  }
  if (!matched.every((owner) => owner !== null)) return next

  const scores = mealMatchScores(matched)
  return {
    ...next,
    status: 'finished',
    winner: scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1,
  }
}
