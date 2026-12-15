-- WCW-052 / WCW-D62: who's in. One row per person per plan: going, maybe or can't.
-- Separate rows (not a column on events) so two people answering at once never
-- overwrite each other. Same rules as poll_votes: members of the space read; you
-- answer for yourself or for a named person without an account (QA-03); nothing
-- new in archived spaces; created_by stamped by the server. Additive only.
create table public.event_responses (
  space_id uuid not null,
  event_id uuid not null,
  member_id uuid not null,
  answer text not null check (answer in ('going', 'maybe', 'no')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, member_id),
  foreign key (event_id, space_id) references public.events (id, space_id) on delete cascade,
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index event_responses_space_idx on public.event_responses (space_id);
create index event_responses_member_idx on public.event_responses (member_id, space_id);
create index event_responses_created_by_idx on public.event_responses (created_by);
alter table public.event_responses enable row level security;
revoke all on public.event_responses from anon;

create policy "members read" on public.event_responses for select to authenticated using (private.is_member(space_id));
create policy "members add" on public.event_responses for insert to authenticated
  with check (private.is_member(space_id) and private.can_act_for(member_id));
create policy "members edit" on public.event_responses for update to authenticated
  using (private.is_member(space_id) and private.can_act_for(member_id))
  with check (private.is_member(space_id) and private.can_act_for(member_id));
create policy "members delete" on public.event_responses for delete to authenticated
  using (private.is_member(space_id) and private.can_act_for(member_id));
create policy "archived spaces: no new content" on public.event_responses as restrictive for insert to authenticated
  with check (private.space_writable(space_id));
create policy "archived spaces: no edits" on public.event_responses as restrictive for update to authenticated
  using (private.space_writable(space_id)) with check (private.space_writable(space_id));

create trigger event_responses_created_by before insert or update on public.event_responses
  for each row execute function private.stamp_created_by();
create trigger event_responses_pin_space before update of space_id on public.event_responses
  for each row execute function private.pin_space_id();

-- Devices refresh when someone answers (postgres_changes honours RLS).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_responses') then
    alter publication supabase_realtime add table public.event_responses;
  end if;
end $$;

-- The account export (WCW-013) includes answers. Same definition as
-- 20261213190000_account_privacy.sql plus the event_responses key.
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
    'event_responses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.event_responses x)
  );
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
