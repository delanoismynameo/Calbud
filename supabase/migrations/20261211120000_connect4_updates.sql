-- Migration 20261211120000: Connect Four updates. Win tallies per player
-- (0 = player_one, 1 = the other) and per-player disc colours chosen inside
-- the game, so the two phones always agree on colours too.

alter table public.connect4_games
    add column wins_one int not null default 0 check (wins_one >= 0),
    add column wins_two int not null default 0 check (wins_two >= 0),
    -- {"0": "#hex", "1": "#hex"}; missing keys mean "derive from the Calbud colours".
    add column colors jsonb not null default '{}'::jsonb;