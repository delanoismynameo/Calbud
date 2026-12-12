-- Migration 20261212000000: Connect Four chess-style clock.
-- timer jsonb: { seconds, times: [player one, player two], last } — the clock
-- state both phones share, or SQL NULL when the game has no clock.

alter table public.connect4_games add column timer jsonb;

-- Running out of time ends the game, so "timeout" joins the allowed statuses.
alter table public.connect4_games drop constraint connect4_games_status_check;
alter table public.connect4_games
    add constraint connect4_games_status_check
    check (status in ('playing', 'won', 'draw', 'timeout'));