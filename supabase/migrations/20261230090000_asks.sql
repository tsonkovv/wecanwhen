-- One tap for an answer: yes, change or no (WCW-259, Wave 1 slice 1 "Drop it in").
--
-- Somebody adds a plan, a task, things to buy, a poll or a cost and asks the others about it. An ask points at what it is
-- about and holds no words of its own, so there is nothing to keep in step and nothing private in it. A plan's yes and no
-- stay where they are (event_responses) and so does a vote (poll_votes); everything else is one row in ask_answers.
-- An ask with a time of its own offers a plan another time.
--
-- Additive: two tables, four functions and two triggers, two more values in the check of the alert queue, three functions
-- replaced in place with the same signature and grants (push_scan, member_joined, export_my_data). No rows change. Older app
-- versions never read these tables.
-- Rollback: push_scan again as in 20261226221500_alerts_follow_plans.sql, member_joined as in
-- 20261229110000_joined_unanswered.sql and export_my_data as in 20261223100000_export_optional_tables.sql; then
-- drop function private.push_tidy_asks(), private.push_on_ask() cascade, private.push_on_ask_answer() cascade,
-- private.ask_subject(public.asks); drop table public.ask_answers, public.asks.

-- ---------------------------------------------------------------- 1. tables
create table public.asks (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  item_kind text not null check (item_kind in ('event', 'task', 'shopping', 'poll', 'expense')),
  -- Plain ids, like expenses.event_id: what they name can be deleted on its own, and put back by Undo. The app copes.
  item_ids uuid[] not null check (cardinality(item_ids) between 1 and 50 and array_position(item_ids, null) is null),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, space_id),
  constraint asks_time_check check ((starts_at is null and ends_at is null) or (item_kind = 'event' and starts_at is not null and ends_at > starts_at))
);
create index asks_space_idx on public.asks (space_id, created_at);
create index asks_created_by_idx on public.asks (created_by);
alter table public.asks enable row level security;
revoke all on public.asks from anon;

