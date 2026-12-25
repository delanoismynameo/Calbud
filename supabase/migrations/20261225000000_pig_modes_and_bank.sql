-- Migration 20261225000000: Pig modes and the Bank game.
--
-- Pig gets a mode and a target score. Games in progress stay classic, to 100.
alter table public.pig_games
    add column mode text not null default 'classic' check (mode in ('classic', 'two-dice', 'big', 'hog', 'safe')),
    add column target int not null default 100 check (target in (50, 100, 200));

-- Bank: one shared game row per household, the same shape as the other mini
-- games. pot is the points everyone shares this round, rolls how often the
-- dice were thrown in it, banked who already took the pot and sits out, and
-- rolled whether the player to move still has to bank or pass after a roll.
-- Turn pushes reuse the connect4_push opt-in and the connect4-turn-push edge
-- function (game: 'bank').
create table public.bank_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    scores jsonb not null check (jsonb_typeof(scores) = 'array' and jsonb_array_length(scores) = 2),
    -- A pot that keeps doubling outgrows an int.
    pot bigint not null default 0 check (pot >= 0),
    rolls int not null default 0 check (rolls >= 0),
    round int not null default 1 check (round >= 1),
    rounds int not null default 10 check (rounds in (5, 10, 15, 20)),
    banked jsonb not null default '[false, false]' check (jsonb_typeof(banked) = 'array' and jsonb_array_length(banked) = 2),
    rolled boolean not null default false,
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    -- The last roll, pass or bank: {player, kind, dice, points, busted}.
    last_action jsonb,
    updated_at timestamptz not null default now()
);

alter table public.bank_games enable row level security;

create policy bank_games_select_household
    on public.bank_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy bank_games_insert_household
    on public.bank_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy bank_games_update_household
    on public.bank_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

grant select, insert, update on public.bank_games to authenticated;
revoke all on public.bank_games from anon, public;

alter publication supabase_realtime add table public.bank_games;
