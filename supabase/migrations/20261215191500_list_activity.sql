-- WCW-102 (Plamen 2026-12-15): on a shared grocery list everyone sees who added,
-- ticked ("bought") or changed an item, plus a short history of the list.
-- Additive only. The database, not the app, says who did it: every "by" column
-- here is stamped from the signed-in account, so nobody can put a change on
-- someone else's name. Built for groceries; `list` leaves room for to-dos later.

-- 1. Who ticked it and who last changed it, on the item. Who added it is the
--    existing created_by (an account), which the app maps to the member.
alter table public.shopping_items
  add column if not exists done_by uuid references public.space_members (id) on delete set null,
  add column if not exists done_at timestamptz,
  add column if not exists edited_by uuid references public.space_members (id) on delete set null,
  add column if not exists edited_at timestamptz;
create index if not exists shopping_items_done_by_idx on public.shopping_items (done_by);
create index if not exists shopping_items_edited_by_idx on public.shopping_items (edited_by);

-- The caller's member row in a space (null when not a member or not signed in).
create or replace function private.my_member(p_space uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.space_members m where m.space_id = p_space and m.user_id = (select auth.uid()) limit 1;
$$;
revoke execute on function private.my_member(uuid) from public, anon;
grant execute on function private.my_member(uuid) to authenticated;

-- A time sent by a device (it may have been offline): never in the future, never
-- before the history window. Missing means now.
create or replace function private.device_time(p_at timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select greatest(least(coalesce(p_at, now()), now()), now() - interval '30 days');
$$;
revoke execute on function private.device_time(timestamptz) from public, anon;
grant execute on function private.device_time(timestamptz) to authenticated;

-- Devices send done_at / edited_at only. The by columns follow what actually changed.
create or replace function private.stamp_shop_who() returns trigger
language plpgsql set search_path = '' as $$
declare me uuid := private.my_member(new.space_id);
begin
  if tg_op = 'INSERT' then
    if new.done then new.done_by := me; new.done_at := private.device_time(new.done_at);
    else new.done_by := null; new.done_at := null; end if;
    new.edited_by := null; new.edited_at := null;
    return new;
  end if;
  if new.done is distinct from old.done then
    if new.done then new.done_by := me; new.done_at := private.device_time(new.done_at);
    else new.done_by := null; new.done_at := null; end if;
  else
    new.done_by := old.done_by; new.done_at := old.done_at;
  end if;
  if (new.title, new.qty) is distinct from (old.title, old.qty) then
    new.edited_by := me; new.edited_at := private.device_time(new.edited_at);
  else
    new.edited_by := old.edited_by; new.edited_at := old.edited_at;
  end if;
  return new;
end $$;
revoke execute on function private.stamp_shop_who() from public, anon, authenticated;
create trigger shopping_items_who before insert or update on public.shopping_items
  for each row execute function private.stamp_shop_who();

-- 2. The list's short history. Written by devices (works offline, uploaded with
--    the outbox), never changed afterwards; kept 30 days, the app shows 14.
create table public.list_activity (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  list text not null check (list in ('shopping')),
  item_id uuid not null, -- no foreign key: the item may be gone (removed, cleared)
  title text not null check (char_length(title) between 1 and 120),
  action text not null check (action in ('added', 'bought', 'unbought', 'edited', 'removed', 'cleared')),
  member_id uuid references public.space_members (id) on delete set null,
  at timestamptz not null default now()
);
create index list_activity_space_at_idx on public.list_activity (space_id, at desc);
create index list_activity_member_idx on public.list_activity (member_id);
alter table public.list_activity enable row level security;
revoke all on public.list_activity from anon;

create policy "members read" on public.list_activity for select to authenticated using (private.is_member(space_id));
create policy "members add" on public.list_activity for insert to authenticated with check (private.is_member(space_id));
create policy "archived spaces: no new content" on public.list_activity as restrictive for insert to authenticated
  with check (private.space_writable(space_id));
-- No update or delete policy: a history line is never rewritten by a client.
create trigger list_activity_pin_space before update of space_id on public.list_activity
  for each row execute function private.pin_space_id();

create or replace function private.stamp_activity() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.member_id := private.my_member(new.space_id);
  new.at := private.device_time(new.at);
  return new;
end $$;
revoke execute on function private.stamp_activity() from public, anon, authenticated;
create trigger list_activity_stamp before insert on public.list_activity
  for each row execute function private.stamp_activity();

-- Lines older than 30 days leave when the space writes a new one.
create or replace function private.trim_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.list_activity where space_id = new.space_id and at < now() - interval '30 days';
  return null;
end $$;
revoke execute on function private.trim_activity() from public, anon, authenticated;
create trigger list_activity_trim after insert on public.list_activity
  for each row execute function private.trim_activity();

-- 3. The account export (WCW-013) includes the history. Same definition as
-- 20261215103000_space_budgets.sql plus the list_activity key.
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
    'space_budgets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.space_budgets x),
    'list_activity', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]') from public.list_activity x)
  );
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
