// The words for Draw & Guess, by pack and by how hard they are to draw. A
// word is worth its level in points to the drawer: easy 1, medium 2, hard 3.

export type WordLevel = 1 | 2 | 3
export type WordPack = 'things' | 'food' | 'animals' | 'movies' | 'doing'

export const WORD_PACKS: Record<WordPack, Record<WordLevel, string[]>> = {
  things: {
    1: ['house', 'sun', 'tree', 'car', 'key', 'ball', 'book', 'bed', 'cup', 'hat', 'star', 'clock', 'chair', 'shoe', 'umbrella', 'balloon'],
    2: ['backpack', 'bicycle', 'candle', 'lighthouse', 'guitar', 'headphones', 'ladder', 'mailbox', 'rocket', 'scissors', 'snowman', 'suitcase', 'tent', 'toothbrush', 'treasure chest', 'windmill'],
    3: ['alarm clock', 'black hole', 'chandelier', 'compass', 'escalator', 'fire hydrant', 'fireworks', 'hourglass', 'parachute', 'roller coaster', 'satellite', 'shadow', 'sewing machine', 'time machine', 'traffic jam', 'vacuum cleaner'],
  },
  food: {
    1: ['apple', 'banana', 'carrot', 'cheese', 'cookie', 'donut', 'egg', 'grapes', 'ice cream', 'pizza', 'cake', 'bread', 'cherry', 'lollipop', 'watermelon'],
    2: ['avocado', 'burrito', 'cupcake', 'french fries', 'hamburger', 'hot dog', 'milkshake', 'pancakes', 'pineapple', 'popcorn', 'pretzel', 'sandwich', 'spaghetti', 'sushi', 'taco', 'waffle'],
    3: ['barbecue', 'caesar salad', 'cinnamon roll', 'cotton candy', 'fortune cookie', 'garlic bread', 'gingerbread house', 'grilled cheese', 'guacamole', 'lasagna', 'maple syrup', 'mashed potatoes', 'peanut butter', 'smoothie', 'trail mix'],
  },
  animals: {
    1: ['bee', 'bird', 'cat', 'cow', 'dog', 'duck', 'fish', 'frog', 'mouse', 'pig', 'rabbit', 'snail', 'snake', 'spider', 'turtle'],
    2: ['butterfly', 'camel', 'crab', 'dolphin', 'elephant', 'giraffe', 'hedgehog', 'kangaroo', 'lion', 'octopus', 'owl', 'penguin', 'shark', 'squirrel', 'unicorn', 'zebra'],
    3: ['anteater', 'armadillo', 'beaver', 'chameleon', 'cheetah', 'flamingo', 'gorilla', 'hippopotamus', 'jellyfish', 'lobster', 'ostrich', 'platypus', 'praying mantis', 'raccoon', 'sloth', 'walrus'],
  },
  movies: {
    1: ['Bambi', 'Finding Nemo', 'Frozen', 'Jaws', 'King Kong', 'Shrek', 'Spider-Man', 'Star Wars', 'The Lion King', 'Titanic', 'Up'],
    2: ['Aladdin', 'Batman', 'Ghostbusters', 'Harry Potter', 'Home Alone', 'Jurassic Park', 'Moana', 'Monsters Inc', 'Pinocchio', 'Ratatouille', 'The Little Mermaid', 'Toy Story'],
    3: ['Avatar', 'Back to the Future', 'Despicable Me', 'Encanto', 'Indiana Jones', 'Inside Out', 'Mission Impossible', 'Night at the Museum', 'Pirates of the Caribbean', 'The Matrix', 'The Wizard of Oz', 'Top Gun'],
  },
  doing: {
    1: ['sleeping', 'running', 'swimming', 'eating', 'crying', 'fishing', 'jumping', 'reading', 'singing', 'kissing', 'driving'],
    2: ['bowling', 'camping', 'cooking', 'dancing', 'gardening', 'ice skating', 'juggling', 'painting', 'skiing', 'sneezing', 'surfing', 'texting', 'yoga'],
    3: ['babysitting', 'daydreaming', 'getting a haircut', 'hide and seek', 'karaoke', 'moving house', 'procrastinating', 'sleepwalking', 'snoring', 'sunbathing', 'tug of war', 'waiting in line', 'window shopping'],
  },
}

// The packs a drawer can pick from: everything, one pack, or your own words.
export const PACK_CHOICES = ['mixed', 'things', 'food', 'animals', 'movies', 'doing', 'ours'] as const
export type PackChoice = (typeof PACK_CHOICES)[number]

export interface WordChoice {
  word: string
  level: WordLevel
}

// Your own words have no level of their own, so each counts as medium.
export const OWN_WORD_LEVEL: WordLevel = 2
export const MIN_OWN_WORDS = 3
export const MAX_OWN_WORDS = 100
export const MAX_WORD_LENGTH = 30

// Three words to choose from: easy, medium and hard, or three of your own.
// Words used lately are skipped as long as there are others.
export function dealWords(pack: PackChoice, own: string[], used: string[], random: () => number = Math.random): WordChoice[] {
  const pickFrom = (words: string[], taken: string[] = []): string | undefined => {
    const open = words.filter((word) => !taken.includes(word))
    const fresh = open.filter((word) => !used.includes(word))
    const pool = fresh.length > 0 ? fresh : open
    return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
  }
  if (pack === 'ours') {
    const picked: string[] = []
    for (let i = 0; i < 3; i++) {
      const word = pickFrom(own, picked)
      if (word !== undefined) picked.push(word)
    }
    return picked.map((word) => ({ word, level: OWN_WORD_LEVEL }))
  }
  const packs = pack === 'mixed' ? Object.values(WORD_PACKS) : [WORD_PACKS[pack]]
  return ([1, 2, 3] as const).flatMap((level) => {
    const word = pickFrom(packs.flatMap((words) => words[level]))
    return word === undefined ? [] : [{ word, level }]
  })
}
