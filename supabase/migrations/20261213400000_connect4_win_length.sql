-- Migration 20261213400000: Connect Four win length.
-- win_length: how many in a row win the game — 3 ("connect less"), 4
-- (classic Connect Four) or 5 ("connect more"). Existing rows get 4.

alter table public.connect4_games add column win_length integer not null default 4;