-- Migration 20261213300000: Connect Four last move. The mover records the
-- column it just dropped in and who dropped it ({ "col": <0-6>, "player":
-- <0|1> }) so both phones can ring the disc that landed last — the move to
-- spot when you come back to a game that moved while you were away. Null for
-- a fresh game or a reset. The table-level grants from 20261211000000 cover
-- the column; realtime needs no change.

alter table public.connect4_games add column if not exists last_move jsonb;