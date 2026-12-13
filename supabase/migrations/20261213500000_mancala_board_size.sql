-- Migration 20261213500000: Mancala board size. The zigzag boards share the
-- classic slot counts (14 / 18), so the layout travels on this column:
-- 'zigzag' or 'zigzagSuper' for the four-section boards, null or absent for
-- the classic boards, which the app still reads from the board's own length.
-- The client only writes the column on zigzag games, so classic games keep
-- working before this migration is applied. Table-level grants from
-- 20261213000000 already cover the column; realtime needs no change.

alter table public.mancala_games add column if not exists board_size text;