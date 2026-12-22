-- Migration 20261221000000: Reversi. One shared game row per household, the
-- same shape as pig_games: both members read and update it, realtime keeps
-- the two phones in sync, and the win tallies feed the mini games combined
-- score on the Us page. Reversi (Othello): the board is the 64-cell array
-- (0 empty, 1 black, 2 white), started_by is the side that began the game
-- (new games alternate it, so nobody plays black twice in a row), and
-- last_move records the freshest placement {player, cell, flips, passed} so
-- the waiting phone can ring the disc and say what happened.
-- Turn pushes reuse the connect4_push opt-in and the connect4-turn-push
-- edge function (game: 'reversi'), so no new profile column is needed.

create table public.reversi_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    board jsonb not null check (jsonb_typeof(board) = 'array' and jsonb_array_length(board) = 64),
    -- Which player (0 = player_one, 1 = the other) started this game; new games alternate it.
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    -- The last placement: {player, cell, flips, passed}. Null on a fresh
    -- game or after a reset.
    last_move jsonb,
    updated_at timestamptz not null default now()
);

-- Row level security: both members of the household share the row.
alter table public.reversi_games enable row level security;

create policy reversi_games_select_household
    on public.reversi_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy reversi_games_insert_household
    on public.reversi_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy reversi_games_update_household
    on public.reversi_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

-- Grant table privileges for the client role (RLS still applies on top of these).
grant select, insert, update on public.reversi_games to authenticated;
revoke all on public.reversi_games from anon, public;

-- Publish to realtime so each phone sees the other's moves live.
alter publication supabase_realtime add table public.reversi_games;