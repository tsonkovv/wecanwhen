-- A plan at another time asks again (WCW-252).
--
-- "Going" is said to a time. When somebody moved a plan, everybody's answer stayed on it: the others stood as going at
-- an hour they never saw. The app may only write answers for the person signed in and for people without an account
-- (can_act_for in 20261214020000_act_as_self.sql), and what it leaves out comes back with the next download. So the
-- database does it: a changed start or end takes the other people's answers off the plan, whichever app version moved it.
-- "Can't" goes for the person who moved it as well: it was said to the old time.
--
-- Undo puts the old time back a moment later. The answers that were taken off are kept beside the plan until it is moved
-- once more, and come back when it returns to the very time they were given for.
--
-- Additive: one table in the private schema, one function, one trigger. Nothing is dropped, no rows change now.
-- Rollback: drop trigger events_moved on public.events; drop function private.event_moved(); drop table private.moved_answers;

-- The answers a plan's last move took off, and the time they were given for. Nobody reads it but the trigger.
create table private.moved_answers (
  event_id uuid not null references public.events (id) on delete cascade,
  member_id uuid not null references public.space_members (id) on delete cascade,
  space_id uuid not null,
  answer text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_told boolean not null, -- whoever made the plan has had the alert about it, or needs none
  primary key (event_id, member_id)
);
create index moved_answers_member_idx on private.moved_answers (member_id);
alter table private.moved_answers enable row level security;
revoke all on private.moved_answers from public, anon, authenticated;

create or replace function private.event_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); gone public.event_responses[]; back private.moved_answers[]; untold uuid[];
begin
  -- Not a person in the app (maintenance): nobody's answer is touched.
  if uid is null then return new; end if;

  select array_agg(r) into gone from public.event_responses r join public.space_members m on m.id = r.member_id
   where r.event_id = new.id and (m.user_id is distinct from uid or r.answer = 'no');
  delete from public.event_responses r using unnest(gone) g where r.event_id = g.event_id and r.member_id = g.member_id;
  -- The same answer to the new time is news again for whoever made the plan (push_on_response).
  with q as (
    delete from private.push_queue q using unnest(gone) g
     where q.kind = 'whos_in' and q.ref = g.event_id || ':' || g.member_id || ':' || g.answer returning g.member_id, q.done_at)
  select array_agg(q.member_id) into untold from q where q.done_at is null;

  -- Back at the time it had: what was said to it stands again. push_on_response queues an alert for every answer
  -- that is written; the ones whoever made the plan has heard already are taken out again.
  select array_agg(a) into back from private.moved_answers a
   where a.event_id = new.id and a.starts_at = new.starts_at and a.ends_at = new.ends_at;
  insert into public.event_responses (space_id, event_id, member_id, answer)
  select b.space_id, b.event_id, b.member_id, b.answer from unnest(back) b
  on conflict do nothing;
  delete from private.push_queue q using unnest(back) b
   where b.is_told and q.kind = 'whos_in' and q.ref = b.event_id || ':' || b.member_id || ':' || b.answer;
  delete from private.moved_answers where event_id = new.id;
  insert into private.moved_answers (event_id, member_id, space_id, answer, starts_at, ends_at, is_told)
  select g.event_id, g.member_id, g.space_id, g.answer, old.starts_at, old.ends_at, g.member_id <> all (coalesce(untold, '{}')) from unnest(gone) g;
  return new;
end $$;
revoke execute on function private.event_moved() from public, anon, authenticated;
create trigger events_moved after update of starts_at, ends_at on public.events
  for each row when (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at)
  execute function private.event_moved();
