-- Migration 20261224000000: four mini games in one file: Dots & Boxes, Tic Tac
-- Toe, Gomoku and Dominoes. Each has one shared row per household, the same
-- shape as reversi_games: both members read and update it, realtime keeps the
-- two phones in sync, and the wins feed the combined score on the Us page.
-- In every table: turn, started_by and winner are 0 (player_one) or 1 (the
-- other); started_by alternates between games; last_move is the latest action
-- (null on a fresh board) so the waiting phone can mark it and say what
-- happened. Turn pushes reuse the connect4_push opt-in and the
-- connect4-turn-push edge function, so no new profile column is needed.

-- Dots & Boxes, 5 x 5 squares: 60 lines (30 horizontal, then 30 vertical) and
-- 25 squares, each 0 unclaimed, 1 player 0, 2 player 1.
create table public.dots_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) = 60),
    boxes jsonb not null check (jsonb_typeof(boxes) = 'array' and jsonb_array_length(boxes) = 25),
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    last_move jsonb,
    updated_at timestamptz not null default now()
);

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

grant select, insert, update on public.dots_games to authenticated;
revoke all on public.dots_games from anon, public;

alter publication supabase_realtime add table public.dots_games;

-- Tic Tac Toe: nine cells, 0 empty, 1 player 0, 2 player 1.
create table public.tic_tac_toe_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    board jsonb not null check (jsonb_typeof(board) = 'array' and jsonb_array_length(board) = 9),
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    last_move jsonb,
    updated_at timestamptz not null default now()
);

alter table public.tic_tac_toe_games enable row level security;

create policy tic_tac_toe_games_select_household
    on public.tic_tac_toe_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy tic_tac_toe_games_insert_household
    on public.tic_tac_toe_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy tic_tac_toe_games_update_household
    on public.tic_tac_toe_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

grant select, insert, update on public.tic_tac_toe_games to authenticated;
revoke all on public.tic_tac_toe_games from anon, public;

alter publication supabase_realtime add table public.tic_tac_toe_games;

-- Gomoku: a 10 x 10 board, row by row, 0 empty, 1 player 0, 2 player 1.
create table public.gomoku_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    board jsonb not null check (jsonb_typeof(board) = 'array' and jsonb_array_length(board) = 100),
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    last_move jsonb,
    updated_at timestamptz not null default now()
);

alter table public.gomoku_games enable row level security;

create policy gomoku_games_select_household
    on public.gomoku_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy gomoku_games_insert_household
    on public.gomoku_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy gomoku_games_update_household
    on public.gomoku_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

grant select, insert, update on public.gomoku_games to authenticated;
revoke all on public.gomoku_games from anon, public;

alter publication supabase_realtime add table public.gomoku_games;

-- Dominoes, double-six set. Tiles are [a, b] pairs: the two hands, the pile
-- still to draw from, and the chain on the table from left to right. opener is
-- the chain index of the first tile played, which the board is drawn around.
create table public.dominoes_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    hands jsonb not null check (jsonb_typeof(hands) = 'array' and jsonb_array_length(hands) = 2),
    pile jsonb not null check (jsonb_typeof(pile) = 'array'),
    chain jsonb not null check (jsonb_typeof(chain) = 'array'),
    opener int not null default 0 check (opener >= 0),
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    last_move jsonb,
    updated_at timestamptz not null default now()
);

alter table public.dominoes_games enable row level security;

create policy dominoes_games_select_household
    on public.dominoes_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy dominoes_games_insert_household
    on public.dominoes_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy dominoes_games_update_household
    on public.dominoes_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

grant select, insert, update on public.dominoes_games to authenticated;
revoke all on public.dominoes_games from anon, public;

alter publication supabase_realtime add table public.dominoes_games;
