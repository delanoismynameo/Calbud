import { describe, expect, it } from 'vitest'
import {
  cleanOwnWord, emptyDrawState, firstPoints, giveUpGuessing, isCloseGuess, isDrawState, isRightGuess, isStroke, makeGuess,
  maskWord, maxHints, openDrawing, pointCount, QUICK_GUESS_MS, quickMsLeft, sendDrawing, takeHint, type DrawState, type Stroke,
} from './drawRules'
import { dealWords, MAX_WORD_LENGTH, PACK_CHOICES, WORD_PACKS } from './drawWords'

const line: Stroke = { ink: 0, width: 1, points: [0, 0, 10, 10, 20, 20] }
const dot: Stroke = { ink: -1, width: 2, points: [5, 5] }
const T0 = Date.parse('2026-12-25T12:00:00Z')

// Player one has drawn `word`; player two has the drawing open.
const guessing = (word = 'house', level: 1 | 2 | 3 = 2, state = emptyDrawState(2, 0)): DrawState =>
  openDrawing(sendDrawing(state, word, level, [line])!, T0)!

describe('the words', () => {
  it('has no doubles, and every word can be guessed', () => {
    const all = Object.values(WORD_PACKS).flatMap((pack) => Object.values(pack).flat())
    expect(new Set(all.map((word) => word.toLowerCase())).size).toBe(all.length)
    for (const word of all) {
      expect(word.length).toBeLessThanOrEqual(MAX_WORD_LENGTH)
      expect(isRightGuess(word, word.toUpperCase())).toBe(true)
    }
  })

  it('no word counts as a right guess for another one', () => {
    const all = Object.values(WORD_PACKS).flatMap((pack) => Object.values(pack).flat())
    for (const word of all) expect(all.filter((guess) => isRightGuess(word, guess))).toEqual([word])
  })

  it('deals an easy, a medium and a hard word from every pack', () => {
    for (const pack of PACK_CHOICES.filter((choice) => choice !== 'ours')) {
      for (const random of [0, 0.5, 0.999, 1]) {
        expect(dealWords(pack, [], [], () => random).map((choice) => choice.level)).toEqual([1, 2, 3])
      }
    }
  })

  it('skips used words until there are no others', () => {
    const easy = WORD_PACKS.food[1]
    expect(dealWords('food', [], easy.slice(1), () => 0.7)[0].word).toBe(easy[0])
    expect(easy).toContain(dealWords('food', [], easy, () => 0.7)[0].word)
  })

  it('deals three different words of your own', () => {
    const choices = dealWords('ours', ['aa', 'bb', 'cc', 'dd'], ['aa'], () => 0)
    expect(choices.map((choice) => choice.word)).toEqual(['bb', 'cc', 'dd'])
    expect(dealWords('ours', ['aa'], [])).toHaveLength(1)
  })
})

describe('guesses', () => {
  it('ignores case, accents, punctuation, articles and a plural s', () => {
    expect(isRightGuess('Spider-Man', 'spiderman')).toBe(true)
    expect(isRightGuess('The Lion King', 'lion king')).toBe(true)
    expect(isRightGuess('apple', ' An Apple! ')).toBe(true)
    expect(isRightGuess('crème brûlée', 'creme brulee')).toBe(true)
    expect(isRightGuess('pancakes', 'pancake')).toBe(true)
    expect(isRightGuess('house', 'horse')).toBe(false)
    expect(isRightGuess('house', '  ')).toBe(false)
  })

  it('knows a near miss', () => {
    for (const near of ['horse', 'hous', 'hoouse']) expect(isCloseGuess('house', near)).toBe(true)
    expect(isCloseGuess('house', 'mouses')).toBe(false)
    expect(isCloseGuess('cat', 'bat')).toBe(false)
    expect(isCloseGuess('house', 'house')).toBe(false)
  })

  it('hides letters but not spaces, and hints show them one at a time', () => {
    expect(maskWord('hot dog', 0)).toEqual([null, null, null, ' ', null, null, null])
    expect(maskWord('hot dog', 1)[0]).toBe('h')
    for (const word of ['hot dog', 'house', 'Up', 'bee', 'Spider-Man']) {
      for (let hints = 0; hints <= maxHints(word); hints++) {
        const hidden = maskWord(word, hints).filter((char) => char === null).length
        expect(hidden).toBe(maskWord(word, 0).filter((char) => char === null).length - hints)
      }
    }
    expect(maxHints('Up')).toBe(1)
  })

  it('cleans your own words', () => {
    expect(cleanOwnWord('  our   first date ')).toBe('our first date')
    expect(cleanOwnWord('!')).toBeNull()
    expect(cleanOwnWord('x'.repeat(31))).toBeNull()
  })
})

