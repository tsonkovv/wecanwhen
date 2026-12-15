-- WCW-077 / WCW-082: shared monthly budget (space_budgets) and its categories. Anyone in the space sets it,
-- strangers see nothing, archived spaces take no edits, the server stamps who
-- changed it, the export includes it, the space's deletion removes it. Same
-- conventions as rls_test.sql. Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a4', 'authenticated', 'authenticated', 'ana4@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'authenticated', 'authenticated', 'ben4@test.invalid', '{"display_name":"Ben"}');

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
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b4');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a4'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b4'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam');

-- Ana sets the budget; Ben (a plain member) changes it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
insert into public.space_budgets (space_id, currency, monthly_minor) select home, 'CZK', 950000 from ids;
select pg_temp.check('a member sets the budget', (select monthly_minor from public.space_budgets) = 950000);
select pg_temp.check('updated_by is the caller', (select updated_by from public.space_budgets) = '00000000-0000-0000-0000-0000000000a4');
select pg_temp.fails('one budget per space', format($q$insert into public.space_budgets (space_id, currency, monthly_minor) values (%L, 'EUR', 1)$q$, (select home from ids)));
select pg_temp.fails('no negative budget', format($q$update public.space_budgets set monthly_minor = -1 where space_id = %L$q$, (select home from ids)));
select pg_temp.fails('only supported currencies', format($q$update public.space_budgets set currency = 'BTC' where space_id = %L$q$, (select home from ids)));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b4');
select pg_temp.check('another member can change it',
  pg_temp.rows(format($q$update public.space_budgets set monthly_minor = 1000000, updated_by = null where space_id = %L$q$, (select home from ids))) = 1);
select pg_temp.check('server stamps the changer, whatever is sent', (select updated_by from public.space_budgets) = '00000000-0000-0000-0000-0000000000b4');
select pg_temp.check('the export includes budgets', jsonb_array_length(public.export_my_data() -> 'space_budgets') = 1);
select pg_temp.check('categories default to an empty list', (select categories from public.space_budgets) = '[]'::jsonb);
select pg_temp.check('a member saves categories',
  pg_temp.rows(format($q$update public.space_budgets set categories = '[{"id":"r","name":"Rent","plannedMinor":600000,"preset":"rent"}]' where space_id = %L$q$, (select home from ids))) = 1);
select pg_temp.fails('categories must be a list', format($q$update public.space_budgets set categories = '{"a":1}' where space_id = %L$q$, (select home from ids)));
select pg_temp.fails('at most 12 categories', format($q$update public.space_budgets set categories = (select jsonb_agg(jsonb_build_object('id', g::text, 'name', 'x' || g, 'plannedMinor', 1)) from generate_series(1, 13) g) where space_id = %L$q$, (select home from ids)));
reset role;

-- A stranger sees and changes nothing
insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c4', 'authenticated', 'authenticated', 'cy4@test.invalid', '{"display_name":"Cy"}');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check('people outside the space see no budget', (select count(*) from public.space_budgets) = 0);
select pg_temp.check('people outside the space cannot change it',
  pg_temp.rows(format($q$update public.space_budgets set monthly_minor = 1 where space_id = %L$q$, (select home from ids))) = 0);
reset role;

-- Archived space: no edits; deleting the space removes its budget
update public.spaces set archived_at = now() where id = (select home from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check('no budget changes in an archived space',
  pg_temp.rows(format($q$update public.space_budgets set monthly_minor = 1 where space_id = %L$q$, (select home from ids))) = 0);
reset role;
delete from public.spaces where id = (select home from ids);
select pg_temp.check('deleting the space removes its budget', (select count(*) from public.space_budgets) = 0);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
