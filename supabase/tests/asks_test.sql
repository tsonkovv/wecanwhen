-- WCW-259: questions with a one-tap answer. Members read; a question goes up once, is never changed and only whoever
-- asked takes it back; everybody answers for themselves; alerts name what is asked about without telling a private
-- task. Same conventions as rls_test.sql: one transaction that always aborts, ends with "ALL PASSED (n checks)" or
-- "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a9', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b9', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'authenticated', 'authenticated', 'cleo@test.invalid', '{"display_name":"Cleo"}');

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
create or replace function pg_temp.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function pg_temp.fails(name text, stmt text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := true; end;
  perform pg_temp.check(name, ok);
end $$;

-- Ana's Home with Ben (joins) and Sam (named, no account). Cleo is a stranger.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m, null::uuid as ev, null::uuid as task, null::uuid as secret,
  null::uuid as q, null::uuid as offer, null::uuid as chore;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a9'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b9'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
select u, 'https://fcm.googleapis.com/fcm/send/' || u, repeat('p', 87), repeat('a', 22)
  from unnest(array['00000000-0000-0000-0000-0000000000a9', '00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-0000000000c9']::uuid[]) u;
create or replace function pg_temp.alerts(u uuid, k text) returns text language sql security definer as $$
  select coalesce(string_agg(subject || '|' || detail, '; ' order by id), '-') from private.push_queue where user_id = u and kind = k
$$;
grant execute on function pg_temp.alerts(uuid, text) to authenticated;

set session_replication_role = replica; -- a private task is part of Pro
with t as (insert into public.tasks (space_id, title, is_private) select home, 'Secret gift', true from ids returning id) update ids set secret = (select id from t);
set session_replication_role = origin;

-- ---------------------------------------------------------------- asking
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
with e as (insert into public.events (space_id, title, starts_at, ends_at) select home, 'Pizza', now() + interval '2 days', now() + interval '2 days 2 hours' from ids returning id)
update ids set ev = (select id from e);
with t as (insert into public.tasks (space_id, title, assignee_id) select home, 'Bins', ben_m from ids returning id) update ids set task = (select id from t);
with a as (insert into public.asks (space_id, item_kind, item_ids, created_by) select home, 'event', array[ev], '00000000-0000-0000-0000-0000000000b9' from ids returning id)
update ids set q = (select id from a);
select pg_temp.check('the server says who asked', (select created_by from public.asks where id = (select q from ids)) = '00000000-0000-0000-0000-0000000000a9');
select pg_temp.check('the other person hears of it, with its name', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') = 'Pizza|Ana');
select pg_temp.check('the one who asked does not', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_new') = '-');
select pg_temp.check('a question that is there stays as it was asked', pg_temp.rows('update public.asks set item_kind = ''task''') = 0);
select pg_temp.fails('nothing asked about', 'insert into public.asks (space_id, item_kind, item_ids) select home, ''task'', array[]::uuid[] from ids');
select pg_temp.fails('an end before the start', 'insert into public.asks (space_id, item_kind, item_ids, starts_at, ends_at) select home, ''event'', array[ev], now(), now() - interval ''1 hour'' from ids');
select pg_temp.fails('a time for something that is no plan', 'insert into public.asks (space_id, item_kind, item_ids, starts_at, ends_at) select home, ''task'', array[task], now(), now() + interval ''1 hour'' from ids');
-- why somebody asks (WCW-260): one fixed word, only with another time for a plan, and never in an alert
savepoint why;
insert into public.asks (space_id, item_kind, item_ids, starts_at, ends_at, reason) select home, 'event', array[ev], now() + interval '2 days', now() + interval '2 days 30 minutes', 'low_battery' from ids;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('the other person reads why', (select reason from public.asks where starts_at is not null) = 'low_battery');
select pg_temp.check('the alert says how long the shorter evening is', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') like '%Pizza|Ana · 30 min%');
select pg_temp.check('the alert does not tell', not exists (select 1 from public.asks a where pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') ilike '%batter%'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select pg_temp.check('a stranger reads nothing of it', (select count(*) from public.asks where reason is not null) = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
select pg_temp.check('the export has it', public.export_my_data()::text like '%low_battery%');
reset role;
select private.push_scan();
select pg_temp.check('why somebody asked stays while it is new', (select count(*) from public.asks where reason is not null) = 1);
update public.asks set created_at = now() - interval '15 days' where reason is not null;
select private.push_scan();
select pg_temp.check('and is gone after two weeks, the question isn''t', (select count(*) from public.asks where reason is not null) = 0 and (select count(*) from public.asks where starts_at is not null) = 1);
rollback to savepoint why;
reset role;
-- three who can answer: another time needs everybody's yes, so one no settles it for the others
insert into public.space_members (space_id, user_id, display_name) select home, '00000000-0000-0000-0000-0000000000c9', 'Cat' from ids;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) select '00000000-0000-0000-0000-0000000000c9', 'https://push.example/cat', p256dh, auth from public.push_subscriptions limit 1;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.asks (space_id, item_kind, item_ids, starts_at, ends_at) select home, 'event', array[ev], now() + interval '3 days', now() + interval '3 days 1 hour' from ids;
reset role;
select private.push_scan();
select pg_temp.check('another time asks everybody', pg_temp.alerts('00000000-0000-0000-0000-0000000000c9', 'ask_new') = 'Pizza|Ana');
insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, (select id from public.asks where starts_at is not null), ben_m, 'yes' from ids;
select private.push_scan();
select pg_temp.check('one yes is not the end of it', pg_temp.alerts('00000000-0000-0000-0000-0000000000c9', 'ask_new') = 'Pizza|Ana');
update public.ask_answers set answer = 'no';
select private.push_scan();
select pg_temp.check('one no is', pg_temp.alerts('00000000-0000-0000-0000-0000000000c9', 'ask_new') = '-');
rollback to savepoint why;
-- whoever asked first has left the space
reset role;
set session_replication_role = replica;
update public.asks set created_by = '00000000-0000-0000-0000-0000000000c9' where id = (select q from ids);
set session_replication_role = origin;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
insert into public.asks (space_id, item_kind, item_ids, starts_at, ends_at) select home, 'event', array[ev], now() + interval '3 days', now() + interval '3 days 2 hours' from ids;
reset role;
select pg_temp.check('another time then reaches whoever is still here', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_new') = 'Pizza|Ben');
rollback to savepoint why;
select pg_temp.fails('no words of their own', 'insert into public.asks (space_id, item_kind, item_ids, starts_at, ends_at, reason) select home, ''event'', array[ev], now() + interval ''2 days'', now() + interval ''3 days'', ''I am ill'' from ids');
select pg_temp.fails('no reason without another time', 'insert into public.asks (space_id, item_kind, item_ids, reason) select home, ''event'', array[ev], ''low_battery'' from ids');
select pg_temp.check('sent twice it is there once', pg_temp.rows('insert into public.asks (id, space_id, item_kind, item_ids) select q, home, ''event'', array[ev] from ids on conflict do nothing') = 0);
-- a task given to Ben: one alert, not two
with a as (insert into public.asks (space_id, item_kind, item_ids) select home, 'task', array[task] from ids returning id) update ids set chore = (select id from a);
select pg_temp.check('a task that is asked about is not announced twice', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'task_assigned') = '-'
  and pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') = 'Pizza|Ana; Bins|Ana');
-- who hears of no questions still hears of a task given to them
reset role;
insert into public.notification_prefs (user_id, whos_in) values ('00000000-0000-0000-0000-0000000000b9', false) on conflict (user_id) do update set whos_in = false;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
create temp table quiet as with t as (insert into public.tasks (space_id, title, assignee_id) select home, 'Post', ben_m from ids returning id) select id from t;
insert into public.asks (space_id, item_kind, item_ids) select home, 'task', array[quiet.id] from ids, quiet;
reset role;
select pg_temp.check('somebody without questions keeps the plain alert', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'task_assigned') like 'Post|%');
delete from private.push_queue where subject = 'Post';
delete from public.asks where item_ids[1] = (select id from quiet);
delete from public.tasks where id = (select id from quiet);
delete from public.notification_prefs where user_id = '00000000-0000-0000-0000-0000000000b9';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.asks (space_id, item_kind, item_ids) select home, 'task', array[secret] from ids;
select pg_temp.check('a private task is never named', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') not like '%gift%');
reset role;

-- ---------------------------------------------------------------- answering
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('members see it', (select count(*) from public.asks where id = (select q from ids)) = 1);
insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, chore, ben_m, 'yes' from ids;
select pg_temp.check('whoever asked hears the answer', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_answered') = 'Bins|Ben: yes');
update public.ask_answers set answer = 'no' where ask_id = (select chore from ids);
select pg_temp.check('only the last word goes out', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_answered') = 'Bins|Ben: no');
select pg_temp.fails('nobody answers for somebody else', 'insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, chore, ana_m, ''yes'' from ids');
select pg_temp.fails('nor for a name nobody has joined as', 'insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, chore, sam_m, ''yes'' from ids');
select pg_temp.fails('there are three answers', 'insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, q, ben_m, ''perhaps'' from ids');
select pg_temp.check('nobody else takes a question back', pg_temp.rows('delete from public.asks where id = (select q from ids)') = 0);
-- another time goes to whoever asked first
with a as (insert into public.asks (space_id, item_kind, item_ids, starts_at, ends_at) select home, 'event', array[ev], now() + interval '3 days', now() + interval '3 days 2 hours' from ids returning id)
update ids set offer = (select id from a);
select pg_temp.check('another time reaches the one who asked', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_new') = 'Pizza|Ben');
reset role;

-- ---------------------------------------------------------------- what waits and is no longer true
-- Quiet hours hold alerts back for a whole night. What was settled meanwhile is no news in the morning.
select private.push_scan();
select pg_temp.check('what is still open stays in the queue', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_new') = 'Pizza|Ben'
  and pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_answered') = 'Bins|Ben: no');
select pg_temp.check('an own answer or an own other time takes the question off', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') = '-');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
delete from public.ask_answers where ask_id = (select chore from ids);
reset role;
select private.push_scan();
select pg_temp.check('an answer taken back is not announced', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_answered') = '-');
savepoint s1;
update public.events set starts_at = (select starts_at from public.asks where id = ids.offer), ends_at = (select ends_at from public.asks where id = ids.offer) from ids where events.id = ids.ev;
select private.push_scan();
select pg_temp.check('a time the plan has already is no question', pg_temp.alerts('00000000-0000-0000-0000-0000000000a9', 'ask_new') = '-');
rollback to savepoint s1;
-- three people: one takes the task, the others are not asked any more; what is gone is not asked about
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.asks (space_id, item_kind, item_ids) select home, 'task', array[task] from ids;
reset role;
savepoint s2;
insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, (select id from public.asks where item_ids[1] = ids.task and id <> ids.chore), ana_m, 'change' from ids;
select private.push_scan();
select pg_temp.check('one person takes it: nobody else is asked', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') = '-');
rollback to savepoint s2;
select private.push_scan();
select pg_temp.check('until then everybody is', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') = 'Bins|Ana');
savepoint s3;
update public.tasks set done = true where id = (select task from ids);
select private.push_scan();
select pg_temp.check('what is done is not asked about', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') = '-');
rollback to savepoint s3;
delete from public.asks where item_ids[1] = (select task from ids) and id <> (select chore from ids);
select private.push_scan();
select pg_temp.check('nor what was taken back', pg_temp.alerts('00000000-0000-0000-0000-0000000000b9', 'ask_new') = '-');
insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, chore, ben_m, 'no' from ids;

-- ---------------------------------------------------------------- strangers
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select pg_temp.check('a stranger sees no question', (select count(*) from public.asks) = 0);
select pg_temp.check('and no answer', (select count(*) from public.ask_answers) = 0);
select pg_temp.fails('and asks nothing here', 'insert into public.asks (space_id, item_kind, item_ids) select home, ''event'', array[ev] from ids');
select pg_temp.fails('and answers nothing here', 'insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, q, ben_m, ''yes'' from ids');
-- pointing from an own space at somebody else's plan says nothing about it
create temp table mine as select space_id as id from public.space_members where user_id = '00000000-0000-0000-0000-0000000000c9';
insert into public.asks (space_id, item_kind, item_ids) select mine.id, 'event', array[ids.ev] from mine, ids;
reset role;
select pg_temp.check('a plan of another space is never named', not exists (select 1 from private.push_queue where user_id = '00000000-0000-0000-0000-0000000000c9'));
select pg_temp.fails('an answer keeps to the space of its question', 'insert into public.ask_answers (space_id, ask_id, member_id, answer) select mine.id, ids.q, (select id from public.space_members where space_id = mine.id limit 1), ''yes'' from mine, ids');

-- ---------------------------------------------------------------- undo, export, archive, joining
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
select pg_temp.check('the export has them', jsonb_array_length(public.export_my_data() -> 'asks') = 4 and jsonb_array_length(public.export_my_data() -> 'ask_answers') = 1);
select pg_temp.check('whoever asked takes it back', pg_temp.rows('delete from public.asks where id = (select chore from ids)') = 1);
select pg_temp.check('its answers go with it', (select count(*) from public.ask_answers) = 0);
reset role;
update public.spaces set archived_at = now() where id = (select home from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
select pg_temp.fails('nothing is asked in an archived space', 'insert into public.asks (space_id, item_kind, item_ids) select home, ''event'', array[ev] from ids');
reset role;
update public.spaces set archived_at = null where id = (select home from ids);
insert into public.ask_answers (space_id, ask_id, member_id, answer) select home, q, sam_m, 'yes' from ids; -- somebody who has left since
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
update ids set tok = public.create_invitation(home, sam_m);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select public.claim_invitation((select tok from ids));
reset role;
select pg_temp.check('who joins as a name has said nothing yet', (select count(*) from public.ask_answers) = 0);

-- ---------------------------------------------------------------- złoty
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
update public.profiles set currency = 'PLN' where id = '00000000-0000-0000-0000-0000000000a9';
select pg_temp.check('złoty in the profile', (select currency from public.profiles where id = '00000000-0000-0000-0000-0000000000a9') = 'PLN');
set constraints all deferred;
select public.save_cost(gen_random_uuid(), home, 'Bread', ana_m, 'PLN', 450, null, jsonb_build_array(jsonb_build_object('member_id', ana_m, 'amount_minor', 450))) from ids;
set constraints all immediate;
select pg_temp.check('and on a cost', (select count(*) from public.expenses where currency = 'PLN') = 1);
select pg_temp.fails('no currency nobody knows', 'update public.profiles set currency = ''XXX''');
-- ---------------------------------------------------------------- counts
select public.count_together_step(s) from unnest(array['drop_created', 'drop_created', 'drop_confirmed', 'partner_answered', 'low_battery_proposed', 'low_battery_accepted', 'score_tick', 'week_picture_shared']) s;
select pg_temp.fails('only steps it knows', 'select public.count_together_step(''Pizza on Friday'')');
reset role;
select pg_temp.check('the week adds up', (select drop_created = 2 and drop_confirmed = 1 and confirmed_per_created = 0.5 and answered_per_confirmed = 1 from private.wave1_weekly limit 1));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
