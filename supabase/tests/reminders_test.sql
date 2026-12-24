-- WCW-224 / WCW-D137: long-term reminders. The shape is checked; their alerts go out on the right
-- days (comes up, a week before, on the day, put off until), from nine on the person's own clock,
-- only to people with Pro, only to who it's for, never someone else's private one, once each.
-- One transaction that always aborts; ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional data only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon, service_role;
grant usage, select on sequence results_n_seq to authenticated, anon, service_role;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000224a1', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000224b2', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}');

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, cond);
  if cond is not true then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.fails(name text, stmt text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := true; end;
  perform pg_temp.check(name, ok);
end $$;

-- Two clocks that hold at any hour of the day the test runs: one where it is about noon, one before nine.
create temp table clocks as
  select 'Etc/GMT' || case when o < 0 then '+' || -o else '-' || o end as tz, extract(hour from now() at time zone 'UTC' + make_interval(hours => o)) as h
    from generate_series(-12, 14) o where o <> 0;
create temp table day as
  select tz, (now() at time zone tz)::date as today, (select tz from clocks where h between 4 and 8 limit 1) as early
    from clocks where h between 11 and 13 limit 1;
grant select on day to authenticated;

-- Ana owns Home with Ben (account) and Sam (named, no account).
select pg_temp.act_as('00000000-0000-0000-0000-0000000224a1');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ben_m, null::uuid as sam_m;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
select public.push_subscribe('https://fcm.googleapis.com/fcm/send/ana-224', repeat('A', 87), repeat('a', 22), (select tz from day));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000224b2');
select public.claim_invitation((select tok from ids));
select public.push_subscribe('https://web.push.apple.com/ben-224', repeat('B', 87), repeat('b', 22), (select tz from day));
select pg_temp.check('the switch is on by default', (select reminders from public.notification_prefs));
reset role;
update ids set
  ben_m = (select id from public.space_members where space_id = ids.home and display_name = 'Ben'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam');

-- The shape
select pg_temp.act_as('00000000-0000-0000-0000-0000000224a1');
insert into public.tasks (space_id, title, due_on, remind) select home, 'Shape', current_date, '{"days": 30, "about": "car", "last": "2026-01-14"}' from ids;
select pg_temp.check('a reminder can be saved', (select remind ->> 'days' from public.tasks where title = 'Shape') = '30');
select pg_temp.fails('days are needed', $q$update public.tasks set remind = '{"about": "car"}' where title = 'Shape'$q$);
select pg_temp.fails('days are a number', $q$update public.tasks set remind = '{"days": "30"}' where title = 'Shape'$q$);
select pg_temp.fails('whole days', $q$update public.tasks set remind = '{"days": 1.5}' where title = 'Shape'$q$);
select pg_temp.fails('at most a year ahead', $q$update public.tasks set remind = '{"days": 400}' where title = 'Shape'$q$);
select pg_temp.fails('an object, not a list', $q$update public.tasks set remind = '[30]' where title = 'Shape'$q$);
select pg_temp.fails('small', $q$update public.tasks set remind = jsonb_build_object('days', 30, 'last', (select string_agg(md5(i::text), '') from generate_series(1, 60) i)) where title = 'Shape'$q$);
update public.tasks set remind = null, due_on = null where title = 'Shape';
select pg_temp.check('it can turn back into a to-do', (select remind is null from public.tasks where title = 'Shape'));
reset role;

-- Things written down three days ago. In Home unless said otherwise.
create or replace function pg_temp.add(t text, due int, r jsonb, who uuid default null, by_ uuid default '00000000-0000-0000-0000-0000000224a1', only_me boolean default false, made interval default '3 days')
returns void language plpgsql as $$
begin
  set local session_replication_role = replica; -- keeps the dates below
  insert into public.tasks (space_id, title, due_on, remind, assignee_id, created_by, is_private, created_at, updated_at)
  select home, t, today + due, r, who, by_, only_me, now() - made, now() - made from ids, day;
  set local session_replication_role = origin;
end $$;
create or replace function pg_temp.told(t text, u text default null) returns int language sql as $$
  select count(*)::int from private.push_queue where kind = 'remind' and subject = t
     and (u is null or user_id = ('00000000-0000-0000-0000-0000000224' || u)::uuid);
$$;

select pg_temp.add('Comes up today', 30, '{"days": 30}');
select pg_temp.add('Not yet', 31, '{"days": 30}');
select pg_temp.add('Up since yesterday', 29, '{"days": 30}');
select private.push_scan();
select pg_temp.check('nobody without Pro is told', (select count(*) from private.push_queue where kind = 'remind') = 0);

insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
  billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
select 'sub_test_remind', home, '00000000-0000-0000-0000-0000000224a1', 'cus_test_224', 'wcw_pro_monthly_eur', 'month', 'EUR', 499, 'active', now(), now() from ids;

select pg_temp.add('A week to go', 7, '{"days": 30}');
select pg_temp.add('Short notice, a week to go', 7, '{"days": 7}');
select pg_temp.add('Up ten days, a week to go', 7, '{"days": 10}');
select pg_temp.add('On the day', 0, '{"days": 30}');
select pg_temp.add('Only on the day', 0, '{"days": 0}');
select pg_temp.add('Yesterday', -1, '{"days": 30}');
select pg_temp.add('For Ben', 30, '{"days": 30}', (select ben_m from ids));
select pg_temp.add('For Sam', 30, '{"days": 30}', (select sam_m from ids));
select pg_temp.add('Ana''s own', 30, '{"days": 30}', null, '00000000-0000-0000-0000-0000000224a1', true);
select pg_temp.add('Added today', 30, '{"days": 30}', null, '00000000-0000-0000-0000-0000000224a1', false, '0 days');
insert into public.tasks (space_id, title) select home, 'An ordinary to-do' from ids;
select pg_temp.add('Put off until today', 20, jsonb_build_object('days', 30, 'later', (select today from day)));
select pg_temp.add('Put off past the week', 7, jsonb_build_object('days', 30, 'later', (select today + 3 from day)));
select pg_temp.add('Put off past the day', 0, jsonb_build_object('days', 30, 'later', (select today + 3 from day)));
select pg_temp.add('Left over from its last turn', 200, jsonb_build_object('days', 30, 'later', (select today from day)));
select pg_temp.add('A date that isn''t one', 20, '{"days": 30, "later": "2026-13-45"}');
select private.push_scan();

select pg_temp.check('told the day it comes up, everyone in the space', pg_temp.told('Comes up today', 'a1') = 1 and pg_temp.told('Comes up today', 'b2') = 1);
select pg_temp.check('carries its date, so the days left are counted when it is sent', (select min(detail) from private.push_queue where kind = 'remind' and subject = 'Comes up today') = (select (today + 30)::text from day));
select pg_temp.check('opens the reminder', (select min(url) from private.push_queue where kind = 'remind' and subject = 'Comes up today') = '/app/reminders?r=' || (select id from public.tasks where title = 'Comes up today'));
select pg_temp.check('not before', pg_temp.told('Not yet') = 0);
select pg_temp.check('not every day', pg_temp.told('Up since yesterday') = 0);
select pg_temp.check('again a week before', pg_temp.told('A week to go', 'a1') = 1);
select pg_temp.check('short notice: that is the first time', pg_temp.told('Short notice, a week to go', 'a1') = 1);
select pg_temp.check('no second one after three days', pg_temp.told('Up ten days, a week to go') = 0);
select pg_temp.check('on the day', pg_temp.told('On the day', 'a1') = 1 and pg_temp.told('Only on the day', 'a1') = 1);
select pg_temp.check('nothing once it is past', pg_temp.told('Yesterday') = 0);
select pg_temp.check('given to someone: only they are told', pg_temp.told('For Ben', 'b2') = 1 and pg_temp.told('For Ben', 'a1') = 0);
select pg_temp.check('given to someone without an account: the others are', pg_temp.told('For Sam') = 2);
select pg_temp.check('a private one only tells its owner', pg_temp.told('Ana''s own', 'a1') = 1 and pg_temp.told('Ana''s own', 'b2') = 0);
select pg_temp.check('added today is not news', pg_temp.told('Added today') = 0);
select pg_temp.check('to-dos have their own alert', pg_temp.told('An ordinary to-do') = 0);
select pg_temp.check('put off: told when that is over', pg_temp.told('Put off until today', 'a1') = 1);
select pg_temp.check('put off: quiet until then', pg_temp.told('Put off past the week') = 0);
select pg_temp.check('put off never hides the day itself', pg_temp.told('Put off past the day', 'a1') = 1);
select pg_temp.check('put off once, then done: nothing on that old day', pg_temp.told('Left over from its last turn') = 0);
select pg_temp.check('a damaged date stops nothing', pg_temp.told('A date that isn''t one') = 0);

create temp table before as select count(*) as n from private.push_queue where kind = 'remind';
select private.push_scan();
select pg_temp.check('scanning again queues nothing twice', (select count(*) from private.push_queue where kind = 'remind') = (select n from before));

-- Its date is not also a "due today" to-do.
select pg_temp.add('Ben, today', 0, '{"days": 30}', (select ben_m from ids));
select private.push_scan();
select pg_temp.check('one alert on the day, not two',
  pg_temp.told('Ben, today', 'b2') = 1 and (select count(*) from private.push_queue where kind = 'task_due' and subject = 'Ben, today') = 0);

-- Changed later the same day: whoever did it knows, the others don't.
select pg_temp.add('Changed just now', 31, '{"days": 30}');
select pg_temp.act_as('00000000-0000-0000-0000-0000000224b2');
update public.tasks set due_on = due_on - 1 where title = 'Changed just now';
reset role;
select private.push_scan();
select pg_temp.check('changed today after nine: they know', pg_temp.told('Changed just now', 'b2') = 0);
select pg_temp.check('and the others are told', pg_temp.told('Changed just now', 'a1') = 1);

-- Who last changed it
select pg_temp.add('Who changed it', 100, '{"days": 30}');
select pg_temp.act_as('00000000-0000-0000-0000-0000000224b2');
update public.tasks set remind = remind || '{"later": "2030-01-01", "last": "2026-01-01"}' where title = 'Who changed it';
select pg_temp.check('putting it off is not a change', (select edited_by is null from public.tasks where title = 'Who changed it'));
update public.tasks set remind = remind || '{"days": 14}' where title = 'Who changed it';
select pg_temp.check('how early it comes up is', (select edited_by from public.tasks where title = 'Who changed it') = (select ben_m from ids));
reset role;

-- Still waiting out quiet hours when something happens to it: it doesn't go out any more.
select pg_temp.add(x, 30, '{"days": 30}') from unnest(array['Waits', 'Waits, done', 'Waits, put off', 'Waits, moved', 'Waits, later lead', 'Waits, deleted']) x;
select pg_temp.add('Waits on its day', 0, '{"days": 30}');
select private.push_scan();
select pg_temp.check('all of them are queued', (select count(*) from private.push_queue where kind = 'remind' and subject like 'Waits%') = 14);
update private.push_queue set done_at = now(), outcome = 'sent' where subject = 'Waits, deleted' and user_id::text like '%b2';
select pg_temp.act_as('00000000-0000-0000-0000-0000000224a1');
update public.tasks set done = true, done_at = now() where title = 'Waits, done';
update public.tasks set remind = remind || jsonb_build_object('later', (select today + 7 from day)) where title in ('Waits, put off', 'Waits on its day');
update public.tasks set due_on = due_on + 300 where title = 'Waits, moved';
update public.tasks set remind = '{"days": 7}' where title = 'Waits, later lead';
update public.tasks set deleted_at = now() where title = 'Waits, deleted';
reset role;
select private.push_scan();
select pg_temp.check('done, put off, moved, later or deleted: gone from the queue',
  (select count(*) from private.push_queue where done_at is null and subject like 'Waits,%') = 0);
select pg_temp.check('the ones nothing happened to stay', pg_temp.told('Waits') = 2 and pg_temp.told('Waits on its day') = 2);
select pg_temp.check('what was sent stays on record', (select count(*) from private.push_queue where subject = 'Waits, deleted' and outcome = 'sent') = 1);
select pg_temp.act_as('00000000-0000-0000-0000-0000000224a1');
update public.tasks set done = false where title = 'Waits, done';
reset role;
select private.push_scan();
select pg_temp.check('ticked by mistake and undone: told after all', pg_temp.told('Waits, done') = 2);

-- Before nine
select pg_temp.act_as('00000000-0000-0000-0000-0000000224b2');
update public.notification_prefs set tz = (select early from day);
reset role;
create temp table early as select (now() at time zone early)::date as today from day;
select pg_temp.add('Early', (select e.today - d.today from early e, day d), '{"days": 0}');
select private.push_scan();
select pg_temp.check('nothing before nine', pg_temp.told('Early', 'b2') = 0);

-- A new to-do alert for one that is given to you links to its page.
select pg_temp.act_as('00000000-0000-0000-0000-0000000224a1');
insert into public.tasks (space_id, title, assignee_id, due_on, remind) select home, 'Vet check-up', ben_m, current_date + 200, '{"days": 30}' from ids;
reset role;
select pg_temp.check('given to you: the alert opens its page',
  (select url from private.push_queue where kind = 'task_assigned' and subject = 'Vet check-up') like '/app/reminders?r=%');
select pg_temp.check('and carries its date instead of a weekday and an hour',
  (select detail from private.push_queue where kind = 'task_assigned' and subject = 'Vet check-up') = (current_date + 200)::text
  and (select at from private.push_queue where kind = 'task_assigned' and subject = 'Vet check-up') is null);

-- Counts and the sender
select pg_temp.act_as('00000000-0000-0000-0000-0000000224a1');
select public.count_notify('reminders', 'open');
reset role;
select private.notify_count_many(array['reminders'], 'sent');
select pg_temp.check('counted under its own name', (select sum(n) from private.notify_counts where type = 'reminders') = 2);
select pg_temp.check('the sender gets the switch', (select bool_and(prefs ? 'reminders') from private.push_due(1000) where kind = 'remind'));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
