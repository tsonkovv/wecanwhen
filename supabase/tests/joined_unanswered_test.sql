-- WCW-256: whoever joins answers for themselves (space_members_joined). What others entered for the name is gone, what the
-- person said from a poll's link stays, and nobody else's answers are touched. Same conventions as rls_test.sql: one
-- transaction that always aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a6', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b6', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}');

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

-- Ana owns Home with two names nobody has joined as: Ben and Sam
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home, null::text as inv, null::text as tok,
  null::uuid as ana, null::uuid as ben, null::uuid as sam, gen_random_uuid() as ev, gen_random_uuid() as pl, gen_random_uuid() as lake, gen_random_uuid() as hills, gen_random_uuid() as pl2, gen_random_uuid() as tea;
grant all on ids to authenticated, anon;
update ids set ana = (select id from public.space_members m where m.space_id = home and m.user_id is not null),
  ben = (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'), sam = (select id from public.space_members m where m.space_id = home and m.display_name = 'Sam');

reset role;

-- Who said what, in one line
create or replace function pg_temp.said() returns text language sql security definer as $$
  select coalesce(string_agg(m.display_name || ' ' || r.answer, ', ' order by m.display_name), '-')
    from public.event_responses r join public.space_members m on m.id = r.member_id where r.event_id = (select ev from ids)
$$;
create or replace function pg_temp.voted() returns text language sql security definer as $$
  select coalesce(string_agg(m.display_name || ' ' || o.label, ', ' order by m.display_name, o.label), '-')
    from public.poll_votes v join public.space_members m on m.id = v.member_id join public.poll_options o on o.id = v.option_id where m.space_id = (select home from ids)
$$;
grant execute on function pg_temp.said(), pg_temp.voted() to authenticated, anon;

-- Ana answers and votes for all three, as an older version of the app let her
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
insert into public.events (id, space_id, title, starts_at, ends_at) select ev, home, 'Dinner', now() + interval '3 days', now() + interval '3 days 2 hours' from ids;
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, unnest(array[ana, ben, sam]), 'going' from ids;
insert into public.polls (id, space_id, question) select unnest(array[pl, pl2]), home, 'Where?' from ids;
insert into public.poll_options (id, space_id, poll_id, label, position) select unnest(array[lake, hills]), home, pl, unnest(array['Lake', 'Hills']), 0 from ids;
insert into public.poll_options (id, space_id, poll_id, label, position) select tea, home, pl2, 'Tea', 0 from ids;
insert into public.poll_votes (space_id, option_id, member_id) select home, unnest(array[lake, tea]), ben from ids;
insert into public.poll_votes (space_id, option_id, member_id) select home, lake, unnest(array[ana, sam]) from ids;
update ids set tok = public.poll_link(pl), inv = public.create_invitation(home, ben);
-- Moved and so asked again: Ben's and Sam's answers wait beside the plan, in case it moves back
update public.events set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day' where id = (select ev from ids);
reset role;
select pg_temp.check('a moved plan keeps what was said aside', (select count(*) from private.moved_answers where event_id = (select ev from ids)) = 2);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, unnest(array[ben, sam]), 'maybe' from ids;
select pg_temp.check('until somebody joins it all stands', pg_temp.said() = 'Ana going, Ben maybe, Sam maybe' and pg_temp.voted() = 'Ana Lake, Ben Lake, Ben Tea, Sam Lake');
reset role;

-- Ben votes from the poll's link: Hills instead of Lake
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
select public.guest_poll_vote((select tok from ids), gen_random_uuid(), 'Ben', array[(select hills from ids)]);
reset role;
select pg_temp.check('the link votes as the name', pg_temp.voted() = 'Ana Lake, Ben Hills, Ben Tea, Sam Lake');

-- A new name for Sam is no joining
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update public.space_members set display_name = 'Sami' where id = (select sam from ids);
reset role;
select pg_temp.check('a new name takes nothing away', pg_temp.said() = 'Ana going, Ben maybe, Sami maybe');

-- Ben joins
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
select pg_temp.check('Ben takes over the name', public.claim_invitation((select inv from ids)) = (select home from ids));
select pg_temp.check('Ben has answered nothing yet, the others keep theirs', pg_temp.said() = 'Ana going, Sami maybe');
select pg_temp.check('Ben keeps the vote from the link, not the one Ana gave', pg_temp.voted() = 'Ana Lake, Ben Hills, Sami Lake');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update public.events set starts_at = starts_at - interval '1 day', ends_at = ends_at - interval '1 day' where id = (select ev from ids);
select pg_temp.check('moved back, nothing comes back for Ben', pg_temp.said() !~ 'Ben');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b6');
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, ben, 'no' from ids;
select pg_temp.check('Ben answers', pg_temp.said() ~ 'Ben no');
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
