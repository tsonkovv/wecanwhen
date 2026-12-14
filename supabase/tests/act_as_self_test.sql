-- QA-03 / WCW-004: members cannot write availability or poll votes as another
-- account-holder, and cannot forge created_by. Same conventions as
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
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m, null::uuid as opt, null::uuid as ana_av;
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

-- Ana: own availability, a poll with one option, her own vote
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
select home, ana_m, now(), now() + interval '1 hour', 'busy' from ids;
with p as (insert into public.polls (space_id, question) select home, 'Dinner?' from ids returning id, space_id),
     o as (insert into public.poll_options (space_id, poll_id, label) select space_id, id, 'Sat' from p returning id)
update ids set opt = (select id from o);
insert into public.poll_votes (space_id, option_id, member_id) select home, opt, ana_m from ids;
reset role;
update ids set ana_av = (select id from public.availability where member_id = ids.ana_m);

-- ---------------------------------------------------------------- Ben, a plain member
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');

-- availability
select pg_temp.fails('cannot add availability for another account-holder', format($q$
  insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  values (%L, %L, now(), now() + interval '1 hour', 'free')$q$, (select home from ids), (select ana_m from ids)));
select pg_temp.check('cannot change another account-holder''s availability (no rows changed)',
  pg_temp.rows(format($q$update public.availability set status = 'free' where id = %L$q$, (select ana_av from ids))) = 0);
select pg_temp.check('cannot delete another account-holder''s availability (no rows deleted)',
  pg_temp.rows(format($q$delete from public.availability where id = %L$q$, (select ana_av from ids))) = 0);
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
select home, ben_m, now(), now() + interval '2 hours', 'free' from ids;
select pg_temp.check('can add own availability', (select count(*) from public.availability where member_id = (select ben_m from ids)) = 1);
select pg_temp.fails('cannot move own availability onto another account-holder', format($q$
  update public.availability set member_id = %L where member_id = %L$q$, (select ana_m from ids), (select ben_m from ids)));
insert into public.availability (space_id, member_id, starts_at, ends_at, status)
select home, sam_m, now(), now() + interval '2 hours', 'free' from ids;
select pg_temp.check('can add availability for a named person without an account',
  (select count(*) from public.availability where member_id = (select sam_m from ids)) = 1);

-- poll votes
select pg_temp.fails('cannot vote as another account-holder', format($q$
  insert into public.poll_votes (space_id, option_id, member_id) values (%L, %L, %L)$q$,
  (select home from ids), (select opt from ids), (select ana_m from ids)));
select pg_temp.check('cannot remove another account-holder''s vote (no rows deleted)',
  pg_temp.rows(format($q$delete from public.poll_votes where member_id = %L$q$, (select ana_m from ids))) = 0);
do $$ begin
  begin
    insert into public.poll_votes (space_id, option_id, member_id)
    select home, opt, ana_m from ids on conflict do nothing;
  exception when others then null; -- refused is fine too
  end;
end $$;
select pg_temp.check('re-sending another person''s existing vote (sync upsert) is refused or a no-op',
  (select count(*) from public.poll_votes where member_id = (select ana_m from ids)) = 1);
insert into public.poll_votes (space_id, option_id, member_id) select home, opt, ben_m from ids;
insert into public.poll_votes (space_id, option_id, member_id) select home, opt, sam_m from ids;
select pg_temp.check('can vote for self and for a named person without an account',
  (select count(*) from public.poll_votes where member_id in ((select ben_m from ids), (select sam_m from ids))) = 2);

-- created_by
insert into public.notes (space_id, body, created_by) select home, 'Forged', '00000000-0000-0000-0000-0000000000a3' from ids;
select pg_temp.check('created_by supplied by the client is replaced with the caller',
  (select created_by from public.notes where body = 'Forged') = '00000000-0000-0000-0000-0000000000b3');
update public.notes set created_by = '00000000-0000-0000-0000-0000000000a3' where body = 'Forged';
select pg_temp.check('created_by cannot be rewritten by update',
  (select created_by from public.notes where body = 'Forged') = '00000000-0000-0000-0000-0000000000b3');
update public.notes set created_by = null where body = 'Forged';
select pg_temp.check('created_by cannot be cleared by a member',
  (select created_by from public.notes where body = 'Forged') = '00000000-0000-0000-0000-0000000000b3');
select pg_temp.check('own availability and votes carry the caller as created_by',
  (select bool_and(created_by = '00000000-0000-0000-0000-0000000000b3') from public.availability where member_id = (select ben_m from ids))
  and (select bool_and(created_by = '00000000-0000-0000-0000-0000000000b3') from public.poll_votes where member_id = (select ben_m from ids)));

-- ---------------------------------------------------------------- Ana's own row still works for Ana
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check('owner can still edit own availability',
  pg_temp.rows(format($q$update public.availability set status = 'free' where id = %L$q$, (select ana_av from ids))) = 1);
select pg_temp.check('owner cannot edit Ben''s availability either (no rows changed)',
  pg_temp.rows(format($q$update public.availability set status = 'busy' where member_id = %L$q$, (select ben_m from ids))) = 0);

-- ---------------------------------------------------------------- account deletion still clears created_by
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select public.delete_my_account();
reset role;
select pg_temp.check('deleting an account clears its created_by and keeps the rows',
  (select created_by from public.notes where body = 'Forged') is null
  and (select count(*) from public.notes where body = 'Forged') = 1);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
