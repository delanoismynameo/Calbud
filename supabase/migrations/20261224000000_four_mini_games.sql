-- Migration 20261224000000: four mini games in one file: Dots & Boxes, Tic Tac
-- Toe, Gomoku and Dominoes, plus new board sizes and a mode for Reversi (at
-- the end). Each new game has one shared row per household, the same
-- shape as reversi_games: both members read and update it, realtime keeps the
-- two phones in sync, and the wins feed the combined score on the Us page.
-- In every table: turn, started_by and winner are 0 (player_one) or 1 (the
-- other); started_by alternates between games; last_move is the latest action
-- (null on a fresh board) so the waiting phone can mark it and say what
-- happened. Turn pushes reuse the connect4_push opt-in and the
-- connect4-turn-push edge function, so no new profile column is needed.

-- Dots & Boxes, 4, 5 or 7 squares a side: the lines (horizontal ones first)
-- and the squares, each 0 unclaimed, 1 player 0, 2 player 1. rules says
-- whether the most or the fewest squares win.
create table public.dots_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) in (40, 60, 112)),
    boxes jsonb not null check (jsonb_typeof(boxes) = 'array' and jsonb_array_length(boxes) in (16, 25, 49)),
    rules text not null default 'most' check (rules in ('most', 'fewest')),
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

-- Tic Tac Toe, 3, 4 or 5 cells a side: 0 empty, 1 player 0, 2 player 1. In a
-- vanishing game a side's oldest mark leaves when it places a new one; marks
-- lists the marked cells, oldest first.
create table public.tic_tac_toe_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    board jsonb not null check (jsonb_typeof(board) = 'array' and jsonb_array_length(board) in (9, 16, 25)),
    rules text not null default 'classic' check (rules in ('classic', 'vanishing')),
    marks jsonb not null default '[]' check (jsonb_typeof(marks) = 'array'),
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

-- Gomoku: a 10 x 10 or 13 x 13 board, row by row, 0 empty, 1 player 0, 2
-- player 1. win_length is how many in a row win.
create table public.gomoku_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    board jsonb not null check (jsonb_typeof(board) = 'array' and jsonb_array_length(board) in (100, 169)),
    win_length int not null default 5 check (win_length in (4, 5, 6)),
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

-- Dominoes, with a double-six or double-nine set. Tiles are [a, b] pairs: the two hands, the pile
-- still to draw from, and the chain on the table from left to right. opener is
-- the chain index of the first tile played, which the board is drawn around.
-- rules: 'draw' from the pile when nothing fits, or 'block', where you can't.
create table public.dominoes_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    hands jsonb not null check (jsonb_typeof(hands) = 'array' and jsonb_array_length(hands) = 2),
    pile jsonb not null check (jsonb_typeof(pile) = 'array'),
    chain jsonb not null check (jsonb_typeof(chain) = 'array'),
    opener int not null default 0 check (opener >= 0),
    rules text not null default 'draw' check (rules in ('draw', 'block')),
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

-- Reversi already has its table: allow 6 x 6 and 10 x 10 boards next to 8 x 8,
-- and a game that the fewest discs win. Games in progress are untouched.
alter table public.reversi_games
    drop constraint reversi_games_board_check,
    add constraint reversi_games_board_check
        check (jsonb_typeof(board) = 'array' and jsonb_array_length(board) in (36, 64, 100)),
    add column rules text not null default 'most' check (rules in ('most', 'fewest'));
