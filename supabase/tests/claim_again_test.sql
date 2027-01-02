-- WCW-274: an invite link stays for the person it is for (claim_invitation). Whoever is in the space already gets its id and
-- uses nothing up, with somebody else's link and with their own once more, whatever state the link is in. Everybody else
-- still meets every check, also somebody who has left. Same conventions as rls_test.sql: one transaction that always aborts,
-- ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
-- Two people at the same moment are covered in harden.test.ts.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a9', 'authenticated', 'authenticated', 'ana@test.invalid',   '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b9', 'authenticated', 'authenticated', 'ben@test.invalid',   '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'authenticated', 'authenticated', 'cyril@test.invalid', '{"display_name":"Cyril"}'),
  ('00000000-0000-0000-0000-0000000000d9', 'authenticated', 'authenticated', 'dan@test.invalid',   '{"display_name":"Dan"}'),
  ('00000000-0000-0000-0000-0000000000e9', 'authenticated', 'authenticated', 'eve@test.invalid',   '{"display_name":"Eve"}');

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
create or replace function pg_temp.fails_with(name text, stmt text, msg text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := sqlerrm = msg; end;
  perform pg_temp.check(name, ok);
end $$;

-- Ana owns Home and has typed two names. Ben gets a link, Uncle C two of them: "Send again" makes a new one each time.
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Uncle C']) as home,
  null::text as ben, null::text as uncle, null::text as uncle2, null::text as anyone, null::text as late;
grant all on ids to authenticated;
update ids set ben = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben')),
  uncle = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Uncle C')),
  uncle2 = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Uncle C'));
reset role;

-- Who used a link up, and who is in Home: each name with the account that has joined as it
create or replace function pg_temp.used_by(tok text) returns text language sql security definer as $$
  select case when i.claimed_at is null and i.claimed_by is null then 'nobody' else coalesce(p.display_name, '?') end
    from public.invitations i left join public.profiles p on p.id = i.claimed_by where i.token_hash = extensions.digest(tok, 'sha256')
$$;
create or replace function pg_temp.people() returns text language sql security definer as $$
  select string_agg(m.display_name || coalesce('=' || p.display_name, ''), ', ' order by m.display_name)
    from public.space_members m left join public.profiles p on p.id = m.user_id where m.space_id = (select home from ids)
$$;
grant execute on function pg_temp.used_by(text), pg_temp.people() to authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('Ben joins with his link', public.claim_invitation((select ben from ids)) = (select home from ids));
select pg_temp.check('which is used up by that', pg_temp.used_by((select ben from ids)) = 'Ben' and pg_temp.people() = 'Ana=Ana, Ben=Ben, Uncle C');

-- ---------------------------------------------------------------- somebody else's link
select pg_temp.check('Ben taps Uncle C''s link in the chat: it opens Home', public.claim_invitation((select uncle from ids)) = (select home from ids));
select pg_temp.check('and nobody has used it up', pg_temp.used_by((select uncle from ids)) = 'nobody' and pg_temp.people() = 'Ana=Ana, Ben=Ben, Uncle C');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
select pg_temp.check('so does Ana, who sent it', public.claim_invitation((select uncle from ids)) = (select home from ids));
select pg_temp.check('and it waits on', pg_temp.used_by((select uncle from ids)) = 'nobody' and pg_temp.people() = 'Ana=Ana, Ben=Ben, Uncle C');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select pg_temp.check('Cyril, whom it is for, joins with it', public.claim_invitation((select uncle from ids)) = (select home from ids));
select pg_temp.check('in the place Ana had typed for him', pg_temp.used_by((select uncle from ids)) = 'Cyril' and pg_temp.people() = 'Ana=Ana, Ben=Ben, Uncle C=Cyril');

-- ---------------------------------------------------------------- one's own once more: a second phone, or an answer that was lost
select pg_temp.check('Cyril opens it again: it opens Home', public.claim_invitation((select uncle from ids)) = (select home from ids));
select pg_temp.check('so does the other one he was sent', public.claim_invitation((select uncle2 from ids)) = (select home from ids));
select pg_temp.check('he is there once, and the other link isn''t used up', pg_temp.people() = 'Ana=Ana, Ben=Ben, Uncle C=Cyril' and pg_temp.used_by((select uncle2 from ids)) = 'nobody');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('Ben opens the link Cyril has used: Home as well', public.claim_invitation((select uncle from ids)) = (select home from ids));
select pg_temp.check('and it stays the one Cyril used', pg_temp.used_by((select uncle from ids)) = 'Cyril');

-- ---------------------------------------------------------------- everybody else: as before
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select pg_temp.fails_with('Eve isn''t in Home: a used link is refused', 'select public.claim_invitation((select uncle from ids))', 'This invite link is invalid or has expired');
select pg_temp.fails_with('and a second link for a name somebody has joined as', 'select public.claim_invitation((select uncle2 from ids))', 'This invite link has already been used');
select pg_temp.fails_with('and one nobody has made', $q$select public.claim_invitation('not-a-real-token')$q$, 'This invite link is invalid or has expired');

-- A link for no name in particular. It holds a place until somebody new joins with it.
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
update ids set anyone = public.create_invitation(home);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('Ben opens a link for somebody new: Home', public.claim_invitation((select anyone from ids)) = (select home from ids));
reset role;
select pg_temp.check('the link keeps its place', pg_temp.used_by((select anyone from ids)) = 'nobody' and private.seats_used((select home from ids)) = 4);

update public.invitations set expires_at = now() - interval '1 minute' where token_hash = extensions.digest((select anyone from ids), 'sha256');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('once it has expired it still opens Home for Ben', public.claim_invitation((select anyone from ids)) = (select home from ids));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select pg_temp.fails_with('but not for Eve', 'select public.claim_invitation((select anyone from ids))', 'This invite link is invalid or has expired');

reset role;
update public.invitations set expires_at = now() + interval '1 day', revoked_at = now() where token_hash = extensions.digest((select anyone from ids), 'sha256');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('the same when Ana has taken it back: Ben', public.claim_invitation((select anyone from ids)) = (select home from ids));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select pg_temp.fails_with('but not Eve', 'select public.claim_invitation((select anyone from ids))', 'This invite link is invalid or has expired');
reset role;
select pg_temp.check('nothing was written on it', pg_temp.used_by((select anyone from ids)) = 'nobody' and pg_temp.people() = 'Ana=Ana, Ben=Ben, Uncle C=Cyril');

-- ---------------------------------------------------------------- an old link is no way back in
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
update ids set anyone = public.create_invitation(home);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d9');
select public.claim_invitation((select anyone from ids));
select pg_temp.check('Dan joins with a link for somebody new', pg_temp.people() = 'Ana=Ana, Ben=Ben, Dan=Dan, Uncle C=Cyril' and pg_temp.used_by((select anyone from ids)) = 'Dan');
delete from public.space_members where space_id = (select home from ids) and user_id = auth.uid();
select pg_temp.fails_with('Dan has left Home: his link doesn''t bring him back', 'select public.claim_invitation((select anyone from ids))', 'This invite link is invalid or has expired');

-- ---------------------------------------------------------------- an archived space
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
update ids set late = public.create_invitation(home);
update public.spaces set archived_at = now() where id = (select home from ids);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('an archived space still opens for who is in it', public.claim_invitation((select late from ids)) = (select home from ids));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e9');
select pg_temp.fails_with('and takes nobody new', 'select public.claim_invitation((select late from ids))', 'This space is archived. Ask its admins to unarchive it first.');
reset role;
select pg_temp.check('in the end Home holds the three who belong there', pg_temp.people() = 'Ana=Ana, Ben=Ben, Uncle C=Cyril');

-- ---------------------------------------------------------------- who may ask
select set_config('request.jwt.claims', '{"role":"authenticated"}', true), set_config('role', 'authenticated', true);
select pg_temp.fails_with('without an account there is nothing to join with', 'select public.claim_invitation((select late from ids))', 'Sign in first');
reset role;
select pg_temp.check('only somebody signed in may call it, and it runs as before: as its owner, with a fixed search path',
  has_function_privilege('authenticated', 'public.claim_invitation(text)', 'execute') and not has_function_privilege('anon', 'public.claim_invitation(text)', 'execute')
  and (select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p where p.oid = 'public.claim_invitation(text)'::regprocedure));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
