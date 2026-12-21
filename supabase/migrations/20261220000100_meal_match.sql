-- Meal Match: one shared food-memory game row per household. The card arrays
-- are jsonb so the rules can evolve without changing the row shape.
create table public.meal_match_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    foods jsonb not null,
    matched jsonb not null,
    selected jsonb not null default '[]'::jsonb,
    awaiting boolean not null default false,
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    last_move jsonb,
    updated_at timestamptz not null default now()
);

alter table public.meal_match_games enable row level security;

create policy meal_match_games_select_household
    on public.meal_match_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy meal_match_games_insert_household
    on public.meal_match_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy meal_match_games_update_household
    on public.meal_match_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

grant select, insert, update on public.meal_match_games to authenticated;
revoke all on public.meal_match_games from anon, public;

alter publication supabase_realtime add table public.meal_match_games;
