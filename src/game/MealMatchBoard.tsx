import { MEAL_MATCH_FOODS, type MealMatchPlayer, type MealMatchState } from './mealMatchRules'

interface Props {
  state: MealMatchState
  myPlayer: MealMatchPlayer
  rivalName: string
  canPlay: boolean
  onFlip: (card: number) => void
}

// The card grid is presentational; all turn and scoring decisions stay in the
// tested rules. Matched pairs stay face up so the final board is readable.
export default function MealMatchBoard({ state, myPlayer, rivalName, canPlay, onFlip }: Props) {
  return (
    <div className="max-w-sm mx-auto grid grid-cols-4 gap-2" aria-label="Meal Match cards">
      {state.foods.map((food, card) => {
        const owner = state.matched[card]
        const faceUp = owner !== null || state.selected.includes(card)
        const foodInfo = MEAL_MATCH_FOODS[food]
        const label = faceUp
          ? `${foodInfo.label}${owner === null ? '' : owner === myPlayer ? ', matched by you' : `, matched by ${rivalName}`}`
          : `Card ${card + 1}, face down`
        return (
          <button
            key={card}
            type="button"
            disabled={!canPlay || owner !== null}
            onClick={() => { onFlip(card) }}
            aria-label={label}
            aria-pressed={state.selected.includes(card)}
            className={`relative aspect-square rounded-2xl border-2 shadow-card disabled:cursor-default ${
              faceUp
                ? owner !== null ? 'bg-coral-light border-ink text-ink' : 'bg-card border-ink text-ink'
                : 'bg-game-accent border-game-accent text-white'
            }`}>
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 p-1">
              {faceUp ? (
                <>
                  <span aria-hidden="true" className="text-2xl leading-none">{foodInfo.emoji}</span>
                  <span className="text-[10px] font-bold leading-tight">{foodInfo.label}</span>
                  {owner !== null && <span aria-hidden="true" className="text-xs font-extrabold">✓</span>}
                </>
              ) : (
                <span aria-hidden="true" className="text-2xl font-extrabold">?</span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
