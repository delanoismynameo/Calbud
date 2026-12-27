import type { FoodResult } from './types'

export const COOKING_WORDS = ['steamed', 'boiled', 'grilled', 'baked', 'roasted', 'fried', 'broiled', 'sauteed', 'poached', 'cooked', 'raw']

const split = (text: string): string[] => text.toLowerCase().split(/[^a-z]/).filter(w => w.length > 0)

// One spelling for a word and its plural. 'berries' could come from 'berry' and 'brownies' from
// 'brownie', and the spelling doesn't tell which, so every -ie ending becomes -y: 'brownie' and
// 'brownies' both give 'browny'. Never shown to anyone, only compared.
function stem(w: string): string {
  const one = w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w
  return one.length > 3 && one.endsWith('ie') ? one.slice(0, -2) + 'y' : one
}

export function words(text: string): string[] {
  return split(text).map(stem)
}

// True when every word of `query` starts a word of `text`. The letters as typed count too, so a
// half-typed word ('berri', 'cooki') finds its food just like the finished one.
export function startsWords(query: string, text: string): boolean {
  const typed = split(query)
  if (typed.length === 0) return false
  const names = split(text)
  return typed.every(q => names.some(n => n.startsWith(q) || stem(n).startsWith(stem(q))))
}

export function splitQuery(query: string): { core: string; methods: string[] } {
  const pieces = query.toLowerCase().trim().split(/\s+/).filter(p => p.length > 0)
  const methods: string[] = []
  const seen = new Set<string>()
  const core: string[] = []

  for (const piece of pieces) {
    if (COOKING_WORDS.includes(piece)) {
      if (!seen.has(piece)) {
        methods.push(piece)
        seen.add(piece)
      }
    } else {
      core.push(piece)
    }
  }

  if (core.length === 0) {
    return { core: query.trim().toLowerCase(), methods: [] }
  }

  return { core: core.join(' '), methods }
}

export function matchScore(food: FoodResult, query: string): number {
  const nameWords = new Set(words(food.name + ' ' + (food.brand ?? '')))
  const { core, methods } = splitQuery(query)

  let score = 0

  // +2 for each distinct word in words(core) that is in nameWords
  const coreWordSet = new Set(words(core))
  for (const w of coreWordSet) {
    if (nameWords.has(w)) {
      score += 2
    }
  }

  // +2 for each word in methods that is in nameWords
  for (const m of methods) {
    if (nameWords.has(m)) {
      score += 2
    }
  }

  // +1 bonus: methods not empty, none matched, methods doesn't include 'raw', nameWords has 'cooked'
  if (methods.length > 0
    && !methods.some(m => nameWords.has(m))
    && !methods.includes('raw')
    && nameWords.has('cooked')) {
    score += 1
  }

  return score
}

export function rankResults(results: FoodResult[], query: string): FoodResult[] {
  const scored = results.map((r, i) => ({ r, i, score: matchScore(r, query) }))
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return a.i - b.i // stable sort: ties keep input order
  })
  return scored.map(s => s.r)
}
