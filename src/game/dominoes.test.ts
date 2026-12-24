import { describe, expect, it } from 'vitest'
import { computerDominoesMove } from './dominoesComputer'
import { layoutChain, tableWidth } from './dominoesLayout'
import {
  dealDominoes, drawDomino, fullDeck, isDominoesState, joinChain, legalEnds, mustDraw, other, pipSum, playDomino,
  type DominoesResult, type DominoesSet, type DominoesState, type Player, type Tile,
} from './dominoesRules'

// A repeatable random source.
const seeded = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
const base: DominoesState = { hands: [[], []], pile: [], chain: [], opener: 0, turn: 0 }

// Plays one whole game, checking the state after every action.
function playOut(seed: number, levels: ['chill' | 'savy', 'chill' | 'savy']): DominoesResult {
  const random = seeded(seed)
  let state = dealDominoes((seed % 2) as Player, random)
  for (let i = 0; i < 200; i++) {
    const move = computerDominoesMove(state.hands[state.turn], state.chain, levels[state.turn], random)
    const result: DominoesResult | null = move ? playDomino(state, move.tileIndex, move.end) : drawDomino(state)
    if (!result) throw new Error(`stuck: seed ${seed}`)
    expect(isDominoesState(result.state)).toBe(true)
    if (result.finished) return result
    state = result.state
  }
  throw new Error(`never ended: seed ${seed}`)
}

describe('dominoes rules', () => {
  it('deals seven each and leaves 14 in the pile', () => {
    const state = dealDominoes(1, seeded(3))
    expect([state.hands[0].length, state.hands[1].length, state.pile.length, state.turn]).toEqual([7, 7, 14, 1])
    expect(isDominoesState(state)).toBe(true)
  })

  it('turns a tile to fit either end and tracks the opener', () => {
    expect(joinChain([[3, 5]], [3, 1], 'left')).toEqual([[1, 3], [3, 5]])
    expect(joinChain([[3, 5]], [6, 5], 'right')).toEqual([[3, 5], [5, 6]])
    expect(joinChain([[3, 5]], [6, 5], 'left')).toBeNull()
    expect(legalEnds([[3, 5]], [5, 3])).toEqual(['left', 'right'])
    const state: DominoesState = { ...base, hands: [[[1, 3], [6, 6]], [[5, 5]]], chain: [[3, 5]] }
    expect(playDomino(state, 0, 'left')?.state).toMatchObject({ chain: [[1, 3], [3, 5]], opener: 1, turn: 1 })
  })

  it('draws only when nothing fits, and keeps the turn', () => {
    const state: DominoesState = { ...base, hands: [[[0, 0]], [[1, 1]]], pile: [[2, 2], [3, 4]], chain: [[3, 5]] }
    expect(mustDraw(state)).toBe(true)
    const drawn = drawDomino(state)
    expect(drawn?.state).toMatchObject({ hands: [[[0, 0], [2, 2]], [[1, 1]]], pile: [[3, 4]], turn: 0 })
    expect(drawDomino({ ...state, hands: [[[3, 3]], [[1, 1]]] })).toBeNull()
  })

  it('wins on the last tile', () => {
    const state: DominoesState = { ...base, hands: [[[5, 6]], [[1, 1]]], chain: [[3, 5]] }
    expect(playDomino(state, 0, 'right')).toMatchObject({ finished: true, winner: 0 })
  })

  it('skips a stuck side when the pile is empty', () => {
    const state: DominoesState = { ...base, hands: [[[5, 6], [6, 6]], [[1, 1]]], chain: [[3, 5]] }
    expect(playDomino(state, 0, 'right')).toMatchObject({ finished: false, skipped: true, state: { turn: 0 } })
  })

  it('ends a blocked game on the fewest pips, and draws on equal pips', () => {
    const state: DominoesState = { ...base, hands: [[[5, 6], [0, 1]], [[1, 1]]], chain: [[3, 5]] }
    expect(playDomino(state, 0, 'right')).toMatchObject({ finished: true, winner: 0 })
    expect(playDomino({ ...state, hands: [[[5, 6], [0, 2]], [[1, 1]]] }, 0, 'right')).toMatchObject({ finished: true, winner: null })
    // The last tile of the pile can block the game too.
    expect(drawDomino({ ...base, hands: [[[0, 0]], [[1, 1]]], pile: [[2, 2]], chain: [[3, 5]] })).toMatchObject({ finished: true, winner: 1 })
  })

  it('rejects broken saves', () => {
    const good = dealDominoes(0, seeded(5))
    expect(isDominoesState({ ...good, pile: good.pile.slice(1) })).toBe(false)
    expect(isDominoesState({ ...good, opener: 3 })).toBe(false)
    expect(isDominoesState({ ...good, pile: undefined })).toBe(false)
  })

  it('every game ends with a valid result', () => {
    let blocked = 0
    for (let seed = 1; seed <= 400; seed++) {
      const { state, winner } = playOut(seed, ['chill', 'savy'])
      if (state.hands.every((hand) => hand.length > 0)) {
        blocked++
        const [one, two] = state.hands.map(pipSum)
        expect(winner).toBe(one === two ? null : one < two ? 0 : 1)
      } else expect(state.hands[winner ?? 0]).toHaveLength(0)
    }
    expect(blocked).toBeGreaterThan(0)
  })
})

