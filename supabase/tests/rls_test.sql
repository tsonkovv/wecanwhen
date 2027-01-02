-- WeCanWhen tenant-isolation tests. Run as the database owner (Supabase SQL
-- editor or MCP execute_sql). Everything runs in one transaction that always
-- aborts: nothing persists. A failing check raises "FAILED: <name>"; if all pass,
-- the script ends by raising "ALL PASSED (n checks): ..." to roll back.
begin;
set constraints all immediate;

create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

-- three fictional users: Ana (owner), Ben (invited), Eve (outsider)
insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-00000000000b', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-00000000000e', 'authenticated', 'authenticated', 'eve@test.invalid', '{"display_name":"Eve"}');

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
  begin
    execute stmt;
  exception when others then ok := true;
  end;
  perform pg_temp.check(name, ok);
end $$;

-- ---------------------------------------------------------------- Ana sets up a space
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('signup created profile + personal space',
  (select count(*) from public.spaces where kind = 'personal') = 1 and (select display_name from public.profiles) = 'Ana');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home;
select pg_temp.check('create_space adds owner + named person',
  (select count(*) from public.space_members where space_id = (select home from ids)) = 2);
insert into public.shopping_items (space_id, title) select home, 'Oat milk' from ids;
insert into public.notes (space_id, body) select home, 'Wi-Fi is on the fridge' from ids;
select pg_temp.fails('nobody can be added to a personal space',
  format($q$insert into public.space_members (space_id, display_name) select id, 'X' from public.spaces where kind = 'personal'$q$));
select public.create_space('Crew', 'friends');
select pg_temp.fails('third owned shared space is refused (Free cap 2)', $q$select public.create_space('Trip', 'travel')$q$);
select pg_temp.fails('even an admin cannot reassign ownership by update',
  format($q$update public.spaces set owner_id = '00000000-0000-0000-0000-00000000000e' where id = %L$q$, (select home from ids)));
alter table ids add column tok text;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.user_id is null));

-- ---------------------------------------------------------------- Eve, an outsider, sees nothing and can't write in
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('outsider sees only own personal space', (select count(*) from public.spaces) = 1);
select pg_temp.check('outsider sees no shopping, notes or members of Home',
  (select count(*) from public.shopping_items) = 0 and (select count(*) from public.notes) = 0
  and (select count(*) from public.space_members where display_name in ('Ana', 'Ben')) = 0);
select pg_temp.fails('outsider cannot insert into Home', format($q$insert into public.notes (space_id, body) values (%L, 'hi')$q$, (select home from ids)));
select pg_temp.check('outsider update on Home changes nothing',
  pg_temp.rows($q$update public.shopping_items set title = 'pwned'$q$) = 0);
select pg_temp.fails('outsider cannot invite into Home', format($q$select public.create_invitation(%L)$q$, (select home from ids)));
select pg_temp.fails('outsider cannot add themselves as a member', format($q$insert into public.space_members (space_id, user_id, display_name) values (%L, auth.uid(), 'Eve')$q$, (select home from ids)));
select pg_temp.fails('wrong invite token is refused', $q$select public.claim_invitation('not-a-real-token')$q$);

-- ---------------------------------------------------------------- Ben claims his invite
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('before invite Ben cannot see Home', (select count(*) from public.spaces where id = (select home from ids)) = 0);
select public.claim_invitation((select tok from ids));
select pg_temp.check('after claiming, Ben is attached to the named person and sees Home',
  (select count(*) from public.space_members where space_id = (select home from ids) and user_id = auth.uid() and display_name = 'Ben') = 1
  and (select count(*) from public.shopping_items) = 1);
select pg_temp.check('the same link again leads Ben back into Home', public.claim_invitation((select tok from ids)) = (select home from ids));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.fails('invite token lets only one person in', format($q$select public.claim_invitation(%L)$q$, (select tok from ids)));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.fails('member cannot promote themselves to admin',
  $q$update public.space_members set role = 'admin' where user_id = auth.uid() and role = 'member'$q$);
select pg_temp.fails('member cannot attach another account to a person',
  $q$update public.space_members set user_id = '00000000-0000-0000-0000-00000000000e' where user_id = auth.uid() and role = 'member'$q$);
select pg_temp.fails('member cannot hand ownership to themselves',
  $q$update public.space_members set role = 'owner' where user_id = auth.uid() and role = 'member'$q$);
select pg_temp.check('member cannot delete the owner',
  pg_temp.rows(format($q$delete from public.space_members where role = 'owner' and space_id = %L$q$, (select home from ids))) = 0);
select pg_temp.check('member cannot change who owns the space (no rows changed)',
  pg_temp.rows(format($q$update public.spaces set owner_id = auth.uid() where id = %L$q$, (select home from ids))) = 0);

-- expenses must balance; cross-space member references are rejected by keys
select pg_temp.fails('expense shares must add up to the total', format($q$
  with e as (insert into public.expenses (space_id, title, paid_by, currency, total_minor)
             select %1$L, 'Pizza', id, 'EUR', 1000 from public.space_members where space_id = %1$L and user_id = auth.uid() returning id, paid_by)
  insert into public.expense_shares (space_id, expense_id, member_id, amount_minor) select %1$L, id, paid_by, 999 from e$q$, (select home from ids)));
with e as (insert into public.expenses (space_id, title, paid_by, currency, total_minor)
           select m.space_id, 'Groceries', m.id, 'EUR', 1001 from public.space_members m where m.space_id = (select home from ids) and m.user_id = auth.uid() returning id, space_id)
insert into public.expense_shares (space_id, expense_id, member_id, amount_minor)
select e.space_id, e.id, m.id, case when m.role = 'owner' then 501 else 500 end from e join public.space_members m on m.space_id = e.space_id;
select pg_temp.check('balanced expense is accepted', (select count(*) from public.expenses where title = 'Groceries') = 1);
select pg_temp.fails('availability cannot point at a member of another space', format($q$
  insert into public.availability (space_id, member_id, starts_at, ends_at, status)
  select %L, m.id, now(), now() + interval '1 hour', 'free' from public.space_members m join public.spaces s on s.id = m.space_id where s.kind = 'personal'$q$, (select home from ids)));

-- polls confirm exactly once and need a vote
with p as (insert into public.polls (space_id, question) select home, 'Dinner?' from ids returning id, space_id)
insert into public.poll_options (space_id, poll_id, label, starts_at, ends_at)
select space_id, id, 'Sat 19:00', now() + interval '2 days', now() + interval '2 days 3 hours' from p;
select pg_temp.fails('zero-vote option cannot be confirmed',
  $q$select public.confirm_poll((select id from public.polls limit 1), (select id from public.poll_options limit 1))$q$);
insert into public.poll_votes (space_id, option_id, member_id)
select o.space_id, o.id, m.id from public.poll_options o join public.space_members m on m.space_id = o.space_id and m.user_id = auth.uid();
select public.confirm_poll((select id from public.polls limit 1), (select id from public.poll_options limit 1));
select public.confirm_poll((select id from public.polls limit 1), (select id from public.poll_options limit 1));
select pg_temp.check('confirming twice creates exactly one event', (select count(*) from public.events where from_poll_id is not null) = 1);

-- ---------------------------------------------------------------- anonymous visitors
reset role;
select set_config('role', 'anon', true);
select pg_temp.fails('anonymous visitors cannot read spaces', $q$select count(*) from public.spaces$q$);
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
