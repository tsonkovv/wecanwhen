-- WCW-256: whoever joins answers for themselves (space_members_joined). What others entered for the name is gone, with the
-- alert about it; what the person said from a poll's link stays, also where somebody had ticked the same for them
-- (guest_poll_vote); nobody else's answers are touched. The link's page counts only people's own votes (guest_poll). Same conventions as rls_test.sql: one
-- transaction that always aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a6', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b6', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c6', 'authenticated', 'authenticated', 'cat@test.invalid', '{"display_name":"Cat"}'),
  ('00000000-0000-0000-0000-0000000000d6', 'authenticated', 'authenticated', 'dan@test.invalid', '{"display_name":"Dan"}');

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
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home, null::text as inv, null::text as inv2, null::text as tok,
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
-- What the page behind the poll's link shows: each answer with its count and names
create or replace function pg_temp.page() returns text language sql security definer as $$
  select string_agg((o->>'label') || ' ' || (o->>'votes') || coalesce(nullif(' ' || (select string_agg(n, '+' order by n) from jsonb_array_elements_text(o->'names') n), ' '), ''), ', ' order by o->>'label')
    from jsonb_array_elements(public.guest_poll((select tok from ids))->'options') o
$$;
create or replace function pg_temp.alerts() returns text language sql security definer as $$
  select coalesce(string_agg(split_part(ref, ':', 3), ', ' order by ref), '-') from private.push_queue
   where kind = 'whos_in' and split_part(ref, ':', 2) = (select sam::text from ids)
$$;
grant execute on function pg_temp.said(), pg_temp.voted(), pg_temp.page(), pg_temp.alerts() to authenticated, anon;

insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values ('00000000-0000-0000-0000-0000000000a6', 'https://push.test.invalid/ana', repeat('k', 88), repeat('a', 22));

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
select pg_temp.check('the link''s page counts Ana alone', pg_temp.page() = 'Hills 0, Lake 1 Ana');

-- Ben votes from the poll's link: Hills instead of Lake
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
select public.guest_poll_vote((select tok from ids), gen_random_uuid(), 'Ben', array[(select hills from ids)]);
reset role;
select pg_temp.check('the link votes as the name', pg_temp.voted() = 'Ana Lake, Ben Hills, Ben Tea, Sam Lake');
select pg_temp.check('and its page shows that vote', pg_temp.page() = 'Hills 1 Ben, Lake 1 Ana');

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

-- An older version of the app: Ben says "can't" for Sam, whom nobody has joined as. Ana made the plan and has alerts on.
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, sam, 'no' from ids
  on conflict (event_id, member_id) do update set answer = excluded.answer;
select pg_temp.check('Ana hears of it', pg_temp.alerts() = 'no');
update public.event_responses set answer = 'going' where member_id = (select sam from ids);
update public.event_responses set answer = 'no' where member_id = (select sam from ids);
reset role;
select pg_temp.check('and of every change', pg_temp.alerts() = 'going, no');
-- The account that said it is gone, so the answer names nobody any more
update public.event_responses set created_by = null where member_id = (select sam from ids);

-- Sam votes from the link for the very answer Ana had ticked for them
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
select public.guest_poll_vote((select tok from ids), gen_random_uuid(), 'sami', array[(select lake from ids)]);
reset role;
select pg_temp.check('the vote is Sam''s own now', (select created_by is null from public.poll_votes where member_id = (select sam from ids)));
select pg_temp.check('the page counts it', pg_temp.page() = 'Hills 1 Ben, Lake 2 Ana+Sami');

-- Cat joins as Sam
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update ids set inv2 = public.create_invitation(home, sam);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
select public.claim_invitation((select inv2 from ids));
select pg_temp.check('no answer to the plan is left, whoever it names', pg_temp.said() = 'Ana going, Ben no');
select pg_temp.check('the vote from the link is', (select count(*) from public.poll_votes where member_id = (select sam from ids)) = 1);
reset role;
select pg_temp.check('the alerts about what others entered go too', pg_temp.alerts() = '-');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
insert into public.event_responses (space_id, event_id, member_id, answer) select home, ev, sam, 'going' from ids;
insert into public.poll_votes (space_id, option_id, member_id) select home, tea, sam from ids;
reset role;
select pg_temp.check('so Ana hears when the person answers', pg_temp.alerts() = 'going');

-- Cat deletes the account; somebody else is invited to the name that is left
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
select public.delete_my_account();
reset role;
select pg_temp.check('what Cat voted stays, without an account', (select count(*) = 2 and count(created_by) = 0 from public.poll_votes where member_id = (select sam from ids)));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a6');
update ids set inv2 = public.create_invitation(home, sam);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select public.claim_invitation((select inv2 from ids));
select pg_temp.check('the next person starts with nothing of it', pg_temp.said() = 'Ana going, Ben no' and not exists (select 1 from public.poll_votes where member_id = (select sam from ids)));
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
