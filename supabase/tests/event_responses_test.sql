-- WCW-052: who's in answers (event_responses). People answer for themselves or for
-- named people without an account, never for another account-holder; strangers
-- see nothing; plan deletion removes answers; archived spaces take no answers;
-- the account export includes them. Same conventions as
-- rls_test.sql: one transaction that always aborts, ends with
-- "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a3', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}');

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
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m, null::uuid as ev;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a3'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b3'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam');

-- Ana makes a plan and says she is going
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
with e as (insert into public.events (space_id, title, starts_at, ends_at) select home, 'Dinner', now(), now() + interval '2 hours' from ids returning id)
update ids set ev = (select id from e);
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ana_m, 'going' from ids;
select pg_temp.check('can answer for self', (select count(*) from public.event_responses where member_id = (select ana_m from ids)) = 1);
select pg_temp.fails('only going, maybe or no', format($q$
  insert into public.event_responses (space_id, event_id, member_id, answer) values (%L, %L, %L, 'yes')$q$,
  (select home from ids), (select ev from ids), (select sam_m from ids)));
reset role;

-- Ben, a plain member
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select pg_temp.check('members see everyone''s answers', (select count(*) from public.event_responses) = 1);
select pg_temp.fails('cannot answer as another account-holder', format($q$
  insert into public.event_responses (space_id, event_id, member_id, answer) values (%L, %L, %L, 'no')$q$,
  (select home from ids), (select ev from ids), (select ana_m from ids)));
select pg_temp.check('cannot change another account-holder''s answer (no rows changed)',
  pg_temp.rows(format($q$update public.event_responses set answer = 'no' where member_id = %L$q$, (select ana_m from ids))) = 0);
select pg_temp.check('cannot remove another account-holder''s answer (no rows deleted)',
  pg_temp.rows(format($q$delete from public.event_responses where member_id = %L$q$, (select ana_m from ids))) = 0);
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ben_m, 'maybe' from ids;
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, sam_m, 'going' from ids;
select pg_temp.check('can answer for self and for a named person without an account',
  (select count(*) from public.event_responses where member_id in ((select ben_m from ids), (select sam_m from ids))) = 2);
select pg_temp.check('can change own answer',
  pg_temp.rows(format($q$update public.event_responses set answer = 'going' where member_id = %L$q$, (select ben_m from ids))) = 1);
select pg_temp.check('answers carry the caller as created_by',
  (select created_by from public.event_responses where member_id = (select ben_m from ids)) = '00000000-0000-0000-0000-0000000000b3');
select pg_temp.check('the export includes answers',
  jsonb_array_length(public.export_my_data() -> 'event_responses') = 3);
reset role;

-- A stranger sees nothing
insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c3', 'authenticated', 'authenticated', 'cy@test.invalid', '{"display_name":"Cy"}');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check('people outside the space see no answers', (select count(*) from public.event_responses) = 0);
select pg_temp.fails('people outside the space cannot answer', format($q$
  insert into public.event_responses (space_id, event_id, member_id, answer) values (%L, %L, %L, 'going')$q$,
  (select home from ids), (select ev from ids), (select sam_m from ids)));
reset role;

-- Archived space takes no answers; deleting the plan removes its answers
update public.spaces set archived_at = now() where id = (select home from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check('no answer changes in an archived space (no rows changed)',
  pg_temp.rows(format($q$update public.event_responses set answer = 'no' where member_id = %L$q$, (select ana_m from ids))) = 0);
reset role;
update public.spaces set archived_at = null where id = (select home from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
delete from public.events where id = (select ev from ids);
reset role;
select pg_temp.check('deleting the plan removes its answers', (select count(*) from public.event_responses) = 0);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
