-- WeCanWhen account export, ownership transfer and deletion tests (WCW-013).
-- Same conventions as rls_test.sql: one transaction that always aborts, ends
-- with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a2', 'authenticated', 'authenticated', 'ana@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', 'ben@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'authenticated', 'authenticated', 'eve@test.invalid', '{"display_name":"Eve"}');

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
create or replace function pg_temp.fails(name text, stmt text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; exception when others then ok := true; end;
  perform pg_temp.check(name, ok);
end $$;

-- Ana: Home (with Ben, who joins) and Crew (named people only, no accounts)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home, null::uuid as crew, null::text as tok, null::uuid as ana_m, null::uuid as ben_m;
grant all on ids to authenticated;
update ids set crew = public.create_space('Crew', 'friends', array['Sam', 'Noor']);
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
insert into public.shopping_items (space_id, title) select home, 'Oat milk' from ids;

-- Eve: own space with a secret note
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
insert into public.notes (space_id, body) select id, 'Eve private' from public.spaces where kind = 'personal';
create temp table eve_space as select public.create_space('Eve club', 'friends', array['Zed']) as id;

-- Ben joins Home; Ana pays an expense split with Ben
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select public.claim_invitation((select tok from ids));
reset role;
update ids set ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a2'),
               ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b2');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
with e as (insert into public.expenses (space_id, title, paid_by, currency, total_minor)
           select home, 'Groceries', ana_m, 'EUR', 1000 from ids returning id, space_id)
insert into public.expense_shares (space_id, expense_id, member_id, amount_minor)
select e.space_id, e.id, x.m, 500 from e, ids, lateral (values (ids.ana_m), (ids.ben_m)) x(m);

-- ---------------------------------------------------------------- export
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
create temp table ex as select public.export_my_data() as j;
select pg_temp.check('export holds own account and the shared space content',
  (select j #>> '{account,email}' from ex) = 'ben@test.invalid'
  and (select jsonb_array_length(j -> 'shopping_items') from ex) = 1
  and (select jsonb_array_length(j -> 'expenses') from ex) = 1);
select pg_temp.check('export holds nothing from spaces you are not in',
  position('Eve private' in (select j::text from ex)) = 0 and position('Eve club' in (select j::text from ex)) = 0
  and position('ana@test.invalid' in (select j::text from ex)) = 0);
select pg_temp.check('export never contains invitation tokens', not (select j ? 'invitations' from ex)
  and position('token' in (select j::text from ex)) = 0);

-- ---------------------------------------------------------------- deletion is refused while others depend on you
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.fails('owner of a space others use cannot delete their account', 'select public.delete_my_account()');
select pg_temp.check('...and nothing was deleted', (select count(*) from public.spaces where id = (select home from ids)) = 1);

-- ---------------------------------------------------------------- ownership transfer
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select pg_temp.fails('a member cannot take ownership', format('select public.transfer_ownership(%L, %L)', (select home from ids), (select ben_m from ids)));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.fails('cannot hand a space to a named person without an account',
  format('select public.transfer_ownership(%L, (select id from public.space_members where space_id = %L and display_name = %L))', (select crew from ids), (select crew from ids), 'Sam'));
select pg_temp.fails('cannot hand over a personal space',
  'select public.transfer_ownership((select id from public.spaces where kind = ''personal''), (select id from public.space_members where user_id = auth.uid() limit 1))');
select public.transfer_ownership((select home from ids), (select ben_m from ids));
select pg_temp.check('transfer makes Ben owner and keeps Ana as admin',
  (select owner_id from public.spaces where id = (select home from ids)) = '00000000-0000-0000-0000-0000000000b2'
  and (select role from public.space_members where id = (select ben_m from ids)) = 'owner'
  and (select role from public.space_members where id = (select ana_m from ids)) = 'admin');
select pg_temp.fails('ownership still cannot be changed by a plain update after a transfer',
  format($q$update public.space_members set role = 'owner' where id = %L$q$, (select ana_m from ids)));

-- ---------------------------------------------------------------- deletion
select public.delete_my_account();
reset role;
select pg_temp.check('account, profile and personal space are gone',
  not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000a2')
  and not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000a2')
  and not exists (select 1 from public.spaces where owner_id = '00000000-0000-0000-0000-0000000000a2'));
select pg_temp.check('a shared space only Ana used (named people, no accounts) is deleted',
  not exists (select 1 from public.spaces where id = (select crew from ids)));
select pg_temp.check('in Home, Ana stays only as "Former member" without account',
  (select display_name = 'Former member' and user_id is null and role = 'member' from public.space_members where id = (select ana_m from ids)));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check('Ben keeps Home, its list and the expense, which still balances',
  (select count(*) from public.shopping_items) = 1
  and (select total_minor from public.expenses where title = 'Groceries') = 1000
  and (select sum(amount_minor) from public.expense_shares) = 1000);
reset role;
select pg_temp.check('other people''s data is untouched',
  (select count(*) from public.notes where body = 'Eve private') = 1
  and exists (select 1 from public.spaces where id = (select id from eve_space)));

-- a regular member (Ben, now owner of Home with only a former member) can delete too
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select public.delete_my_account();
reset role;
select pg_temp.check('last account-holder deleting removes the whole space',
  not exists (select 1 from public.spaces where id = (select home from ids))
  and not exists (select 1 from public.expenses where title = 'Groceries'));

-- deleting an account directly (dashboard / admin) no longer fails on membership
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c2', 'cy@test.invalid');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
update eve_space set id = id; -- noop to keep the temp table referenced
select set_config('wcw.claiming', 'on', true);
reset role;
update public.space_members set user_id = '00000000-0000-0000-0000-0000000000c2' where space_id = (select id from eve_space) and display_name = 'Zed';
select set_config('wcw.claiming', 'off', true);
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.check('admin deletion of a member account detaches it instead of failing',
  (select user_id is null from public.space_members where space_id = (select id from eve_space) and display_name = 'Zed'));

-- ---------------------------------------------------------------- anonymous
select set_config('role', 'anon', true);
select pg_temp.fails('anonymous visitors cannot export', 'select public.export_my_data()');
select pg_temp.fails('anonymous visitors cannot delete accounts', 'select public.delete_my_account()');
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
