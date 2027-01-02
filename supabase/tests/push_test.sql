-- WCW-059 / WCW-D66: push notifications. Devices and choices are private to their
-- owner; only real push services are accepted; queue rows go to the right people
-- only (never the person who acted, never others' private to-dos, never people
-- without alerts on); the scan queues plan reminders and skips "can't make it".
-- Same conventions as rls_test.sql. Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon, service_role;
grant usage, select on sequence results_n_seq to authenticated, anon, service_role;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a9', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b9', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'authenticated', 'authenticated', 'cy@test.invalid', '{"display_name":"Cy"}');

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
create or replace function pg_temp.q(u text, k text) returns int language sql as $$
  select count(*)::int from private.push_queue where user_id = u::uuid and kind = k;
$$;

-- Ana owns Home with Ben (account) and Sam (named, no account). Cy is a stranger.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as ev, null::uuid as ev2;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a9'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b9');

-- Devices
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
select public.push_subscribe('https://fcm.googleapis.com/fcm/send/ana-phone', repeat('A', 87), repeat('a', 22), 'Europe/Prague');
select pg_temp.check('a device can be saved', (select count(*) from public.push_subscriptions) = 1);
select pg_temp.check('saving a device stores the time zone', (select tz from public.notification_prefs) = 'Europe/Prague');
select pg_temp.fails('only real push services', $q$select public.push_subscribe('https://attacker.example/hook', repeat('A', 87), repeat('a', 22))$q$);
select pg_temp.fails('no direct writes to devices', $q$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000a9', 'https://fcm.googleapis.com/x', repeat('A', 87), repeat('a', 22))$q$);
select pg_temp.fails('unknown time zones are refused', $q$update public.notification_prefs set tz = 'Mars/Base'$q$);
update public.notification_prefs set groceries = true, quiet_from = '23:00';
select pg_temp.check('own choices can change', (select groceries from public.notification_prefs));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('nobody sees another person''s devices', (select count(*) from public.push_subscriptions) = 0);
select pg_temp.check('nobody sees another person''s choices', (select count(*) from public.notification_prefs) = 0);
select pg_temp.fails('nobody reads the queue', $q$select count(*) from private.push_queue$q$);
select pg_temp.fails('nobody runs the sender functions', $q$select * from private.push_due(10)$q$);
select public.push_subscribe('https://web.push.apple.com/ben-phone', repeat('B', 87), repeat('b', 22), 'Europe/London');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select pg_temp.fails('a stranger cannot read keys of the sender', $q$select private.push_secret('push_vapid_private')$q$);
reset role;

-- Ana adds a poll: Ben hears, Ana does not.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.polls (space_id, question) select home, 'Where shall we eat?' from ids;
reset role;
select pg_temp.check('new poll: the other member is told', pg_temp.q('00000000-0000-0000-0000-0000000000b9', 'poll_new') = 1);
select pg_temp.check('new poll: not the person who made it', pg_temp.q('00000000-0000-0000-0000-0000000000a9', 'poll_new') = 0);
select pg_temp.check('the queue carries the space name', (select space_name from private.push_queue where kind = 'poll_new') = 'Home');

-- Ana makes a plan; Ben answers; Ana hears once per answer, not when she answers herself.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
with e as (insert into public.events (space_id, title, starts_at, ends_at) select home, 'Dinner', now() + interval '50 minutes', now() + interval '3 hours' from ids returning id)
update ids set ev = (select id from e);
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ana_m, 'going' from ids;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ben_m, 'maybe' from ids;
update public.event_responses set answer = 'maybe' where member_id = (select ben_m from ids);
reset role;
select pg_temp.check('who''s in: the planner hears an answer', pg_temp.q('00000000-0000-0000-0000-0000000000a9', 'whos_in') = 1);
select pg_temp.check('who''s in: same answer again is not news', pg_temp.q('00000000-0000-0000-0000-0000000000a9', 'whos_in') = 1);
select pg_temp.check('who''s in: says who and what', (select detail from private.push_queue where kind = 'whos_in') = 'Ben is a maybe');
select pg_temp.check('who''s in: own answer is not news', pg_temp.q('00000000-0000-0000-0000-0000000000b9', 'whos_in') = 0);

-- To-dos: the assignee hears, the giver does not; nothing for people without devices.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.tasks (space_id, title, assignee_id) select home, 'Book the vet', ben_m from ids;
insert into public.tasks (space_id, title, assignee_id) select home, 'Buy stamps', ana_m from ids;
reset role;
select pg_temp.check('to-do: the assignee is told', pg_temp.q('00000000-0000-0000-0000-0000000000b9', 'task_assigned') = 1);
select pg_temp.check('to-do: giving yourself one is not news', pg_temp.q('00000000-0000-0000-0000-0000000000a9', 'task_assigned') = 0);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
update public.tasks set assignee_id = (select ana_m from ids) where title = 'Book the vet';
reset role;
select pg_temp.check('to-do: handing it over tells the new assignee', pg_temp.q('00000000-0000-0000-0000-0000000000a9', 'task_assigned') = 1);

-- Scan: plan reminder for everyone with a device, except who can't make it.
select private.push_scan();
select pg_temp.check('plan soon: both members queued', (select count(*) from private.push_queue where kind = 'plan_soon') = 2);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
with e as (insert into public.events (space_id, title, starts_at, ends_at) select home, 'Swim', now() + interval '40 minutes', now() + interval '2 hours' from ids returning id)
update ids set ev2 = (select id from e);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev2, ben_m, 'no' from ids;
reset role;
select private.push_scan();
select pg_temp.check('plan soon: not for people who said they can''t',
  (select count(*) from private.push_queue where kind = 'plan_soon' and ref like (select ev2::text from ids) || ':%') = 1);
select private.push_scan();
select pg_temp.check('scanning again queues nothing twice', (select count(*) from private.push_queue where kind = 'plan_soon') = 3);
-- A plan that moves (WCW-252): what waits says the new hour, and one announced already is announced again. Ben moves
-- it, so his "can't" is gone and he hears of it too.
update public.events set starts_at = now() + interval '30 minutes' where id = (select ev2 from ids);
select private.push_scan();
select pg_temp.check('plan soon: a moved plan waits with its new hour, once for each',
  (select count(*) = 2 and count(distinct user_id) = 2 and max(at) = min(at) and min(at) = now() + interval '30 minutes' from private.push_queue where kind = 'plan_soon' and ref like (select ev2::text from ids) || ':%'));
update private.push_queue set done_at = now() where kind = 'plan_soon' and ref like (select ev2::text from ids) || ':%';
update public.events set starts_at = now() + interval '55 minutes' where id = (select ev2 from ids);
select private.push_scan();
select pg_temp.check('plan soon: moved after it was announced, it is announced again',
  (select count(*) from private.push_queue where kind = 'plan_soon' and done_at is null and ref like (select ev2::text from ids) || ':%') = 2);
update public.events set starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours' where id = (select ev2 from ids);
select private.push_scan();
select pg_temp.check('plan soon: moved to later, nothing waits for the old hour',
  (select count(*) from private.push_queue where kind = 'plan_soon' and done_at is null and ref like (select ev2::text from ids) || ':%') = 0);
select pg_temp.check('free people get no Pro round-up items', (select count(*) from private.push_queue where kind in ('task_due', 'groceries', 'together')) = 0);
select pg_temp.check('nobody without Pro is Pro', not private.user_has_pro('00000000-0000-0000-0000-0000000000a9'));

-- Pro: Home becomes Pro. Ben's to-do due today, a 3-item list and shared free time get queued.
insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key,
  billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
select 'sub_test_push', home, '00000000-0000-0000-0000-0000000000a9', 'cus_test', 'wcw_pro_monthly_eur', 'month', 'EUR', 499, 'active', now(), now() from ids;
select pg_temp.check('a member of a Pro space is Pro', private.user_has_pro('00000000-0000-0000-0000-0000000000b9'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.tasks (space_id, title, assignee_id, due_on) select home, 'Bins', ben_m, (now() at time zone 'Europe/London')::date from ids;
insert into public.shopping_items (space_id, title) select home, x from ids, unnest(array['Milk', 'Eggs', 'Bread']) x;
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select home, ana_m, date_trunc('hour', now()) + interval '2 days', date_trunc('hour', now()) + interval '2 days 4 hours', 'free' from ids;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select home, ben_m, date_trunc('hour', now()) + interval '2 days 1 hour', date_trunc('hour', now()) + interval '2 days 5 hours', 'free' from ids;
reset role;
-- Sam (no account) has no free time entered, so nobody is "all free" yet.
select private.push_scan();
select pg_temp.check('Pro: to-do due today goes in the round-up', pg_temp.q('00000000-0000-0000-0000-0000000000b9', 'task_due') = 1);
select pg_temp.check('Pro: shopping list nudge', pg_temp.q('00000000-0000-0000-0000-0000000000b9', 'groceries') = 1);
select pg_temp.check('together: not while someone has no free time in', pg_temp.q('00000000-0000-0000-0000-0000000000b9', 'together') = 0);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select home, (select id from public.space_members where space_id = ids.home and display_name = 'Sam'),
         date_trunc('hour', now()) + interval '2 days', date_trunc('hour', now()) + interval '2 days 6 hours', 'free' from ids;
reset role;
select private.push_scan();
select pg_temp.check('together: everyone free for 2 hours is a match', pg_temp.q('00000000-0000-0000-0000-0000000000b9', 'together') = 1);
select pg_temp.check('together: the match starts when all are free',
  (select at from private.push_queue where kind = 'together' and user_id = '00000000-0000-0000-0000-0000000000b9') = date_trunc('hour', now()) + interval '2 days 1 hour');

-- The same rule as in the app (WCW-252): a plan, busy hours and the sleep after a night shift are not time together.
create or replace function pg_temp.next_h() returns numeric language sql as $$
  select extract(epoch from private.next_together((select home from ids)) - date_trunc('hour', now()) - interval '2 days') / 3600 $$;
select pg_temp.check('together: the hour everybody is free', pg_temp.next_h() = 1);
with e as (insert into public.events (space_id, title, starts_at, ends_at)
  select home, 'Cinema', date_trunc('hour', now()) + interval '2 days 1 hour', date_trunc('hour', now()) + interval '2 days 2 hours' from ids returning id)
update ids set ev2 = (select id from e);
select pg_temp.check('together: a plan takes its hours, what is left after it still counts', pg_temp.next_h() = 2);
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev2, m.id, 'no' from ids join public.space_members m on m.space_id = ids.home;
select pg_temp.check('together: a plan nobody comes to takes nothing', pg_temp.next_h() = 1);
update public.event_responses set answer = 'going' where event_id = (select ev2 from ids);
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select home, ana_m, date_trunc('hour', now()) + interval '2 days 3 hours', date_trunc('hour', now()) + interval '2 days 4 hours', 'busy' from ids;
select pg_temp.check('together: busy hours inside free ones are busy', pg_temp.next_h() is null);
-- What waits for the round-up follows: planned meanwhile, nobody hears that it is free.
select private.push_scan();
select pg_temp.check('together: planned before the round-up, the alert no longer waits',
  (select count(*) from private.push_queue where kind = 'together' and done_at is null and space_id = (select home from ids)) = 0);
delete from public.availability where status = 'busy' and space_id = (select home from ids);
select private.push_scan();
select pg_temp.check('together: and it waits with the hour that is left',
  (select count(*) = 2 and min(at) = date_trunc('hour', now()) + interval '2 days 2 hours' and max(at) = min(at) from private.push_queue where kind = 'together' and done_at is null and space_id = (select home from ids)));
insert into public.tasks (space_id, title, assignee_id, due_on, due_time, minutes)
  select home, 'Vet', ana_m, (x at time zone 'Europe/Prague')::date, (x at time zone 'Europe/Prague')::time, 30 from ids, (select date_trunc('hour', now()) + interval '2 days 3 hours' as x) y;
select pg_temp.check('together: a to-do at that time takes it', pg_temp.next_h() is null);
update public.tasks set done = true where title = 'Vet';
select pg_temp.check('together: a done one doesn''t', pg_temp.next_h() = 2);
select pg_temp.check('night shift: 22 to 6 is one, a day shift and a whole weekend are not',
  private.is_night_shift('2026-12-28 22:00+01', '2026-12-29 06:00+01', 'Europe/Prague')
  and not private.is_night_shift('2026-12-28 08:00+01', '2026-12-28 20:00+01', 'Europe/Prague')
  and not private.is_night_shift('2026-12-26 08:00+01', '2026-12-28 08:00+01', 'Europe/Prague')
  and not private.is_night_shift('2026-12-28 23:00+01', '2026-12-29 02:30+01', 'Europe/Prague'));

-- The sleep after a night shift that somebody marked busy (WCW-260) is that sleep, not another night shift. On a night without a clock change.
savepoint sleep;
delete from public.availability where space_id = (select home from ids);
update public.events set deleted_at = now() where space_id = (select home from ids);
create temp table night as select d as at from (select ((now() at time zone 'Europe/Prague')::date + n)::timestamp as d from generate_series(3, 4) n) x
  where (d + interval '1 day') at time zone 'Europe/Prague' - d at time zone 'Europe/Prague' = interval '24 hours' order by d limit 1;
create or replace function pg_temp.next_clock() returns text language sql as $$ select to_char(private.next_together((select home from ids)) at time zone 'Europe/Prague' - (select at from night), 'HH24:MI') $$;
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select home, m.id, at at time zone 'Europe/Prague', (at + interval '1 day') at time zone 'Europe/Prague', 'free' from ids join public.space_members m on m.space_id = ids.home, night;
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select home, ana_m, (at - interval '6 hours') at time zone 'Europe/Prague', (at + interval '3 hours') at time zone 'Europe/Prague', 'busy' from ids, night;
select pg_temp.check('together: after a shift until three, the sleep until ten', pg_temp.next_clock() = '10:00');
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select home, ana_m, (at + interval '3 hours') at time zone 'Europe/Prague', (at + interval '10 hours') at time zone 'Europe/Prague', 'busy' from ids, night;
select pg_temp.check('together: the same with that sleep marked busy', pg_temp.next_clock() = '10:00');
rollback to savepoint sleep;

-- Sender API as service_role
create temp table polls_q as select array_agg(id) as a from private.push_queue where kind = 'poll_new';
grant select on polls_q to service_role;
set local role service_role;
select pg_temp.check('sender sees what is due', (select count(*) from private.push_due(100)) >= 4);
select private.push_finish((select a from polls_q), 'sent');
select pg_temp.check('finished items leave the due list', (select count(*) from private.push_due(100) where kind = 'poll_new') = 0);
select private.push_count('00000000-0000-0000-0000-0000000000b9', current_date, false);
select private.push_count('00000000-0000-0000-0000-0000000000b9', current_date, true);
reset role;
select pg_temp.check('daily counter counts', (select sent from private.push_state where user_id = '00000000-0000-0000-0000-0000000000b9') = 2);
select pg_temp.check('round-up day is kept', (select digest_on from private.push_state where user_id = '00000000-0000-0000-0000-0000000000b9') = current_date);
create temp table ben_dev as select id from public.push_subscriptions where endpoint like '%ben-phone';
grant select on ben_dev to service_role;
set local role service_role;
select private.push_device_result((select id from ben_dev), true, false);
reset role;
select pg_temp.check('a device the push service forgot is removed', (select count(*) from public.push_subscriptions where endpoint like '%ben-phone') = 0);

-- Leaving: deleting an account takes its devices and choices with it.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select public.push_subscribe('https://updates.push.services.mozilla.com/wpush/v2/cy', repeat('C', 87), repeat('c', 22), 'Europe/Berlin');
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c9';
select pg_temp.check('deleting the account removes devices and choices',
  (select count(*) from public.push_subscriptions where user_id = '00000000-0000-0000-0000-0000000000c9') = 0
  and (select count(*) from public.notification_prefs where user_id = '00000000-0000-0000-0000-0000000000c9') = 0);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
