-- WCW-009 sync support (additive). Builds on core_schema + fk_indexes.

-- 1. Realtime: devices refresh when another member changes a shared space.
--    postgres_changes honours RLS, so subscribers only hear about their spaces.
do $$
declare t text;
begin
  foreach t in array array['spaces','space_members','availability','events','tasks','shopping_items',
                           'notes','polls','poll_options','poll_votes','expenses','expense_shares','settlements']
  loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 2. An expense and its shares must be written in one transaction (the share-sum
--    check is a deferred constraint trigger). Runs as the caller, so RLS applies.
--    Idempotent on p_id so a retried offline write never duplicates.
create or replace function public.save_expense(
  p_id uuid, p_space uuid, p_title text, p_paid_by uuid, p_currency text,
  p_total bigint, p_spent_on date, p_shares jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if exists (select 1 from public.expenses where id = p_id) then return p_id; end if;
  insert into public.expenses (id, space_id, title, paid_by, currency, total_minor, spent_on)
  values (p_id, p_space, p_title, p_paid_by, p_currency, p_total, coalesce(p_spent_on, current_date));
  insert into public.expense_shares (space_id, expense_id, member_id, amount_minor)
  select p_space, p_id, (x ->> 'member_id')::uuid, (x ->> 'amount_minor')::bigint
  from jsonb_array_elements(p_shares) x;
  return p_id;
end $$;

revoke all on function public.save_expense(uuid, uuid, text, uuid, text, bigint, date, jsonb) from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, uuid, text, bigint, date, jsonb) to authenticated;
