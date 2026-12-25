import { useState } from 'react'
import { cleanOwnWord, normalizeGuess } from './drawRules'
import { MAX_OWN_WORDS, MAX_WORD_LENGTH, MIN_OWN_WORDS } from './drawWords'

// The household's own words for Draw & Guess: add one, or tap one to remove
// it. Both players share the list.
interface Props {
  words: string[]
  disabled: boolean
  onChange: (words: string[]) => void
}

export function OwnWords({ words, disabled, onChange }: Props) {
  const [text, setText] = useState('')
  const word = cleanOwnWord(text)
  const known = word !== null && words.some((other) => normalizeGuess(other) === normalizeGuess(word))
  const full = words.length >= MAX_OWN_WORDS

  return (
    <div className="space-y-2 text-left">
      <p className="text-sm font-semibold text-ink">Our words</p>
      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault()
          if (word === null || known || full || disabled) return
          onChange([...words, word])
          setText('')
        }}>
        <input
          type="text"
          value={text}
          onChange={(event) => { setText(event.target.value) }}
          maxLength={MAX_WORD_LENGTH}
          aria-label="Add a word"
          placeholder="Inside jokes, places, people…"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-xl border border-line bg-card px-3 py-1.5 text-base text-ink placeholder:text-muted"
        />
        <button
          type="submit"
          disabled={disabled || word === null || known || full}
          className="rounded-xl bg-game-accent px-3 py-1.5 text-sm font-bold text-white shadow-card disabled:opacity-60">
          Add
        </button>
      </form>
      <p className="text-xs text-muted">
        {known
          ? 'That word is already on the list.'
          : full
            ? 'The list is full. Remove a word to add another.'
            : words.length < MIN_OWN_WORDS
              ? `Add at least ${MIN_OWN_WORDS} to play with them. You both see this list.`
              : 'You both see this list. Tap a word to remove it.'}
      </p>
      {words.length > 0 && (
        <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
          {words.map((each) => (
            <button
              key={each}
              type="button"
              disabled={disabled}
              aria-label={`Remove ${each}`}
              onClick={() => { onChange(words.filter((other) => other !== each)) }}
              className="rounded-full bg-coral-light px-2.5 py-1 text-xs font-semibold text-ink disabled:opacity-60">
              {each} <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
