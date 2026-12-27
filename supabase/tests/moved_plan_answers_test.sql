-- WCW-252: a plan at another time asks again (events_moved). The mover's own yes or maybe stands, all the others are taken off
-- whichever app version moved it, and come back when it returns to the time they were given for (Undo). Same
-- conventions as rls_test.sql: one transaction that always aborts, ends with "ALL PASSED (n checks)" or
-- "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a7', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b7', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}');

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

-- Ana owns Home with Ben (joins with an account) and Sam (named, no account)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m, null::uuid as ev, null::uuid as ev2;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a7'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b7'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam');

-- Who answered what, in one line
create or replace function pg_temp.said(p uuid) returns text language sql security definer as $$
  select coalesce(string_agg(m.display_name || ' ' || r.answer, ', ' order by m.display_name), '-')
    from public.event_responses r join public.space_members m on m.id = r.member_id where r.event_id = p
$$;
grant execute on function pg_temp.said(uuid) to authenticated;
create or replace function pg_temp.at_hour(h int) returns timestamptz language sql as $$ select date_trunc('day', now()) + interval '3 days' + make_interval(hours => h) $$;

-- Ana plans dinner and a walk; all three answer the dinner
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
with e as (insert into public.events (space_id, title, starts_at, ends_at) select home, 'Dinner', pg_temp.at_hour(18), pg_temp.at_hour(20) from ids returning id)
update ids set ev = (select id from e);
with e as (insert into public.events (space_id, title, starts_at, ends_at) select home, 'Walk', pg_temp.at_hour(10), pg_temp.at_hour(11) from ids returning id)
update ids set ev2 = (select id from e);
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ana_m, 'going' from ids;
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, sam_m, 'maybe' from ids;
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ben_m, 'going' from ids;
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev2, ben_m, 'going' from ids;
reset role;

-- Ana changes the name, and saves the same hours again
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
update public.events set title = 'Pizza', starts_at = starts_at, ends_at = ends_at where id = (select ev from ids);
select pg_temp.check('another name asks nobody again', pg_temp.said((select ev from ids)) = 'Ana going, Ben going, Sam maybe');

-- She moves it, the way the app writes a changed plan (an upsert)
insert into public.events (id, space_id, title, starts_at, ends_at) select ev, home, 'Pizza', pg_temp.at_hour(19), pg_temp.at_hour(21) from ids
  on conflict (id) do update set title = excluded.title, starts_at = excluded.starts_at, ends_at = excluded.ends_at;
select pg_temp.check('another time: only the answer of the person who moved it stands', pg_temp.said((select ev from ids)) = 'Ana going');
select pg_temp.check('another plan keeps its answers', pg_temp.said((select ev2 from ids)) = 'Ben going');
select pg_temp.fails('nobody reads the answers that were put aside', 'select * from private.moved_answers');

-- Undo
update public.events set starts_at = pg_temp.at_hour(18), ends_at = pg_temp.at_hour(20) where id = (select ev from ids);
select pg_temp.check('back at its old time, the old answers stand again', pg_temp.said((select ev from ids)) = 'Ana going, Ben going, Sam maybe');

-- Moved for good; Ben answers the new time, then Ben moves it himself
update public.events set starts_at = pg_temp.at_hour(12), ends_at = pg_temp.at_hour(13) where id = (select ev from ids);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ben_m, 'maybe' from ids;
select pg_temp.check('he can answer the new time', pg_temp.said((select ev from ids)) = 'Ana going, Ben maybe');
update public.events set ends_at = pg_temp.at_hour(14) where id = (select ev from ids);
select pg_temp.check('a new end is another time too, and now his answer stands', pg_temp.said((select ev from ids)) = 'Ben maybe');
update public.events set starts_at = pg_temp.at_hour(18), ends_at = pg_temp.at_hour(20) where id = (select ev from ids);
select pg_temp.check('an answer from two moves ago doesn''t come back', pg_temp.said((select ev from ids)) = 'Ben maybe');
reset role;

-- "Can't" was said to the old time, also by the person who moves it now
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
update public.event_responses set answer = 'no' where event_id = (select ev2 from ids);
update public.events set starts_at = pg_temp.at_hour(15), ends_at = pg_temp.at_hour(16) where id = (select ev2 from ids);
select pg_temp.check('who moves a plan they can''t make is asked again too', pg_temp.said((select ev2 from ids)) = '-');
update public.events set starts_at = pg_temp.at_hour(10), ends_at = pg_temp.at_hour(11) where id = (select ev2 from ids);
select pg_temp.check('and Undo brings that back as well', pg_temp.said((select ev2 from ids)) = 'Ben no');
reset role;

-- The alert about an answer goes out once: not again because of Undo, and still if it hadn't gone out yet
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-0000000000a7', 'https://push.test.invalid/ana', repeat('k', 88), repeat('a', 22));
create or replace function pg_temp.waiting() returns text language sql security definer as $$
  select coalesce(string_agg(q.detail, ', ' order by q.detail), '-') from private.push_queue q where q.kind = 'whos_in' and q.done_at is null
$$;
create or replace function pg_temp.move(p uuid, h int) returns void language sql as $$
  update public.events set starts_at = pg_temp.at_hour(h), ends_at = pg_temp.at_hour(h + 1) where id = p
$$;
grant execute on function pg_temp.waiting() to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
update public.event_responses set answer = 'going' where event_id = (select ev2 from ids);
select pg_temp.check('Ana hears that he is going', pg_temp.waiting() = 'Ben is going');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.move((select ev2 from ids), 12);
select pg_temp.check('not once the plan is at another time', pg_temp.waiting() = '-');
select pg_temp.move((select ev2 from ids), 10);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.move((select ev2 from ids), 12);
select pg_temp.move((select ev2 from ids), 10);
select pg_temp.check('the mover''s own answer never moved', pg_temp.said((select ev2 from ids)) = 'Ben going');
reset role;
-- Sam's answer, given by Ben: heard once
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev2, sam_m, 'going' from ids;
delete from private.push_queue;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
update public.event_responses set answer = 'maybe' where event_id = (select ev2 from ids) and member_id = (select sam_m from ids);
select pg_temp.move((select ev2 from ids), 12);
select pg_temp.move((select ev2 from ids), 10);
select pg_temp.check('what she hadn''t heard yet still goes out after Undo', pg_temp.waiting() = 'Sam is a maybe');
reset role;
update private.push_queue set done_at = now();
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.move((select ev2 from ids), 12);
select pg_temp.move((select ev2 from ids), 10);
select pg_temp.check('what she has heard doesn''t', pg_temp.waiting() = '-' and pg_temp.said((select ev2 from ids)) = 'Ben going, Sam maybe');
reset role;

-- Without a person signed in (maintenance), and once the plan is gone
select set_config('request.jwt.claims', '', true);
update public.events set starts_at = pg_temp.at_hour(8) where id = (select ev from ids);
select pg_temp.check('maintenance takes nobody''s answer off', pg_temp.said((select ev from ids)) = 'Ben maybe');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
update public.events set starts_at = pg_temp.at_hour(9) where id = (select ev from ids);
reset role;
select pg_temp.check('what is put aside belongs to the plan', (select count(*) from private.moved_answers) = 1);
delete from public.events where id = (select ev from ids);
select pg_temp.check('and goes with it', (select count(*) from private.moved_answers) = 0);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