create table public.ask_answers (
  space_id uuid not null,
  ask_id uuid not null,
  member_id uuid not null,
  answer text not null check (answer in ('yes', 'change', 'no')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (ask_id, member_id),
  foreign key (ask_id, space_id) references public.asks (id, space_id) on delete cascade,
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index ask_answers_space_idx on public.ask_answers (space_id, created_at);
create index ask_answers_member_idx on public.ask_answers (member_id, space_id);
alter table public.ask_answers enable row level security;
revoke all on public.ask_answers from anon;

-- ---------------------------------------------------------------- 2. who may do what
-- A question is asked once and never changed, so there is no policy for that. Whoever asked can take it back.
create policy "members read" on public.asks for select to authenticated using (private.is_member(space_id));
create policy "members ask" on public.asks for insert to authenticated with check (private.is_member(space_id));
create policy "take your own back" on public.asks for delete to authenticated
  using (private.is_member(space_id) and created_by = (select auth.uid()));
create policy "archived spaces: no new content" on public.asks as restrictive for insert to authenticated
  with check (private.space_writable(space_id));
create trigger asks_created_by before insert or update on public.asks
  for each row execute function private.stamp_created_by();
create trigger asks_pin_space before update of space_id on public.asks
  for each row execute function private.pin_space_id();

-- Everybody answers for themselves, also not for a name nobody has joined as (WCW-256).
create policy "members read" on public.ask_answers for select to authenticated using (private.is_member(space_id));
create policy "say your own" on public.ask_answers for insert to authenticated
  with check (private.is_member(space_id) and exists (select 1 from public.space_members m where m.id = member_id and m.user_id = (select auth.uid())));
create policy "change your own" on public.ask_answers for update to authenticated
  using (private.is_member(space_id) and exists (select 1 from public.space_members m where m.id = member_id and m.user_id = (select auth.uid())))
  with check (private.is_member(space_id) and exists (select 1 from public.space_members m where m.id = member_id and m.user_id = (select auth.uid())));
create policy "take your own back" on public.ask_answers for delete to authenticated
  using (private.is_member(space_id) and exists (select 1 from public.space_members m where m.id = member_id and m.user_id = (select auth.uid())));
create policy "archived spaces: no new content" on public.ask_answers as restrictive for insert to authenticated
  with check (private.space_writable(space_id));
create policy "archived spaces: no edits" on public.ask_answers as restrictive for update to authenticated
  using (private.space_writable(space_id)) with check (private.space_writable(space_id));
create trigger ask_answers_pin_space before update of space_id on public.ask_answers
  for each row execute function private.pin_space_id();
create trigger ask_answers_updated_at before update on public.ask_answers
  for each row execute function private.set_updated_at();

-- Devices refresh when somebody asks or answers (postgres_changes honours RLS).
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['asks', 'ask_answers'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- 3. alerts
-- Latest definition of the check: 20261224151500_reminders.sql. Change: the last two.
alter table private.push_queue drop constraint if exists push_queue_kind_check;
alter table private.push_queue add constraint push_queue_kind_check check (kind in
  ('plan_soon', 'poll_new', 'poll_closing', 'whos_in', 'task_assigned', 'task_due', 'groceries', 'together', 'remind', 'ask_new', 'ask_answered'));

-- What an ask is about, in words: only from the same space, and never a private task. Null when there is nothing to say.
create or replace function private.ask_subject(a public.asks) returns text
language sql stable security definer set search_path = '' as $$
  select case a.item_kind
    when 'event' then (select e.title from public.events e where e.id = a.item_ids[1] and e.space_id = a.space_id and e.deleted_at is null and e.ends_at > now())
    when 'task' then (select t.title from public.tasks t where t.id = a.item_ids[1] and t.space_id = a.space_id and t.deleted_at is null and not t.done and not t.is_private)
    when 'poll' then (select p.question from public.polls p where p.id = a.item_ids[1] and p.space_id = a.space_id and p.deleted_at is null and p.confirmed_option_id is null)
    when 'expense' then (select x.title from public.expenses x where x.id = a.item_ids[1] and x.space_id = a.space_id and x.deleted_at is null)
    when 'shopping' then (select string_agg(s.title, ', ' order by array_position(a.item_ids, s.id)) from public.shopping_items s
                           where s.id = any (a.item_ids) and s.space_id = a.space_id and s.deleted_at is null and not s.done)
  end
$$;
revoke execute on function private.ask_subject(public.asks) from public, anon, authenticated;

create or replace function private.push_on_ask() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; what text; who text; actor uuid := coalesce((select auth.uid()), new.created_by); only_for uuid;
begin
  -- A poll has its own alert (push_on_poll).
  if new.item_kind = 'poll' then return new; end if;
  what := private.ask_subject(new);
  if what is null then return new; end if;
  -- Another time for a plan is for whoever asked about it first.
  if new.starts_at is not null then
    select a.created_by into only_for from public.asks a
     where a.space_id = new.space_id and a.item_kind = 'event' and a.item_ids[1] = new.item_ids[1] and a.starts_at is null and a.id <> new.id
     order by a.created_at limit 1;
    if only_for = actor then only_for := null; end if;
  end if;
  select display_name into who from public.space_members where space_id = new.space_id and user_id = actor;
  for r in select * from private.push_audience(new.space_id, actor) loop
    continue when only_for is not null and r.user_id <> only_for;
    -- Given to one person: that person's to answer. The question says it, so the plain "new for you" goes.
    if new.item_kind = 'task' then
      continue when exists (select 1 from public.tasks t join public.space_members m on m.id = t.assignee_id
                             where t.id = new.item_ids[1] and m.user_id is not null and m.user_id <> actor and m.user_id <> r.user_id);
      -- Unless they switched questions off: then the plain one is all they get.
      delete from private.push_queue where user_id = r.user_id and kind = 'task_assigned' and done_at is null
         and ref = new.item_ids[1] || ':' || r.member_id
         and coalesce((select np.whos_in from public.notification_prefs np where np.user_id = r.user_id), true);
    end if;
    -- Only who has a part in a cost.
    continue when new.item_kind = 'expense' and not exists (select 1 from public.expense_shares s where s.expense_id = new.item_ids[1] and s.member_id = r.member_id)
      and not exists (select 1 from public.expenses x where x.id = new.item_ids[1] and x.paid_by = r.member_id);
    perform private.push_enqueue(r.user_id, 'ask_new', new.id::text, new.space_id, what, coalesce(who, ''), new.starts_at, '/app', now(), now() + interval '2 days');
  end loop;
  return new;
exception when others then return new;
end $$;
revoke execute on function private.push_on_ask() from public, anon, authenticated;
create trigger asks_push after insert on public.asks
  for each row execute function private.push_on_ask();

create or replace function private.push_on_ask_answer() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.asks; what text; who text;
begin
  if tg_op = 'UPDATE' and old.answer is not distinct from new.answer then return new; end if;
  select * into a from public.asks where id = new.ask_id;
  if a.id is null or a.created_by is null or a.created_by = (select auth.uid()) then return new; end if;
  if not exists (select 1 from public.push_subscriptions s where s.user_id = a.created_by) then return new; end if;
  what := private.ask_subject(a);
  if what is null then return new; end if;
  select display_name into who from public.space_members where id = new.member_id;
  -- Changed their mind before it went out: only the last word goes.
  delete from private.push_queue where user_id = a.created_by and kind = 'ask_answered' and done_at is null and ref like new.ask_id || ':' || new.member_id || ':%';
  perform private.push_enqueue(a.created_by, 'ask_answered', new.ask_id || ':' || new.member_id || ':' || new.answer, new.space_id, what,
    coalesce(who, '?') || ': ' || case new.answer when 'change' then 'changed' else new.answer end, null, '/app', now(), now() + interval '2 days');
  return new;
exception when others then return new;
end $$;
revoke execute on function private.push_on_ask_answer() from public, anon, authenticated;
create trigger ask_answers_push after insert or update on public.ask_answers
  for each row execute function private.push_on_ask_answer();

-- Quiet hours hold an alert back for a whole night. What was answered, settled, moved or taken back meanwhile is no news in
-- the morning: whoever wakes up isn't asked about it, and nobody is told an answer that isn't given any more.
create or replace function private.push_tidy_asks() returns void
language sql security definer set search_path = '' as $$
  delete from private.push_queue q
   where q.kind = 'ask_new' and q.done_at is null
     and not exists (
       select 1 from public.asks a join public.space_members m on m.space_id = a.space_id and m.user_id = q.user_id
        where a.id::text = q.ref and private.ask_subject(a) is not null
          -- they answered it, or somebody else does it or gets it already
          and not exists (select 1 from public.ask_answers x where x.ask_id = a.id
                             and (x.member_id = m.id or (a.item_kind = 'task' and x.answer <> 'no') or (a.item_kind = 'shopping' and x.answer = 'yes')))
          and (a.item_kind <> 'event' or case when a.starts_at is null
                -- a plan's yes and no are its "who's in"; an own other time is an answer too
                then not exists (select 1 from public.event_responses r where r.event_id = a.item_ids[1] and r.member_id = m.id)
                 and not exists (select 1 from public.asks o where o.space_id = a.space_id and o.item_kind = 'event' and o.item_ids[1] = a.item_ids[1]
                                    and o.starts_at is not null and o.created_by = q.user_id and o.created_at >= a.created_at)
                -- another time: still ahead, and not the plan's own by now
                else a.starts_at > now()
                 and not exists (select 1 from public.events e where e.id = a.item_ids[1] and e.starts_at = a.starts_at and e.ends_at = a.ends_at) end));
  delete from private.push_queue q
   where q.kind = 'ask_answered' and q.done_at is null
     and not exists (select 1 from public.ask_answers x where q.ref = x.ask_id || ':' || x.member_id || ':' || x.answer);
$$;
revoke execute on function private.push_tidy_asks() from public, anon, authenticated;

-- Latest definition: 20261226221500_alerts_follow_plans.sql. Change: the first line.
create or replace function private.push_scan() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.push_tidy_asks();

  -- Plan in about an hour, for everyone in the space except people who said they can't. The start is part of
  -- the key, so a plan that was moved is announced again; what still waits for the old hour, or for a plan
  -- that is gone, is dropped (WCW-252).
  delete from private.push_queue q
   where q.kind = 'plan_soon' and q.done_at is null
     and not exists (select 1 from public.events e where e.deleted_at is null and q.ref = private.plan_soon_ref(e.id, e.starts_at));
  perform private.push_enqueue(a.user_id, 'plan_soon', private.plan_soon_ref(e.id, e.starts_at), e.space_id, e.title, '', e.starts_at,
          '/app/calendar', e.starts_at - interval '60 minutes', e.starts_at)
     from public.events e
     cross join lateral private.push_audience(e.space_id, null) a
    where e.deleted_at is null and not e.all_day
      and e.starts_at > now() and e.starts_at <= now() + interval '65 minutes'
      and not exists (select 1 from public.event_responses r where r.event_id = e.id and r.member_id = a.member_id and r.answer = 'no');

  -- Poll closing today or tomorrow and you haven't voted.
  perform private.push_enqueue(a.user_id, 'poll_closing', p.id::text, p.space_id, p.question,
          case when p.closes_on <= (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date then 'today' else 'tomorrow' end,
          null, '/app/space?id=' || p.space_id || '&tab=polls', now(), (p.closes_on + 1)::timestamptz)
     from public.polls p
     cross join lateral private.push_audience(p.space_id, null) a
     left join public.notification_prefs np on np.user_id = a.user_id
    where p.deleted_at is null and p.confirmed_option_id is null and p.closes_on is not null
      and p.closes_on between (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date
                          and (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date + 1
      and not exists (select 1 from public.poll_votes v join public.poll_options o on o.id = v.option_id
                       where o.poll_id = p.id and v.member_id = a.member_id);

  -- Pro: your to-dos due today (round-up). Private ones only for their creator.
  perform private.push_enqueue(m.user_id, 'task_due', t.id || ':' || t.due_on, t.space_id, t.title, '',
          case when (to_jsonb(t) ->> 'due_time') is null then null
               else (t.due_on + (to_jsonb(t) ->> 'due_time')::time)::timestamp at time zone coalesce(np.tz, 'Europe/Prague') end,
          '/app/space?id=' || t.space_id || '&tab=tasks', now(), (t.due_on + 1)::timestamptz)
     from public.tasks t
     join public.space_members m on m.id = t.assignee_id and m.user_id is not null
     left join public.notification_prefs np on np.user_id = m.user_id
    where t.deleted_at is null and not t.done and t.due_on is not null
      and t.remind is null -- these have their own alert below
      and t.due_on = (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date
      and (not coalesce((to_jsonb(t) ->> 'is_private')::boolean, false) or t.created_by = m.user_id)
      and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
      and private.user_has_pro(m.user_id);

  -- Pro: long-term reminders (WCW-224), from 09:00 on the person's own clock: the day one comes up,
  -- a week before its date when it came up long before that, and on the day. For the one it is given
  -- to, or everyone in the space when that is nobody with an account. Private ones only for their
  -- creator. Not when it was added today, and not to whoever changed it today after 09:00: they know.
  -- One still waiting out quiet hours goes first when it was done, put off or changed in between.
  delete from private.push_queue q
   where q.kind = 'remind' and q.done_at is null
     and not exists (
       select 1 from public.tasks t
        where t.id::text = split_part(q.ref, ':', 1) and t.due_on::text = split_part(q.ref, ':', 2)
          and t.remind is not null and t.deleted_at is null and not t.done
          and (not t.is_private or t.created_by = q.user_id)
          and (split_part(q.ref, ':', 3) = split_part(q.ref, ':', 2)
               or ((t.due_on - (t.remind ->> 'days')::numeric::int)::text <= split_part(q.ref, ':', 3)
                   and coalesce(t.remind ->> 'later', '') <= split_part(q.ref, ':', 3))));
  perform private.push_enqueue(a.user_id, 'remind', t.id || ':' || t.due_on || ':' || c.today, t.space_id, t.title,
          t.due_on::text, null, '/app/reminders?r=' || t.id, now(), (c.today + 1)::timestamp at time zone c.tz)
     from public.tasks t
     join public.spaces sp on sp.id = t.space_id and sp.archived_at is null
     cross join lateral private.push_audience(t.space_id, null) a
     left join public.notification_prefs np on np.user_id = a.user_id
     cross join lateral (select coalesce(np.tz, 'Europe/Prague') as tz,
                                (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date as today,
                                (now() at time zone coalesce(np.tz, 'Europe/Prague'))::time as clock) c
     cross join lateral (select (t.remind ->> 'days')::numeric::int as days,
                                coalesce(t.remind ->> 'later', '') as later) r
    where t.remind is not null and t.deleted_at is null and not t.done
      and t.due_on between current_date - 1 and current_date + 368
      and c.clock >= '09:00' and c.today <= t.due_on
      and (c.today = t.due_on
           or (c.today = t.due_on - r.days and r.later <= c.today::text)
           or (c.today::text = r.later and c.today > t.due_on - r.days) -- a leftover from before its last turn says nothing
           or (c.today = t.due_on - 7 and r.days >= 14 and r.later <= c.today::text))
      and (t.created_at at time zone c.tz)::date < c.today
      and not coalesce(t.edited_by = a.member_id and (t.edited_at at time zone c.tz) >= c.today + '09:00'::time, false)
      and (not t.is_private or t.created_by = a.user_id)
      and (t.assignee_id is null or t.assignee_id = a.member_id
           or not exists (select 1 from public.space_members m where m.id = t.assignee_id and m.user_id is not null))
      and private.user_has_pro(a.user_id);

  -- Pro: a nudge once a week when a shared list has 3 or more things on it.
  perform private.push_enqueue(a.user_id, 'groceries', g.space_id || ':' || to_char(now(), 'IYYY-IW'), g.space_id, '', g.n::text,
          null, '/app/space?id=' || g.space_id || '&tab=shopping', now(), now() + interval '2 days')
     from (select space_id, count(*) as n from public.shopping_items
            where deleted_at is null and not done group by space_id having count(*) >= 3) g
     join public.spaces sp on sp.id = g.space_id and sp.kind <> 'personal' and sp.archived_at is null
     cross join lateral private.push_audience(g.space_id, null) a
    where private.user_has_pro(a.user_id);

  -- Pro: everyone who shares free time in a space is free for 2+ hours in the next week, by the rule the app
  -- itself follows (private.next_together, WCW-252). What waits for the round-up with another hour is dropped.
  delete from private.push_queue q
   where q.kind = 'together' and q.done_at is null and q.at is distinct from private.next_together(q.space_id);
  perform private.push_enqueue(a.user_id, 'together', f.space_id || ':' || to_char(now(), 'IYYY-IW'), f.space_id, '', '',
          f.starts_at, '/app/find-time', now(), f.starts_at)
     from (
       select sp.id as space_id, private.next_together(sp.id) as starts_at
         from public.spaces sp
        where sp.kind <> 'personal' and sp.archived_at is null
          and exists (select 1 from public.availability c
                       where c.space_id = sp.id and c.deleted_at is null and c.status = 'free'
                         and c.ends_at > now() + interval '12 hours' and c.starts_at < now() + interval '7 days')
     ) f
     cross join lateral private.push_audience(f.space_id, null) a
    where f.starts_at is not null and private.user_has_pro(a.user_id);

  -- Housekeeping: finished rows go after 30 days.
  delete from private.push_queue where done_at is not null and done_at < now() - interval '30 days';
end $$;
revoke execute on function private.push_scan() from public, anon, authenticated;

-- ---------------------------------------------------------------- 4. joining, and the account export
-- Latest definition: 20261229110000_joined_unanswered.sql. Change: ask_answers.
create or replace function private.member_joined() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.event_responses where member_id = new.id;
  -- The person's own answer is news for whoever made the plan, also when somebody had once entered the same for the name.
  delete from private.push_queue where kind = 'whos_in' and space_id = new.space_id and split_part(ref, ':', 2) = new.id::text;
  delete from private.moved_answers where member_id = new.id;
  delete from public.ask_answers where member_id = new.id;
  -- A name somebody left behind with their account (delete_my_account) had votes of its own: they aren't the new person's.
  delete from public.poll_votes where member_id = new.id and (created_by is not null or not new.by_link or new.display_name = 'Former member');
  return null;
end $$;
revoke execute on function private.member_joined() from public, anon, authenticated;

-- Latest definition: 20261223100000_export_optional_tables.sql. Change: asks and ask_answers.
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare v jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  v := jsonb_build_object(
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
  if to_regclass('public.expense_thanks') is not null then
    v := v || jsonb_build_object('expense_thanks', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.expense_thanks x));
  end if;
  if to_regclass('public.meals') is not null then
    v := v || jsonb_build_object('meals', (select coalesce(jsonb_agg(to_jsonb(x) order by x.meal_date), '[]') from public.meals x));
  end if;
  if to_regclass('public.meal_templates') is not null then
    v := v || jsonb_build_object('meal_templates', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.meal_templates x));
  end if;
  if to_regclass('public.asks') is not null then
    v := v || jsonb_build_object('asks', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.asks x),
      'ask_answers', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.ask_answers x));
  end if;
  return v;
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;
