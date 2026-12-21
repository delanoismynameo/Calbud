-- Migration 20261220000000: Pig. One shared game row per household, the
-- same shape as mancala_games: both members read and update it, realtime
-- keeps the two phones in sync, and the win tallies feed the mini games
-- combined score on the Us page. Pig is the push-your-luck dice game: the
-- scores are the two banked totals ([player one, player two]), turn_total is
-- the points rolled this turn but not banked yet, and last_action records
-- the freshest roll or hold so the waiting phone can say what happened.
-- Turn pushes reuse the connect4_push opt-in and the connect4-turn-push
-- edge function (game: 'pig'), so no new profile column is needed.

create table public.pig_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    scores jsonb not null check (jsonb_typeof(scores) = 'array' and jsonb_array_length(scores) = 2),
    turn_total int not null default 0 check (turn_total >= 0),
    -- Which player (0 = player_one, 1 = the other) started this game; new games alternate it.
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    -- The last roll or hold: {player, value, busted, banked}. Null on a
    -- fresh game or after a reset.
    last_action jsonb,
    updated_at timestamptz not null default now()
);

-- Row level security: both members of the household share the row.
alter table public.pig_games enable row level security;

create policy pig_games_select_household
    on public.pig_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy pig_games_insert_household
    on public.pig_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy pig_games_update_household
    on public.pig_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

-- Grant table privileges for the client role (RLS still applies on top of these).
grant select, insert, update on public.pig_games to authenticated;
revoke all on public.pig_games from anon, public;

-- Publish to realtime so each phone sees the other's moves live.
alter publication supabase_realtime add table public.pig_games;