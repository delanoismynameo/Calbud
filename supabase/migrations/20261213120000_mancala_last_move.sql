-- Migration 20261213120000: Mancala last move. The mover records which pit it
-- just sowed and who moved ({ "pit": <slot>, "player": <0|1> }) so the OTHER
-- phone can replay the sow animation on arrival instead of swapping the board
-- in with no movement. Null for a fresh game or a reset. Table-level grants
-- from 20261213000000 already cover the column; realtime needs no change.

alter table public.mancala_games add column if not exists last_move jsonb;