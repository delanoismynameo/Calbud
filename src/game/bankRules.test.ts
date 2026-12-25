import { describe, expect, it } from 'vitest'
import { computerBanks } from './bankComputer'
import { BANK_ROUNDS, bankPot, emptyBankState, isBankAction, isBankState, passBank, rollBank, type BankState } from './bankRules'
import { other, rollDice, type Player } from './pigRules'

const state = (change: Partial<BankState> = {}): BankState => ({ ...emptyBankState(), ...change })
// Past the safe rolls, player one holding the dice.
const open = (change: Partial<BankState> = {}): BankState => state({ rolls: 3, pot: 100, ...change })

describe('Bank: the three safe rolls', () => {
  it('a 7 adds 70, and by the house rule so does any double', () => {
    expect(rollBank(state(), [3, 4], 10, 0)!.state.pot).toBe(70)
    for (const face of [1, 2, 3, 4, 5, 6]) {
      expect(rollBank(state({ rolls: 2, pot: 9, turn: 0 }), [face, face], 10, 0)!.state.pot).toBe(79)
    }
    expect(rollBank(state(), [6, 5], 10, 0)!.state.pot).toBe(11)
  })

  it('the dice pass by themselves, and the third roll opens banking', () => {
    const one = rollBank(state(), [6, 5], 10, 0)!.state
    expect(one).toMatchObject({ turn: 1, rolled: false, rolls: 1 })
    expect(bankPot(one, null, 10, 0)).toBeNull()
    const two = rollBank(one, [6, 5], 10, 0)!.state
    const three = rollBank(two, [6, 5], 10, 0)!.state
    expect(three).toMatchObject({ turn: 0, rolled: true, rolls: 3, pot: 33 })
    expect(rollBank(three, [6, 5], 10, 0)).toBeNull()
    expect(passBank(three, null)!.state).toMatchObject({ turn: 1, rolled: false, pot: 33 })
  })
})

describe('Bank: after the safe rolls', () => {
  it('a double doubles the pot, other sums add up', () => {
    expect(rollBank(open(), [2, 2], 10, 0)!.state).toMatchObject({ pot: 200, turn: 0, rolled: true })
    expect(rollBank(open(), [6, 5], 10, 0)!.state.pot).toBe(111)
  })

  it('a 7 ends the round: banked points stay, the pot is gone, the other player starts', () => {
    const result = rollBank(open({ scores: [40, 90], banked: [false, true] }), [3, 4], 10, 0)!
    expect(result.action.busted).toBe(true)
    expect(result.state).toEqual({ scores: [40, 90], pot: 0, rolls: 0, round: 2, banked: [false, false], turn: 1, rolled: false })
  })

  it('banking copies the pot, and the other player goes on alone', () => {
    const banked = bankPot(open({ scores: [5, 0] }), null, 10, 0)!.state
    expect(banked).toMatchObject({ scores: [105, 0], pot: 100, banked: [true, false], turn: 1, rolled: false })
    // Alone: no pass needed, the dice stay.
    const rolled = rollBank(banked, [6, 5], 10, 0)!.state
    expect(rolled).toMatchObject({ turn: 1, rolled: false, pot: 111 })
    expect(bankPot(rolled, null, 10, 0)!.state).toMatchObject({ scores: [105, 111], round: 2, pot: 0, turn: 1 })
  })

  it('the last round ends the game, higher score wins, equal is a draw', () => {
    const last = open({ round: 5, banked: [false, true], scores: [0, 100] })
    expect(bankPot(last, null, 5, 0)).toMatchObject({ finished: true, winner: null })
    expect(rollBank(last, [1, 6], 5, 0)).toMatchObject({ finished: true, winner: 1 })
    expect(bankPot({ ...last, pot: 101 }, null, 5, 0)).toMatchObject({ finished: true, winner: 0 })
  })

  it('isBankState and isBankAction reject malformed values', () => {
    expect(isBankState(open())).toBe(true)
    expect(isBankState({ ...open(), pot: -1 })).toBe(false)
    expect(isBankState({ ...open(), banked: [true] })).toBe(false)
    expect(isBankState(null)).toBe(false)
    const { action } = rollBank(open(), [2, 2], 10, 0)!
    expect(isBankAction(action)).toBe(true)
    expect(isBankAction({ ...action, dice: [0, 7] })).toBe(false)
  })
})

// Plays Savy against Chill; true when Savy won.
function savyWins(rounds: number, savy: Player, startedBy: Player): boolean {
  let game = emptyBankState(startedBy)
  for (;;) {
    const result = computerBanks(game, game.turn === savy ? 'savy' : 'chill', rounds)
      ? bankPot(game, null, rounds, startedBy)
      : game.rolled ? passBank(game, null) : rollBank(game, [rollDice(1)[0], rollDice(1)[0]], rounds, startedBy)
    if (!result) throw new Error('stuck')
    expect(isBankState(result.state)).toBe(true)
    if (result.finished) {
      expect(result.state.round).toBe(rounds)
      return result.winner === savy
    }
    // The dice are always with someone still in the round.
    expect(result.state.banked[result.state.turn]).toBe(false)
    game = result.state
  }
}

describe('the Bank computer', () => {
  it.each(BANK_ROUNDS)('%i rounds reach a proper end', (rounds) => {
    for (let i = 0; i < 20; i++) savyWins(rounds, i % 2 === 0 ? 0 : 1, 0)
  })

  it('never settles for a losing pot in the last round once you are out', () => {
    const last = open({ round: 10, turn: 1, scores: [500, 100], banked: [true, false], pot: 390 })
    expect(computerBanks(last, 'savy', 10)).toBe(false)
    expect(computerBanks({ ...last, pot: 401 }, 'savy', 10)).toBe(true)
  })

  it('Savy beats Chill', () => {
    let wins = 0
    for (let i = 0; i < 600; i++) {
      const savy: Player = i % 2 === 0 ? 0 : 1
      if (savyWins(10, savy, i % 4 < 2 ? savy : other(savy))) wins++
    }
    expect(wins).toBeGreaterThan(330)
  })
})
