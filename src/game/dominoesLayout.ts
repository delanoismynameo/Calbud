import type { DominoesSet, Tile } from './dominoesRules'

// Where each tile of the chain lies on the table, measured in half-tiles. The
// opening tile sits in the middle. The right end grows right, then bends down
// and snakes back; the left end mirrors that, going left and then up. Doubles
// lie across the line. Tiles already played never move.

// The bigger set makes longer lines, so its table is wider (smaller tiles).
export const tableWidth = (set: DominoesSet): number => (set === 6 ? 14 : 18)

export interface PlacedTile {
  x: number
  y: number
  w: number
  h: number
  // The pips of the left (or top) half and the right (or bottom) half.
  a: number
  b: number
}

// One arm growing right from `start`, then down. Each step is [the half that
// touches the chain, the open half].
function placeArm(steps: Tile[], start: number, width: number): PlacedTile[] {
  const placed: PlacedTile[] = []
  let goingRight = true
  let x = start
  let middle = 0
  let bottom = 0.5
  for (const [near, far] of steps) {
    const double = near === far
    const length = double ? 1 : 2
    const room = goingRight ? width - x : x
    if (room >= length) {
      const left = goingRight ? x : x - length
      if (double) placed.push({ x: left, y: middle - 1, w: 1, h: 2, a: near, b: far })
      else placed.push({ x: left, y: middle - 0.5, w: 2, h: 1, a: goingRight ? near : far, b: goingRight ? far : near })
      bottom = middle + (double ? 1 : 0.5)
      x += goingRight ? length : -length
    } else {
      // No room: hang this tile down from the end, then turn back.
      const left = goingRight ? x - 1 : x
      placed.push({ x: left, y: bottom, w: 1, h: 2, a: near, b: far })
      middle = bottom + 1.5
      bottom = middle + 0.5
      x = goingRight ? left : left + 1
      goingRight = !goingRight
    }
  }
  return placed
}

export function layoutChain(chain: Tile[], opener: number, width: number = tableWidth(6)): PlacedTile[] {
  if (chain.length === 0) return []
  const [a, b] = chain[opener]
  const double = a === b
  const w = double ? 1 : 2
  const h = double ? 2 : 1
  const x = (width - w) / 2
  const right = placeArm(chain.slice(opener + 1), x + w, width)
  // The left arm is the right arm turned half around.
  const left = placeArm(chain.slice(0, opener).reverse().map(([l, r]): Tile => [r, l]), x + w, width)
    .map((tile): PlacedTile => ({ ...tile, x: width - tile.x - tile.w, y: -tile.y - tile.h, a: tile.b, b: tile.a }))
    .reverse()
  return [...left, { x, y: -h / 2, w, h, a, b }, ...right]
}