describe('dominoes computer', () => {
  it('returns null when nothing fits', () => {
    expect(computerDominoesMove([[0, 0]], [[3, 5]], 'savy')).toBeNull()
  })

  it('Savy beats Chill clearly more often than not', () => {
    let savy = 0
    let chill = 0
    for (let seed = 1; seed <= 1000; seed++) {
      const side = (Math.floor(seed / 2) % 2) as Player
      const { winner } = playOut(seed, side === 0 ? ['savy', 'chill'] : ['chill', 'savy'])
      if (winner === side) savy++
      else if (winner === other(side)) chill++
    }
    expect(savy).toBeGreaterThan(chill * 1.2)
  })
})

describe('dominoes table layout', () => {
  // The longest chains we can build, split over both ends in every way.
  const longChain = (seed: number, set: DominoesSet = 6): Tile[] => {
    const random = seeded(seed)
    let chain: Tile[] = []
    let rest = fullDeck(set).sort(() => random() - 0.5)
    for (;;) {
      const tile = rest.find((t) => legalEnds(chain, t).length > 0)
      if (!tile) return chain
      chain = joinChain(chain, tile, legalEnds(chain, tile)[0]) ?? chain
      rest = rest.filter((t) => t !== tile)
    }
  }

  it.each([[6, 60, 20], [9, 12, 35]] as const)('double-%i set: keeps tiles on the table, apart, and with matching halves touching', (set, seeds, expected) => {
    let longest = 0
    const width = tableWidth(set)
    for (let seed = 1; seed <= seeds; seed++) {
      const chain = longChain(seed, set)
      longest = Math.max(longest, chain.length)
      for (let opener = 0; opener < chain.length; opener++) {
        const tiles = layoutChain(chain, opener, width)
        expect(tiles).toHaveLength(chain.length)
        tiles.forEach((t, i) => {
          expect(t.x >= 0 && t.x + t.w <= width).toBe(true)
          for (const u of tiles.slice(i + 1)) {
            expect(t.x < u.x + u.w && u.x < t.x + t.w && t.y < u.y + u.h && u.y < t.y + t.h).toBe(false)
          }
          if (i === 0) return
          // Some half of this tile shows the shared number right beside a
          // half of the tile before it that shows the same number.
          const halves = (p: typeof t) => [
            { n: p.a, x: p.x + 0.5, y: p.y + 0.5 },
            { n: p.b, x: p.x + p.w - 0.5, y: p.y + p.h - 0.5 },
          ]
          const touching = halves(tiles[i - 1]).some((p) => halves(t).some((q) =>
            p.n === q.n && p.n === chain[i][0] && Math.abs(p.x - q.x) + Math.abs(p.y - q.y) <= 1.5))
          expect(touching).toBe(true)
        })
      }
    }
    expect(longest).toBeGreaterThan(expected)
  })

  it('never moves tiles already on the table', () => {
    const chain = longChain(9)
    const before = layoutChain(chain.slice(4, 15), 5)
    expect(layoutChain(chain, 9).slice(4, 15)).toEqual(before)
  })
})
