-- WCW-153: voting in a poll from a link with no account. Members get one link per
-- poll; guests (anon) see the poll and vote under a name, take no seat, can be an
-- existing named person but never an account-holder;
-- strangers can't read links; a turned-off link stops working; hidden polls
-- show guests no names. Same conventions as rls_test.sql: one transaction that
-- always aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a9', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b9', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'authenticated', 'authenticated', 'cy@test.invalid', '{"display_name":"Cy"}');

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, cond);
  if not cond then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.fails(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return null;
exception when others then return sqlerrm;
end $$;

-- Ana owns Trip with Ben (joins with an account) and Sam (named, no account)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
create temp table ids as select public.create_space('Trip', 'friends', array['Ben', 'Sam']) as sp,
  null::text as inv, null::text as tok, null::text as tok2, null::uuid as pl, null::uuid as o1, null::uuid as o2, null::uuid as other;
grant all on ids to authenticated, anon;
update ids set inv = public.create_invitation(sp, (select id from public.space_members m where m.space_id = sp and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select public.claim_invitation((select inv from ids));
reset role;
update ids set pl = gen_random_uuid(), o1 = gen_random_uuid(), o2 = gen_random_uuid(), other = gen_random_uuid();

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.polls (id, space_id, question) select pl, sp, 'Where?' from ids;
insert into public.poll_options (id, space_id, poll_id, label, position) select o1, sp, pl, 'Lake', 0 from ids;
insert into public.poll_options (id, space_id, poll_id, label, position) select o2, sp, pl, 'Hills', 1 from ids;
update ids set tok = public.poll_link(pl);
select pg_temp.check('a member gets a link', char_length((select tok from ids)) >= 16);
select pg_temp.check('asking again gives the same link', public.poll_link((select pl from ids)) = (select tok from ids));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('another member gets the same link', public.poll_link((select pl from ids)) = (select tok from ids));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select pg_temp.check('a stranger can''t make a link', pg_temp.fails('select public.poll_link((select pl from ids))') is not null);
select pg_temp.check('a stranger can''t read links', (select count(*) from public.poll_links) = 0);
reset role;

-- A guest with the link
select pg_temp.as_anon();
select pg_temp.check('anon can''t read the links table', pg_temp.fails('select * from public.poll_links') is not null);
select pg_temp.check('a guest sees the question', public.guest_poll((select tok from ids)) ->> 'question' = 'Where?');
select pg_temp.check('a guest sees both answers', jsonb_array_length(public.guest_poll((select tok from ids)) -> 'options') = 2);
select pg_temp.check('a wrong token shows nothing', public.guest_poll('nope-nope-nope-nope') is null);
select pg_temp.check('a guest votes under a new name', public.guest_poll_vote((select tok from ids), '00000000-0000-0000-0000-00000000aaa1'::uuid, '  Mia  ', array[(select o1 from ids)]) = 'Mia');
select pg_temp.check('a guest can''t use an account-holder''s name',
  pg_temp.fails('select public.guest_poll_vote((select tok from ids), ''00000000-0000-0000-0000-00000000aaa2'', ''ben'', array[(select o1 from ids)])') like 'Someone in this group%');
select pg_temp.check('a guest can''t vote for an answer from another poll',
  pg_temp.fails('select public.guest_poll_vote((select tok from ids), ''00000000-0000-0000-0000-00000000aaa1'', ''Mia'', array[(select other from ids)])') is not null);
select pg_temp.check('an empty name is refused',
  pg_temp.fails('select public.guest_poll_vote((select tok from ids), ''00000000-0000-0000-0000-00000000aaa2'', ''  '', array[(select o1 from ids)])') is not null);
select pg_temp.check('a guest can be Sam', public.guest_poll_vote((select tok from ids), '00000000-0000-0000-0000-00000000aaa2'::uuid, 'sam', array[(select o1 from ids), (select o2 from ids)]) = 'Sam');
select pg_temp.check('the guest sees the names on answers',
  (public.guest_poll((select tok from ids)) -> 'options' -> 0 -> 'names') = '["Mia", "Sam"]'::jsonb);
select pg_temp.check('another browser can''t take Mia''s name',
  pg_temp.fails('select public.guest_poll_vote((select tok from ids), ''00000000-0000-0000-0000-00000000aaa3'', ''mia'', array[(select o1 from ids)])') like 'Someone already voted%');
select pg_temp.check('voting again replaces the votes', public.guest_poll_vote((select tok from ids), '00000000-0000-0000-0000-00000000aaa1'::uuid, 'Mia', array[(select o2 from ids)]) = 'Mia');
reset role;

select pg_temp.check('Mia is not a member and takes no seat',
  (select count(*) from public.space_members where space_id = (select sp from ids) and display_name = 'Mia') = 0);
select pg_temp.check('Mia''s vote moved', (select array_agg(option_id) from public.poll_guest_votes where name = 'Mia') = array[(select o2 from ids)]);
select pg_temp.check('Sam is marked as voting from the link', (select by_link from public.space_members where display_name = 'Sam'));
select pg_temp.check('Sam has two votes', (select count(*) from public.poll_votes v join public.space_members m on m.id = v.member_id where m.display_name = 'Sam') = 2);

-- Members see guest votes like anyone else's
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('a member sees guest votes', (select count(*) from public.poll_guest_votes) = 1
  and (select count(*) from public.poll_votes where option_id in ((select o1 from ids), (select o2 from ids))) = 2);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select pg_temp.check('a stranger sees no guest votes', (select count(*) from public.poll_guest_votes) = 0);
reset role;

-- Hidden poll: no names for guests while open; a member who hasn't voted sees no guest votes
update public.polls set hide_votes = true where id = (select pl from ids);
select pg_temp.as_anon();
select pg_temp.check('a hidden poll shows a guest no names',
  (public.guest_poll((select tok from ids)) -> 'options' -> 1 -> 'names') = '[]'::jsonb);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('a hidden poll holds guest votes back from a member who hasn''t voted',
  (select count(*) from public.poll_guest_votes) = 0);
reset role;
update public.polls set hide_votes = false where id = (select pl from ids);

-- Turned off, then a new link
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
update public.poll_links set revoked_at = now() where poll_id = (select pl from ids);
reset role;
select pg_temp.as_anon();
select pg_temp.check('a turned-off link shows nothing', public.guest_poll((select tok from ids)) is null);
select pg_temp.check('a turned-off link takes no votes',
  pg_temp.fails('select public.guest_poll_vote((select tok from ids), ''00000000-0000-0000-0000-00000000aaa1'', ''Mia'', array[(select o1 from ids)])') is not null);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
update ids set tok2 = public.poll_link(pl);
select pg_temp.check('after turning off, a fresh link', (select tok2 from ids) <> (select tok from ids));
reset role;

-- Decided: no more votes, the result shows
update public.polls set confirmed_option_id = (select o2 from ids) where id = (select pl from ids);
select pg_temp.as_anon();
select pg_temp.check('a decided poll says so', public.guest_poll((select tok2 from ids)) ->> 'decided' = 'Hills'
  and not (public.guest_poll((select tok2 from ids)) ->> 'open')::boolean);
select pg_temp.check('a decided poll takes no votes',
  pg_temp.fails('select public.guest_poll_vote((select tok2 from ids), ''00000000-0000-0000-0000-00000000aaa1'', ''Mia'', array[(select o1 from ids)])') = 'Voting has closed');
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
