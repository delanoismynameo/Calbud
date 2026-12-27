-- Migration 20270102000001: add grocery extras in one database step.
--
-- Why: adding items to the grocery list used to be a read-merge-write in the
-- browser: the app fetched the week's items, merged the new ones into them and
-- upserted the whole list back. Two people adding at the same moment could
-- overwrite each other and lose an amount, and a just-deleted item could come
-- back through the stale merge. This function merges in the database instead:
-- one statement per item, an existing key gets its amount added in a single
-- step (rounded to 2 decimals), a missing key is inserted, and a null qty
-- stays null. The household is always the caller's own, read from the
-- caller's profile, so no other household's list can be reached.
--
-- grocery_extras and its RLS come from migration 20261030000001; the key,
-- name, qty and unit columns keep the checks defined there.

create or replace function public.add_grocery_extras(p_week_start date, p_items jsonb)
    returns void
    language plpgsql
    security definer
    set search_path = ''
as $$
declare
    v_uid uuid;
    v_household_id uuid;
    v_item jsonb;
    v_key text;
    v_name text;
    v_unit text;
    v_qty numeric;
begin
    v_uid := (select auth.uid());
    if v_uid is null then
        raise exception 'add_grocery_extras: you must be signed in';
    end if;

    select household_id
    into v_household_id
    from public.profiles
    where id = v_uid;

    if v_household_id is null then
        raise exception 'add_grocery_extras: join or create a household first';
    end if;

    if p_week_start is null then
        raise exception 'add_grocery_extras: p_week_start is required';
    end if;

    if p_items is null or jsonb_typeof(p_items) <> 'array' then
        raise exception 'add_grocery_extras: p_items must be a list of items';
    end if;

    for v_item in select elem from jsonb_array_elements(p_items) as elem
    loop
        v_key := v_item ->> 'key';
        v_name := v_item ->> 'name';
        v_unit := coalesce(v_item ->> 'unit', '');
        v_qty := case
            when v_item ? 'qty' and (v_item -> 'qty') <> 'null'::jsonb
                then (v_item ->> 'qty')::numeric
            else null
        end;

        if v_key is null or btrim(v_key) = '' then
            raise exception 'add_grocery_extras: every item needs a key';
        end if;
        if v_name is null or btrim(v_name) = '' then
            raise exception 'add_grocery_extras: every item needs a name';
        end if;

        -- One statement per item: two people adding the same key at the same
        -- moment stack the amounts instead of overwriting each other.
        insert into public.grocery_extras (household_id, week_start, key, name, qty, unit)
        values (v_household_id, p_week_start, v_key, v_name, v_qty, v_unit)
        on conflict (household_id, week_start, key) do update
        set qty = case
            when grocery_extras.qty is null or excluded.qty is null then null
            else round(grocery_extras.qty + excluded.qty, 2)
        end;
    end loop;
end;
$$;

-- Only signed-in users may call it (same pattern as create_household and
-- join_household in migration 20261027000002).
revoke execute on function public.add_grocery_extras(date, jsonb) from public, anon;
grant execute on function public.add_grocery_extras(date, jsonb) to authenticated;