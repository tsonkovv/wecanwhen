-- WCW-217 / WCW-D131: costs without the debt talk (hidden in the app behind NEXT_PUBLIC_COSTS_TOGETHER).
-- A cost can be a treat, can point at the plan it came from, and the people who were covered can say
-- thanks. Additive only: save_expense stays as it is, so installed versions keep working.
alter table public.expenses
  add column treat boolean not null default false,
  -- Plain id, like meals.event_id: the plan can be deleted on its own, the app copes.
  add column event_id uuid;

-- Like save_expense (20261213200000), plus the two new fields. A treat is a gift: the whole
-- share is the payer's own, so it can never put anyone behind.
create or replace function public.save_cost(
  p_id uuid, p_space uuid, p_title text, p_paid_by uuid, p_currency text,
  p_total bigint, p_spent_on date, p_shares jsonb, p_treat boolean default false, p_event uuid default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if exists (select 1 from public.expenses where id = p_id) then return p_id; end if;
  if coalesce(p_treat, false) and exists (
    select 1 from jsonb_array_elements(p_shares) x where (x ->> 'member_id')::uuid <> p_paid_by and (x ->> 'amount_minor')::bigint > 0
  ) then
    raise exception 'A treat is not split' using errcode = '22023';
  end if;
  insert into public.expenses (id, space_id, title, paid_by, currency, total_minor, spent_on, treat, event_id)
  values (p_id, p_space, p_title, p_paid_by, p_currency, p_total, coalesce(p_spent_on, current_date), coalesce(p_treat, false), p_event);
  insert into public.expense_shares (space_id, expense_id, member_id, amount_minor)
  select p_space, p_id, (x ->> 'member_id')::uuid, (x ->> 'amount_minor')::bigint
  from jsonb_array_elements(p_shares) x;
  return p_id;
end $$;
revoke all on function public.save_cost(uuid, uuid, text, uuid, text, bigint, date, jsonb, boolean, uuid) from public, anon;
grant execute on function public.save_cost(uuid, uuid, text, uuid, text, bigint, date, jsonb, boolean, uuid) to authenticated;

-- Thanks: one row per person per cost. Everyone in the space reads; you only ever say your own.
create table public.expense_thanks (
  space_id uuid not null,
  expense_id uuid not null,
  member_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (expense_id, member_id),
  foreign key (expense_id, space_id) references public.expenses (id, space_id) on delete cascade,
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index expense_thanks_space_idx on public.expense_thanks (space_id);
create index expense_thanks_member_idx on public.expense_thanks (member_id, space_id);
create trigger expense_thanks_pin_space before update of space_id on public.expense_thanks
  for each row execute function private.pin_space_id();
alter table public.expense_thanks enable row level security;
revoke all on public.expense_thanks from anon;
create policy "members read" on public.expense_thanks for select to authenticated using (private.is_member(space_id));
create policy "say your own" on public.expense_thanks for insert to authenticated
  with check (private.is_member(space_id) and exists (select 1 from public.space_members m where m.id = member_id and m.user_id = (select auth.uid())));
create policy "take your own back" on public.expense_thanks for delete to authenticated
  using (private.is_member(space_id) and exists (select 1 from public.space_members m where m.id = member_id and m.user_id = (select auth.uid())));
create policy "archived spaces: no new content" on public.expense_thanks as restrictive for insert to authenticated
  with check (private.space_writable(space_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'expense_thanks') then
    alter publication supabase_realtime add table public.expense_thanks;
  end if;
end $$;

-- The account export (WCW-013) includes thanks. Same definition as 20261222121200_meals.sql
-- plus the expense_thanks key.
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
    'expense_thanks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expense_thanks x),
    'settlements', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.settlements x),
    'event_responses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.event_responses x),
    'space_budgets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.space_budgets x),
    'list_activity', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]') from public.list_activity x),
    'meals', (select coalesce(jsonb_agg(to_jsonb(x) order by x.meal_date), '[]') from public.meals x),
    'meal_templates', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.meal_templates x)
  );
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
