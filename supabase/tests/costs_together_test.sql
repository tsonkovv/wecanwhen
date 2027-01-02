-- WCW-217: treats, the plan behind a cost, and thanks. A treat never puts anyone behind; you say
-- only your own thanks; strangers see nothing; deleting the cost takes its thanks along; the export
-- includes them. Same conventions as rls_test.sql: one transaction that always aborts, ends with
-- "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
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
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m, null::uuid as ev;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a7'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b7'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.fails('a treat cannot be split', format($q$select public.save_cost(gen_random_uuid(), %L, 'Dinner', %L, 'CZK', 64000, current_date, '[{"member_id":"%s","amount_minor":32000},{"member_id":"%s","amount_minor":32000}]', true)$q$,
  (select home from ids), (select ana_m from ids), (select ana_m from ids), (select ben_m from ids)));
select public.save_cost('00000000-0000-0000-0000-00000000c701', home, 'Dinner', ana_m, 'CZK', 64000, current_date, jsonb_build_array(jsonb_build_object('member_id', ana_m, 'amount_minor', 64000)), true, '00000000-0000-0000-0000-00000000e701') from ids;
select pg_temp.check('a treat keeps its mark and its plan', (select treat and event_id = '00000000-0000-0000-0000-00000000e701' from public.expenses where id = '00000000-0000-0000-0000-00000000c701'));
select public.save_cost('00000000-0000-0000-0000-00000000c701', home, 'Again', ana_m, 'CZK', 1, current_date, '[]') from ids;
select pg_temp.check('sent twice, saved once', (select count(*) = 1 and max(title) = 'Dinner' from public.expenses where space_id = (select home from ids)));
select public.save_expense('00000000-0000-0000-0000-00000000c702', home, 'Milk', ana_m, 'CZK', 100, current_date, jsonb_build_array(jsonb_build_object('member_id', ana_m, 'amount_minor', 100))) from ids;
select pg_temp.check('the old call still works, not a treat', (select not treat and event_id is null from public.expenses where id = '00000000-0000-0000-0000-00000000c702'));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
insert into public.expense_thanks (space_id, expense_id, member_id) select home, '00000000-0000-0000-0000-00000000c701', ben_m from ids;
select pg_temp.check('says thanks', (select count(*) from public.expense_thanks) = 1);
select pg_temp.fails('not for another account', format($q$insert into public.expense_thanks (space_id, expense_id, member_id) values (%L, '00000000-0000-0000-0000-00000000c701', %L)$q$, (select home from ids), (select ana_m from ids)));
select pg_temp.fails('not for a named person', format($q$insert into public.expense_thanks (space_id, expense_id, member_id) values (%L, '00000000-0000-0000-0000-00000000c701', %L)$q$, (select home from ids), (select sam_m from ids)));
select pg_temp.check('the export has them', jsonb_array_length(public.export_my_data() -> 'expense_thanks') = 1);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.check('the payer sees them', (select count(*) from public.expense_thanks) = 1);
select pg_temp.check('but cannot remove them', pg_temp.rows('delete from public.expense_thanks') = 0);
reset role;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000c7', 'authenticated', 'authenticated', 'eve7@test.invalid', '{"display_name":"Eve"}');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c7');
select pg_temp.check('strangers see nothing', (select count(*) from public.expense_thanks) = 0);
select pg_temp.fails('strangers cannot add a cost', format($q$select public.save_cost(gen_random_uuid(), %L, 'X', %L, 'CZK', 100, current_date, '[]')$q$, (select home from ids), (select ana_m from ids)));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
delete from public.expenses where id = '00000000-0000-0000-0000-00000000c701';
reset role;
select pg_temp.check('deleting the cost takes its thanks along', (select count(*) from public.expense_thanks) = 0);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
