-- WCW-069: hidden polls. A member sees others' votes only after voting in the
-- poll themselves; ordinary polls are unchanged; decided or closed polls show
-- everything; a vote is always visible to whoever entered it. Same conventions
-- as rls_test.sql: one transaction that always aborts, ends with
-- "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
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

-- Ana owns Home with Ben (joins with an account) and Sam (named, no account)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m,
  null::uuid as hp, null::uuid as h1, null::uuid as h2, null::uuid as op, null::uuid as o1;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a7'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b7'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam'),
  hp = gen_random_uuid(), h1 = gen_random_uuid(), h2 = gen_random_uuid(), op = gen_random_uuid(), o1 = gen_random_uuid();

-- Ana makes a hidden poll and an ordinary one, votes in both, and enters Sam's vote
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
insert into public.polls (id, space_id, question, hide_votes) select hp, home, 'Dinner?', true from ids;
insert into public.poll_options (id, space_id, poll_id, label, position) select h1, home, hp, 'Pizza', 0 from ids;
insert into public.poll_options (id, space_id, poll_id, label, position) select h2, home, hp, 'Ramen', 1 from ids;
insert into public.polls (id, space_id, question) select op, home, 'Film?' from ids;
insert into public.poll_options (id, space_id, poll_id, label, position) select o1, home, op, 'Dune', 0 from ids;
insert into public.poll_votes (space_id, option_id, member_id) select home, h1, ana_m from ids;
insert into public.poll_votes (space_id, option_id, member_id) select home, h2, sam_m from ids;
insert into public.poll_votes (space_id, option_id, member_id) select home, o1, ana_m from ids;
select pg_temp.check('a voter sees every vote in a hidden poll',
  (select count(*) from public.poll_votes where option_id in ((select h1 from ids), (select h2 from ids))) = 2);
reset role;

-- Ben has not voted yet
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.check('before voting, a hidden poll shows no one''s votes',
  (select count(*) from public.poll_votes where option_id in ((select h1 from ids), (select h2 from ids))) = 0);
select pg_temp.check('ordinary polls show votes as before',
  (select count(*) from public.poll_votes where option_id = (select o1 from ids)) = 1);
select pg_temp.check('the account export holds hidden votes back too',
  jsonb_array_length(public.export_my_data() -> 'poll_votes') = 1);
insert into public.poll_votes (space_id, option_id, member_id) select home, h2, ben_m from ids;
select pg_temp.check('after voting, all votes show',
  (select count(*) from public.poll_votes where option_id in ((select h1 from ids), (select h2 from ids))) = 3);
delete from public.poll_votes where member_id = (select ben_m from ids) and option_id = (select h2 from ids);
select pg_temp.check('taking the vote back hides them again',
  (select count(*) from public.poll_votes where option_id in ((select h1 from ids), (select h2 from ids))) = 0);
reset role;

-- Closed or decided: a result, shown to everyone
update public.polls set closes_on = current_date - 1 where id = (select hp from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.check('a closed hidden poll shows its votes',
  (select count(*) from public.poll_votes where option_id in ((select h1 from ids), (select h2 from ids))) = 2);
reset role;
update public.polls set closes_on = null, confirmed_option_id = (select h1 from ids) where id = (select hp from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.check('a decided hidden poll shows its votes',
  (select count(*) from public.poll_votes where option_id in ((select h1 from ids), (select h2 from ids))) = 2);
reset role;

select pg_temp.check('polls default to ordinary', (select not hide_votes from public.polls where id = (select op from ids)));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
