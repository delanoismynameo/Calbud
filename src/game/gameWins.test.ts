import { describe, expect, it } from 'vitest'
import { combinedWins } from './gameWins'

const ME = 'me-1'
const PARTNER = 'partner-1'

describe('combinedWins', () => {
  it('returns null when nobody is signed in or there is no partner', () => {
    expect(combinedWins([], null, PARTNER)).toBeNull()
    expect(combinedWins([], ME, null)).toBeNull()
  })

  it('returns null when no game has been started yet', () => {
    expect(combinedWins([null, undefined], ME, PARTNER)).toBeNull()
  })

  it('adds the tallies of every game, mapped to the right person', () => {
    const games = [
      { player_one: ME, wins_one: 3, wins_two: 1 }, // Connect Four
      { player_one: PARTNER, wins_one: 2, wins_two: 4 }, // Mancala, started by the partner
    ]
    // Connect Four: 3–1 for me. Mancala was started by the partner, so my
    // wins are its wins_two: 4–2 for me. Combined: 7–3.
    expect(combinedWins(games, ME, PARTNER)).toEqual([7, 3])
    expect(combinedWins(games, PARTNER, ME)).toEqual([3, 7])
  })

  it('counts games whose player_one is neither person as zero', () => {
    const games = [{ player_one: 'someone-else', wins_one: 9, wins_two: 9 }]
    expect(combinedWins(games, ME, PARTNER)).toEqual([0, 0])
  })
})