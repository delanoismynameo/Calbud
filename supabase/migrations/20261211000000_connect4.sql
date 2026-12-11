-- Migration 20261211000000: Connect Four. One shared game row per household,
-- read and updated by both members; realtime keeps the two phones in sync.

create table public.connect4_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    -- 42 cells, row-major, top row first; 0 = player one, 1 = player two, null = empty.
    cells jsonb not null,
    -- Which player (0 = player_one, 1 = the other) started this game; new games alternate it.
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'won', 'draw')),
    winner int check (winner in (0, 1)),
    win_line jsonb,
    updated_at timestamptz not null default now()
);

-- Row level security: both members of the household share the row.
alter table public.connect4_games enable row level security;

create policy connect4_games_select_household
    on public.connect4_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy connect4_games_insert_household
    on public.connect4_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy connect4_games_update_household
    on public.connect4_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

-- Grant table privileges for the client role (RLS still applies on top of these).
grant select, insert, update on public.connect4_games to authenticated;
revoke all on public.connect4_games from anon, public;

-- Publish to realtime so each phone sees the other's drops live.
alter publication supabase_realtime add table public.connect4_games;