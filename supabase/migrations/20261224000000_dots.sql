-- Migration 20261224000000: Dots & Boxes. One shared game row per household,
-- the same shape as reversi_games: both members read and update it, realtime
-- keeps the two phones in sync, and the win tallies feed the mini games
-- combined score on the Us page. Dots & Boxes on a 5 x 5 grid of squares:
-- `lines` is the 60-line array (0 unclaimed, 1 player 0, 2 player 1: 30
-- horizontal then 30 vertical, see src/game/dotsRules.ts) and `boxes` the
-- 25-square array of owners. started_by is the player who began the game
-- (new games alternate it, so nobody starts twice in a row), and last_move
-- records the freshest line {player, line, captured} so the waiting phone
-- can ring it and say what happened.
-- Turn pushes reuse the connect4_push opt-in and the connect4-turn-push
-- edge function (game: 'dots'), so no new profile column is needed.

create table public.dots_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) = 60),
    boxes jsonb not null check (jsonb_typeof(boxes) = 'array' and jsonb_array_length(boxes) = 25),
    -- Which player (0 = player_one, 1 = the other) started this game; new games alternate it.
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    -- The last line drawn: {player, line, captured}. Null on a fresh game
    -- or after a reset.
    last_move jsonb,
    updated_at timestamptz not null default now()
);

-- Row level security: both members of the household share the row.
alter table public.dots_games enable row level security;

create policy dots_games_select_household
    on public.dots_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy dots_games_insert_household
    on public.dots_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy dots_games_update_household
    on public.dots_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

-- Grant table privileges for the client role (RLS still applies on top of these).
grant select, insert, update on public.dots_games to authenticated;
revoke all on public.dots_games from anon, public;

-- Publish to realtime so each phone sees the other's moves live.
alter publication supabase_realtime add table public.dots_games;
