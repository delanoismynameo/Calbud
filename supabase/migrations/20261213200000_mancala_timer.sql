-- Migration 20261213200000: Mancala chess-style clock, the same shape as the
-- connect4_games timer: jsonb { seconds, times: [player one, player two],
-- last }, or SQL NULL when the game has no clock. Only the side to move's
-- clock runs; running out of time ends the game (the side to move loses), so
-- "timeout" joins the allowed statuses.

alter table public.mancala_games add column timer jsonb;

alter table public.mancala_games drop constraint mancala_games_status_check;
alter table public.mancala_games
    add constraint mancala_games_status_check
    check (status in ('playing', 'finished', 'timeout'));