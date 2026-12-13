-- Migration 20261213500000: Mancala board size. The zigzag boards are four
-- columns of pits with a store slot in the middle of each column (28 slots
-- standard, 36 super); the length already identifies them, but the column
-- keeps the layout explicit: 'zigzag' / 'zigzagSuper' on those rows, null or
-- absent on the classic boards, which the app still reads from the board's
-- own length. The client only writes the column on zigzag games, so classic
-- games keep working before this migration is applied. Table-level grants
-- from 20261213000000 already cover the column; realtime needs no change.

alter table public.mancala_games add column if not exists board_size text;