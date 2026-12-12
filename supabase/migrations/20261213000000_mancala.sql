-- Migration 20261213000000: Mancala. One shared game row per household, the
-- same shape as connect4_games: both members read and update it, realtime
-- keeps the two phones in sync, and the win tallies feed the mini games
-- combined score on the Us page. Board is 14 slots (0-5 player one's pits,
-- 6 player one's store, 7-12 player two's pits, 13 player two's store).
-- Turn pushes reuse the connect4_push opt-in and the connect4-turn-push
-- edge function (game: 'mancala'), so no new profile column is needed.

create table public.mancala_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    board jsonb not null,
    -- Which player (0 = player_one, 1 = the other) started this game; new games alternate it.
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    updated_at timestamptz not null default now()
);

-- Row level security: both members of the household share the row.
alter table public.mancala_games enable row level security;

create policy mancala_games_select_household
    on public.mancala_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy mancala_games_insert_household
    on public.mancala_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy mancala_games_update_household
    on public.mancala_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

-- Grant table privileges for the client role (RLS still applies on top of these).
grant select, insert, update on public.mancala_games to authenticated;
revoke all on public.mancala_games from anon, public;

-- Publish to realtime so each phone sees the other's moves live.
alter publication supabase_realtime add table public.mancala_games;