describe('the drawing', () => {
  it('replays point by point', () => {
    expect(pointCount([line, dot])).toBe(4)
    expect(firstPoints([line, dot], 0)).toEqual([])
    expect(firstPoints([line, dot], 2)).toEqual([{ ...line, points: [0, 0, 10, 10] }])
    expect(firstPoints([line, dot], 4)).toEqual([line, dot])
  })

  it('rejects broken strokes', () => {
    expect(isStroke(line) && isStroke(dot)).toBe(true)
    expect(isStroke({ ...line, ink: 99 })).toBe(false)
    expect(isStroke({ ...line, points: [1] })).toBe(false)
    expect(isStroke({ ...line, points: ['1', 2] })).toBe(false)
  })
})

describe('a round', () => {
  it('sending passes the turn, and an empty drawing cannot be sent', () => {
    const start = emptyDrawState(2, 0)
    expect(sendDrawing(start, 'house', 1, [])).toBeNull()
    expect(sendDrawing(start, 'house', 1, [line])).toMatchObject({ phase: 'guess', turn: 1, word: 'house', used: ['house'] })
    expect(sendDrawing(guessing(), 'cat', 1, [line])).toBeNull()
  })

  it('a quick guess gives both the level, and the guesser one more', () => {
    const done = makeGuess(guessing('house', 2), 'House', T0 + 5000)!
    expect(done).toMatchObject({ scores: [2, 3], phase: 'draw', turn: 1, drawn: 1, word: null, status: 'playing' })
    expect(done.last_result).toEqual({ drawer: 0, word: 'house', guessed: true, drawerPoints: 2, guesserPoints: 3, quick: true })
  })

  it('a slow guess has no bonus, and hints cost a point each but never the last one', () => {
    const late = T0 + QUICK_GUESS_MS
    expect(quickMsLeft(guessing(), late)).toBe(0)
    expect(makeGuess(guessing('house', 3), 'house', late)!.scores).toEqual([3, 3])
    expect(makeGuess(takeHint(guessing('house', 3))!, 'house', late)!.scores).toEqual([3, 2])
    const hinted = takeHint(takeHint(guessing('house', 1))!)!
    expect(makeGuess(hinted, 'house', late)!.scores).toEqual([1, 1])
    expect(takeHint(hinted)).toBeNull()
  })

  it('wrong guesses are kept once, and giving up scores nothing', () => {
    const wrong = makeGuess(guessing(), 'castle', T0)!
    expect(wrong).toMatchObject({ guesses: ['castle'], phase: 'guess', turn: 1 })
    expect(makeGuess(wrong, 'Castle ', T0)).toBeNull()
    expect(giveUpGuessing(wrong)).toMatchObject({ scores: [0, 0], turn: 1, phase: 'draw', last_result: { guessed: false, word: 'house' } })
  })

  it('opening the drawing again does not restart the clock', () => {
    expect(openDrawing(guessing(), T0 + 9999)).toBeNull()
  })

  it('both draw the same number of times, then the higher score wins', () => {
    let state = emptyDrawState(2, 1)
    const drawers: number[] = []
    while (state.status === 'playing') {
      drawers.push(state.turn)
      state = sendDrawing(state, `word${drawers.length}`, 1, [line])!
      // Only player one ever guesses right, and quickly.
      state = state.turn === 0 ? makeGuess(openDrawing(state, T0)!, state.word!, T0)! : giveUpGuessing(state)!
      expect(isDrawState(JSON.parse(JSON.stringify(state)))).toBe(true)
    }
    expect(drawers).toEqual([1, 0, 1, 0])
    expect(state).toMatchObject({ scores: [4, 2], winner: 0, drawn: 4 })
    expect(sendDrawing(state, 'more', 1, [line])).toBeNull()
  })

  it('equal scores are a draw', () => {
    let state = emptyDrawState(2, 0)
    while (state.status === 'playing') state = giveUpGuessing(sendDrawing(state, 'house', 1, [line])!)!
    expect(state.winner).toBeNull()
  })

  it('isDrawState rejects malformed rows', () => {
    expect(isDrawState(guessing())).toBe(true)
    expect(isDrawState({ ...guessing(), word: null })).toBe(false)
    expect(isDrawState({ ...guessing(), strokes: [{}] })).toBe(false)
    expect(isDrawState(null)).toBe(false)
  })
})
