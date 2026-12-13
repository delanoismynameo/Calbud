# Mini games polish

## Quick wins (shared)

- [x] 13. **Code health first** — extract the near-identical pieces from `ConnectFour.tsx` and `Mancala.tsx` (Alerts panel, `toggleSound`, `togglePush`, `persist`, mode chip, scorecard logic, ~150 duplicated lines) into shared components/hooks. Do this BEFORE adding features to both.
- [x] 14. **One header for both games** — single row `[← Back] [••• Options] [mode]` with the game name right (`text-lg` on phones, `2xl` from 640px up). Connect Four's Options card folds disc colors, game clock and turn alerts into one panel; Mancala's ••• opens the Turn alerts card.
- [x] 1. **GameResult a11y + feel** (`GameResult.tsx`)
  - Autofocus "Play again", Escape closes, focus trap in the modal.
  - Win moment: confetti/sparkle burst or gold pulse on win.
  - Floating "Result" pill after "See the board" dismisses, so the card can come back.
  - Standardize the detail line: always the win tally (Mancala currently shows the store score).
- [x] 2. **Hub shows game state** (`MiniGames.tsx`)
  - Badge per row: "Your turn" / "<name>'s turn" / "In progress" (both rows are already fetched).
  - Bold score chips; shorten the unplayed empty state.
  - Optional: tiny board thumbnails on the cards.

## Connect Four

- [x] 3. Dim non-winning discs when a line wins.
- [x] 4. Aim affordance: ghost disc at the top of the hovered/pressed column.
- [x] 5. Disc-drop sound (short thud, opt-in under the same sound flag).
- [x] 6. Low-time warning: flash the active clock red under ~20 s.

## Mancala

- [x] 7. Highlight movable pits on your turn (subtle ring/glow).
- [x] 8. Animate/pulse the store score when seeds land.
- [x] 9. Optional chess-style clock (biggest item here).
- [x] 10. Sow sound: tick per landing marble (same opt-in).

## Both (bigger)

- [x] 11. Computer difficulty ("Chill / Savy") for both AIs.
- [x] 12. Disconnect indicator ("Bob's offline").

Suggested order: 13 -> 1 -> 2 -> 3, 4, 7, 8 -> one big item (9 or 11).
