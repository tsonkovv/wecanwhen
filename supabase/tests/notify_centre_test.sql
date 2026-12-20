-- WCW-203 (Muse item 12): notification preference centre. New choices have safe limits,
-- per-type counts take only fixed-list values from signed-in people, nobody reads them through
-- the API, the sender's counter works, and push_due hands the new choices to push-send.
-- One transaction that always aborts; ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional data only.
begin;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon, service_role;
grant usage, select on sequence results_n_seq to authenticated, anon, service_role;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000203a1', 'authenticated', 'authenticated', 'nora@test.invalid', '{"display_name":"Nora"}');

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, cond);
  if not cond then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.fails(name text, stmt text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := true; end;
  perform pg_temp.check(name, ok);
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000203a1');
insert into public.notification_prefs (user_id) values ('00000000-0000-0000-0000-0000000203a1')
  on conflict (user_id) do nothing;
select pg_temp.check('defaults keep today''s behaviour',
  (select max_per_day = 5 and not sleep_aware and quiet_days = '{}'::jsonb from public.notification_prefs));
update public.notification_prefs set max_per_day = 2, sleep_aware = true,
  quiet_days = '{"2026-12-22": [["08:00", "15:00"]]}';
select pg_temp.check('own choices saved', (select max_per_day = 2 and sleep_aware from public.notification_prefs));
select pg_temp.fails('no more than five a day', $q$update public.notification_prefs set max_per_day = 9$q$);
select pg_temp.fails('at least one a day', $q$update public.notification_prefs set max_per_day = 0$q$);
select pg_temp.fails('quiet days must be an object', $q$update public.notification_prefs set quiet_days = '[1]'$q$);
select pg_temp.fails('quiet days are capped in size',
  $q$update public.notification_prefs set quiet_days = jsonb_build_object('x', repeat('a', 5000))$q$);

select public.count_notify('polls', 'open');
select public.count_notify('polls', 'open');
select public.count_notify('polls', 'action');
select public.count_notify('plans', 'optout');
select pg_temp.fails('unknown type', $q$select public.count_notify('marketing', 'open')$q$);
select pg_temp.fails('the app cannot count sends', $q$select public.count_notify('polls', 'sent')$q$);
select pg_temp.fails('counts are not readable through the API', $q$select * from private.notify_counts$q$);
select pg_temp.fails('the sender counter is not for people', $q$select private.notify_count_many(array['polls'], 'sent')$q$);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.fails('signed-out visitors cannot count', $q$select public.count_notify('polls', 'open')$q$);
reset role;

set local role service_role;
select private.notify_count_many(array['polls', 'whos_in', 'nope'], 'sent');
select private.notify_count_many(array['polls'], 'sent');
select private.notify_count_many(array['polls'], 'open');
reset role;

select pg_temp.check('per-type counts add up',
  (select sum(n) filter (where type = 'polls' and what = 'sent') = 2
      and sum(n) filter (where type = 'polls' and what = 'open') = 2
      and sum(n) filter (where type = 'whos_in' and what = 'sent') = 1
      and sum(n) filter (where type = 'plans' and what = 'optout') = 1
      and count(*) filter (where type = 'nope') = 0
   from private.notify_counts));
select pg_temp.check('weekly view: action and opt-out rates',
  (select open_rate = 1 and action_rate = 0.5 from private.notify_weekly where type = 'polls'));
select pg_temp.check('push_due sees the new choices',
  (select (to_jsonb(np) - 'user_id' - 'updated_at') ?& array['max_per_day', 'sleep_aware', 'quiet_days']
   from public.notification_prefs np where user_id = '00000000-0000-0000-0000-0000000203a1'));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
