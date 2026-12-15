-- WCW-077 / WCW-D76: shared monthly budget per space (a couple's 9,500 CZK a
-- month). One row per space; anyone in the space sets it, like any shared cost;
-- nothing new in archived spaces; updated_by stamped by the server. Additive only.
-- Records a number; never moves money.
create table public.space_budgets (
  space_id uuid primary key references public.spaces (id) on delete cascade,
  currency char(3) not null check (currency in ('CZK', 'EUR', 'USD', 'GBP')),
  monthly_minor bigint not null check (monthly_minor >= 0 and monthly_minor <= 10000000000),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create index space_budgets_updated_by_idx on public.space_budgets (updated_by);
alter table public.space_budgets enable row level security;
revoke all on public.space_budgets from anon;

create policy "members read" on public.space_budgets for select to authenticated using (private.is_member(space_id));
create policy "members add" on public.space_budgets for insert to authenticated with check (private.is_member(space_id));
create policy "members edit" on public.space_budgets for update to authenticated
  using (private.is_member(space_id)) with check (private.is_member(space_id));
create policy "archived spaces: no new content" on public.space_budgets as restrictive for insert to authenticated
  with check (private.space_writable(space_id));
create policy "archived spaces: no edits" on public.space_budgets as restrictive for update to authenticated
  using (private.space_writable(space_id)) with check (private.space_writable(space_id));

-- The server stamps who changed it and when; the client never sends these.
create or replace function private.stamp_budget() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger space_budgets_stamp before insert or update on public.space_budgets
  for each row execute function private.stamp_budget();
create trigger space_budgets_pin_space before update of space_id on public.space_budgets
  for each row execute function private.pin_space_id();

-- Devices refresh when the budget changes (postgres_changes honours RLS).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'space_budgets') then
    alter publication supabase_realtime add table public.space_budgets;
  end if;
end $$;

-- The account export (WCW-013) includes budgets. Same definition as
-- 20261215020000_event_responses.sql plus the space_budgets key.
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return jsonb_build_object(
    'format', 'wecanwhen-export', 'version', 1, 'exported_at', now(),
    'account', (select to_jsonb(a) from private.my_account() a),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = auth.uid()),
    'spaces', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.spaces x),
    'space_members', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.space_members x),
    'availability', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.availability x),
    'events', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.events x),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.tasks x),
    'shopping_items', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.shopping_items x),
    'notes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.notes x),
    'polls', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.polls x),
    'poll_options', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.poll_options x),
    'poll_votes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.poll_votes x),
    'expenses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expenses x),
    'expense_shares', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expense_shares x),
    'settlements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.settlements x),
    'event_responses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.event_responses x),
    'space_budgets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.space_budgets x)
  );
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
