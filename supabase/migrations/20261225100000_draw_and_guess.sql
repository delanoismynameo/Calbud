-- Migration 20261225100000: Draw & Guess. One shared game row per household,
-- the same shape as the other mini games. The drawer's word and strokes land
-- on the row when the drawing is sent; phase says whether the player to move
-- draws or guesses. custom_words is the household's own word list, which
-- outlives the games. Turn pushes reuse the connect4_push opt-in and the
-- connect4-turn-push edge function (game: 'draw').
create table public.draw_games (
    household_id uuid primary key references public.households(id) on delete cascade,
    player_one uuid not null references public.profiles(id),
    game_no int not null default 1 check (game_no >= 1),
    rounds int not null default 3 check (rounds in (2, 3, 5)),
    drawn int not null default 0 check (drawn >= 0),
    phase text not null default 'draw' check (phase in ('draw', 'guess')),
    started_by int not null default 0 check (started_by in (0, 1)),
    turn int not null default 0 check (turn in (0, 1)),
    status text not null default 'playing' check (status in ('playing', 'finished')),
    winner int check (winner in (0, 1)),
    scores jsonb not null default '[0, 0]' check (jsonb_typeof(scores) = 'array' and jsonb_array_length(scores) = 2),
    wins_one int not null default 0 check (wins_one >= 0),
    wins_two int not null default 0 check (wins_two >= 0),
    word text check (char_length(word) <= 60),
    level int check (level in (1, 2, 3)),
    -- [{ink, width, points: [x, y, ...]}]. The app stops at 5000 points,
    -- which stays well under this limit.
    strokes jsonb not null default '[]' check (jsonb_typeof(strokes) = 'array' and octet_length(strokes::text) <= 400000),
    hints int not null default 0 check (hints >= 0),
    guesses jsonb not null default '[]' check (jsonb_typeof(guesses) = 'array'),
    guess_started_at timestamptz,
    used jsonb not null default '[]' check (jsonb_typeof(used) = 'array'),
    -- How the last drawing went: {drawer, word, guessed, drawerPoints, guesserPoints, quick}.
    last_result jsonb,
    custom_words jsonb not null default '[]' check (jsonb_typeof(custom_words) = 'array' and jsonb_array_length(custom_words) <= 100),
    updated_at timestamptz not null default now()
);

alter table public.draw_games enable row level security;

create policy draw_games_select_household
    on public.draw_games
    for select to authenticated
    using (household_id = (select public.my_household()));

create policy draw_games_insert_household
    on public.draw_games
    for insert to authenticated
    with check (household_id = (select public.my_household()));

create policy draw_games_update_household
    on public.draw_games
    for update to authenticated
    using (household_id = (select public.my_household()))
    with check (household_id = (select public.my_household()));

grant select, insert, update on public.draw_games to authenticated;
revoke all on public.draw_games from anon, public;

alter publication supabase_realtime add table public.draw_games;
