-- "Did it happen?" gets one answer for everybody in the space (WCW-261, Wave 1 slice 3 "Today together").
--
-- The answer is a line in the list history that already syncs: list 'plans', one of four words, whose it is and when. Never the
-- plan's name: the line is called "Plan", and `was` holds when the plan was (for one over several days also when it ended). Read by the members of the space and written under
-- their own name like every other line, never rewritten or taken out; the newest one counts, `reopened` takes the one before
-- back. It stays 420 days, because the weeks in a row are counted from it; the rest of the history still goes after 30 days.
-- Both also in a space where nobody writes anything any more: a line used to go only when the space wrote a new one, so now a
-- small job looks once a day.
--
-- Additive: two checks take more than they did, one new check, two functions, one job a day. No rows change; the job takes
-- away history lines that are past their time already. Older app versions neither send
-- these lines nor show them: they read the history by list.
-- Rollback: select cron.unschedule('wcw-activity-sweep'); drop function private.sweep_activity(); delete from public.list_activity where list = 'plans'; drop list_activity_plans_check; the two checks as in
-- 20261215194500_task_activity.sql and trim_activity as in 20261215191500_list_activity.sql.
alter table public.list_activity drop constraint if exists list_activity_list_check;
alter table public.list_activity add constraint list_activity_list_check check (list in ('shopping', 'tasks', 'plans'));
alter table public.list_activity drop constraint if exists list_activity_action_check;
alter table public.list_activity add constraint list_activity_action_check
  check (action in ('added', 'bought', 'unbought', 'done', 'undone', 'edited', 'removed', 'cleared', 'kept', 'moved', 'missed', 'reopened'));
-- What is said about a plan is only ever said about a plan.
alter table public.list_activity add constraint list_activity_plans_check
  check ((list = 'plans') = (action in ('kept', 'moved', 'missed', 'reopened')));

-- Latest definition: 20261215191500_list_activity.sql. Change: answers about plans stay longer.
create or replace function private.trim_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.list_activity where space_id = new.space_id and at < now() - interval '30 days'
    and (list <> 'plans' or at < now() - interval '420 days');
  return null;
end $$;
revoke execute on function private.trim_activity() from public, anon, authenticated;

-- What is past its time in every space, also in one where nobody writes any more.
create or replace function private.sweep_activity() returns void
language sql security definer set search_path = '' as $$
  delete from public.list_activity where at < now() - interval '30 days' and (list <> 'plans' or at < now() - interval '420 days');
$$;
revoke execute on function private.sweep_activity() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('wcw-activity-sweep', '35 3 * * *', 'select private.sweep_activity()');
  end if;
end $$;
