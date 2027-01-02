-- WCW-261: what people said about a plan that has passed, in the list history: everybody in the space reads it and may say
-- it, nobody rewrites it, it stays for a run of weeks while the rest of the history still goes after 30 days.
-- Same conventions as list_activity_test.sql. Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a7', 'authenticated', 'authenticated', 'ana7@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b7', 'authenticated', 'authenticated', 'ben7@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c7', 'authenticated', 'authenticated', 'cy7@test.invalid', '{"display_name":"Cy"}');

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, coalesce(cond, false));
  if not coalesce(cond, false) then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin
  execute stmt;
  return false;
exception when others then return true;
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, 'aaaaaaaa-0000-4000-8000-0000000000e1'::uuid as plan;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a7'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b7');

create or replace function pg_temp.say(what text, kind text default 'plans') returns text language sql as $$
  select format($q$insert into public.list_activity (space_id, list, item_id, title, action, was) values (%L, %L, %L, 'Plan', %L, '2026-12-29T18:00:00.000Z')$q$, home, kind, plan, what) from ids
$$;

-- Ana says it happened, and thinks again
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.check('all four words are taken',
  pg_temp.rows(pg_temp.say('kept')) + pg_temp.rows(pg_temp.say('moved')) + pg_temp.rows(pg_temp.say('missed')) + pg_temp.rows(pg_temp.say('reopened')) = 4);
select pg_temp.check('a plan is never bought or done', pg_temp.refused(pg_temp.say('done')));
select pg_temp.check('nothing on a list is kept or moved', pg_temp.refused(pg_temp.say('kept', 'tasks')) and pg_temp.refused(pg_temp.say('reopened', 'shopping')));
select pg_temp.check('no other word', pg_temp.refused(pg_temp.say('cancelled')));
select pg_temp.check('no other list', pg_temp.refused(pg_temp.say('kept', 'polls')));
reset role;

-- Ben reads it, says something else, and changes nothing of hers
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.check('Ben reads what Ana said', (select count(*) from public.list_activity where list = 'plans' and member_id = (select ana_m from ids)) = 4);
select pg_temp.check('Ben says it too', pg_temp.rows(pg_temp.say('kept')) = 1);
select pg_temp.check('under his own name', (select count(*) from public.list_activity where member_id = (select ben_m from ids)) = 1);
select pg_temp.check('nobody rewrites it', pg_temp.rows($q$update public.list_activity set action = 'missed'$q$) = 0);
select pg_temp.check('nobody takes it out', pg_temp.rows($q$delete from public.list_activity$q$) = 0);
select pg_temp.check('the export has it', jsonb_array_length(public.export_my_data() -> 'list_activity') = 5);
reset role;

-- Somebody else sees and says nothing
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c7');
select pg_temp.check('people outside the space read nothing', (select count(*) from public.list_activity) = 0);
select pg_temp.check('and say nothing', pg_temp.refused(pg_temp.say('kept')));
reset role;

-- How long it stays: a year and two months for a plan, 30 days for a list, both only when something new is written
delete from public.list_activity;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.rows(pg_temp.say(x)) from unnest(array['kept', 'missed', 'moved']) x;
select pg_temp.rows(pg_temp.say('done', 'tasks'));
reset role;
update public.list_activity set at = now() - case action when 'kept' then interval '400 days' when 'missed' then interval '430 days' when 'moved' then interval '1 day' else interval '40 days' end;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.rows(pg_temp.say('bought', 'shopping'));
reset role;
select pg_temp.check('an answer stays 420 days, a tick 30', (select array_agg(action order by action) from public.list_activity) = array['bought', 'kept', 'moved']);

-- The same in a space where nobody writes any more: the job of every day, which nobody can start from outside
update public.list_activity set at = now() - case action when 'kept' then interval '421 days' when 'moved' then interval '419 days' else interval '31 days' end;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.check('nobody starts it from outside', pg_temp.refused('select private.sweep_activity()'));
reset role;
select private.sweep_activity();
select pg_temp.check('a quiet space forgets as well', (select array_agg(action order by action) from public.list_activity) = array['moved']);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
