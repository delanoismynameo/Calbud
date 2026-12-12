-- Migration 20261212120000: Connect Four turn-push opt-in.
-- Meal reminders go to anyone with a push_subscriptions row; this flag lets a
-- person opt in to Connect Four "your turn" pushes separately, so subscribing
-- for meals never silently signs them up for game notifications. The
-- connect4-turn-push edge function checks it before sending.

alter table public.profiles add column connect4_push boolean not null default false;

-- The security migration (20261027000002) revoked full table rights on profiles
-- and grants update column by column; without this the opt-in write from the
-- game screen would answer "permission denied for table profiles".
grant update (connect4_push) on public.profiles to authenticated;