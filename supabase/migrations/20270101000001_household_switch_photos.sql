-- Migration 20270101000001: photos survive a household switch.
--
-- Problem: photos live in the household_photos bucket at <household id>/<file>.jpg,
-- and the storage policies only allow the caller's own household folder. join_household
-- moves a solo member's foods and prep sessions into the partner's household and deletes
-- the old household, but the photo files keep the old folder name in their path, so
-- afterwards neither partner can open (select) or delete them.
--
-- Fix, without renaming rows in storage.objects (that would orphan the real files):
-- 1. public.household_photo_moves records every switch: the old (about to be deleted)
--    household and the new one whose members inherit its photo folders. Only
--    join_household (security definer) writes it, and only members of the new household
--    can read it, so nobody can gain access to another household's photos by writing
--    its path into a photo_url.
-- 2. join_household is redefined (the 20261103000001 version, unchanged otherwise) with
--    one added statement that records the move.
-- 3. The select, update and delete storage policies additionally allow a folder that the
--    caller's household inherited from an old household. Insert stays strict: new
--    uploads only go into the caller's own household folder.

create table if not exists public.household_photo_moves (
    old_household uuid primary key,
    new_household uuid not null,
    moved_at timestamptz not null default now()
);

revoke all on public.household_photo_moves from anon, public;
grant select on public.household_photo_moves to authenticated;

alter table public.household_photo_moves enable row level security;

create policy household_photo_moves_select
    on public.household_photo_moves
    for select to authenticated
    using (new_household = (select public.my_household()));

-- A folder belongs to the caller when it is their own household's folder, or when
-- their household inherited it from an old household it switched into.
create or replace function public.photo_folder_allowed(p_folder text)
    returns boolean
    language sql
    stable
    security definer
    set search_path = ''
as $$
    select p_folder = (select public.my_household())::text
        or exists (
            select 1
            from public.household_photo_moves m
            where m.new_household = (select public.my_household())
              and m.old_household::text = p_folder
        );
$$;

revoke execute on function public.photo_folder_allowed(text) from public, anon;
grant execute on function public.photo_folder_allowed(text) to authenticated;

drop policy household_photos_select on storage.objects;
create policy household_photos_select
    on storage.objects
    for select to authenticated
    using (bucket_id = 'household_photos'
           and public.photo_folder_allowed((storage.foldername(name))[1]));

drop policy household_photos_update on storage.objects;
create policy household_photos_update
    on storage.objects
    for update to authenticated
    using (bucket_id = 'household_photos'
           and public.photo_folder_allowed((storage.foldername(name))[1]))
    with check (bucket_id = 'household_photos'
                and public.photo_folder_allowed((storage.foldername(name))[1]));

drop policy household_photos_delete on storage.objects;
create policy household_photos_delete
    on storage.objects
    for delete to authenticated
    using (bucket_id = 'household_photos'
           and public.photo_folder_allowed((storage.foldername(name))[1]));

-- household_photos_insert is unchanged: a new photo only goes into the caller's own
-- household folder, never into an inherited one.

create or replace function public.join_household(p_code text)
    returns uuid
    language plpgsql
    security definer
    set search_path = ''
as $$
declare
    v_uid uuid;
    v_old_household uuid;
    v_household_id uuid;
    v_lock int;
    v_old_members int;
    v_members int;
begin
    v_uid := (select auth.uid());
    if v_uid is null then
        raise exception 'join_household: you must be signed in';
    end if;

    select household_id
    into v_old_household
    from public.profiles
    where id = v_uid
    for update;

    if not found then
        raise exception 'join_household: no profile row for this user';
    end if;

    select id
    into v_household_id
    from public.households
    where invite_code = p_code
    for update;

    if v_household_id is null then
        raise exception 'join_household: no household has that invite code';
    end if;

    if v_old_household is not null then
        if v_old_household = v_household_id then
            raise exception 'join_household: you are already in that household';
        end if;

        select 1
        into v_lock
        from public.households
        where id = v_old_household
        for update;

        if not found then
            raise exception 'join_household: your household row is missing';
        end if;

        select count(*)
        into v_old_members
        from public.profiles
        where household_id = v_old_household;

        if v_old_members >= 2 then
            raise exception 'join_household: you are already in a household with someone';
        end if;
    end if;

    select count(*)
    into v_members
    from public.profiles
    where household_id = v_household_id;

    if v_members >= 2 then
        raise exception 'join_household: that household already has 2 members';
    end if;

    if v_old_household is not null then

        update public.meal_logs ml
        set food_id = t.target_food
        from (
            select ml2.id as log_id,
                   f2.id as target_food
            from public.meal_logs ml2
            join public.foods oldf
                on oldf.id = ml2.food_id
               and oldf.household_id = v_old_household
            join public.foods f2
                on f2.household_id = v_household_id
               and f2.source = oldf.source
               and f2.source_id = oldf.source_id
            where ml2.user_id = v_uid
        ) t
        where ml.id = t.log_id;

        update public.foods
        set household_id = v_household_id
        where household_id = v_old_household
          and not exists (
              select 1
              from public.foods f2
              where f2.household_id = v_household_id
                and f2.source = public.foods.source
                and f2.source_id = public.foods.source_id
          );

        update public.meal_prep
        set household_id = v_household_id
        where household_id = v_old_household;

        -- The photo files keep the old household's folder name; record the move so
        -- both partners of the new household can open and delete them afterwards.
        insert into public.household_photo_moves (old_household, new_household)
        values (v_old_household, v_household_id)
        on conflict (old_household) do update
            set new_household = excluded.new_household,
                moved_at = now();

        -- Folders the old household had itself inherited move along, so photos also
        -- survive a second switch.
        update public.household_photo_moves
        set new_household = v_household_id
        where new_household = v_old_household;

        update public.profiles
        set household_id = v_household_id
        where id = v_uid;

        delete from public.households
        where id = v_old_household;
    else
        update public.profiles
        set household_id = v_household_id
        where id = v_uid;
    end if;

    update public.households
    set invite_code = replace(gen_random_uuid()::text, '-', '')
    where id = v_household_id;

    return v_household_id;
end;
$$;

revoke execute on function public.join_household(text) from public, anon;
grant execute on function public.join_household(text) to authenticated;