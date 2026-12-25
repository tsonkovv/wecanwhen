-- WCW-227: the budget line a cost is on, and spend goals. Anyone in the space puts a cost on a line,
-- strangers and archived spaces change nothing, the cost itself stays as written, old app versions
-- keep working, the export has both. Same conventions as rls_test.sql: one transaction that always
-- aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a8', 'authenticated', 'authenticated', 'ana8@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b8', 'authenticated', 'authenticated', 'ben8@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c8', 'authenticated', 'authenticated', 'eve8@test.invalid', '{"display_name":"Eve"}');

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, cond);
  if not coalesce(cond, false) then raise exception 'FAILED: %', name; end if;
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

-- Ana owns Home with Ben, who joined with an account
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home, null::text as tok, null::uuid as ana_m, null::uuid as ben_m;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b8');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a8'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b8');

-- Ana's cost, written the way every app version writes it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
select public.save_expense('00000000-0000-0000-0000-00000000c801', home, 'Tesco', ana_m, 'EUR', 2500, current_date,
  jsonb_build_array(jsonb_build_object('member_id', ana_m, 'amount_minor', 1250), jsonb_build_object('member_id', ben_m, 'amount_minor', 1250))) from ids;
select pg_temp.check('a cost starts without a line', (select category is null from public.expenses));
reset role;

-- Ben sorts it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b8');
select pg_temp.check('anyone in the space puts it on a line', pg_temp.rows($q$update public.expenses set category = 'groceries' where id = '00000000-0000-0000-0000-00000000c801'$q$) = 1);
set constraints all immediate; -- the shares still add up
set constraints all deferred;
select pg_temp.check('the cost itself stays as written', (select title = 'Tesco' and total_minor = 2500 and category = 'groceries' and created_by = '00000000-0000-0000-0000-0000000000a8' from public.expenses));
select public.save_expense('00000000-0000-0000-0000-00000000c801', home, 'Again', ana_m, 'EUR', 1, current_date, '[]') from ids;
select pg_temp.check('sending the cost again leaves its line alone', (select category = 'groceries' and title = 'Tesco' from public.expenses));
select pg_temp.fails('no empty line', $q$update public.expenses set category = ''$q$);
select pg_temp.fails('no endless line', $q$update public.expenses set category = repeat('x', 65)$q$);
select pg_temp.check('and off it again', pg_temp.rows('update public.expenses set category = null') = 1);
select pg_temp.rows($q$update public.expenses set category = 'groceries'$q$);

-- Goals on the budget
insert into public.space_budgets (space_id, currency, monthly_minor, categories) select home, 'EUR', 40000, '[{"id":"g","name":"Groceries","plannedMinor":40000,"preset":"groceries"}]' from ids;
select pg_temp.check('a budget starts without goals', (select goals from public.space_budgets) = '[]'::jsonb);
select pg_temp.check('a member sets one', pg_temp.rows($q$update public.space_budgets set goals = '[{"id":"1","line":"groceries","capMinor":35000}]'$q$) = 1);
insert into public.space_budgets (space_id, currency, monthly_minor, categories) select home, 'EUR', 45000, '[]' from ids
  on conflict (space_id) do update set currency = excluded.currency, monthly_minor = excluded.monthly_minor, categories = excluded.categories;
select pg_temp.check('an older app version changing the budget leaves the goals alone', (select monthly_minor = 45000 and jsonb_array_length(goals) = 1 from public.space_budgets));
select pg_temp.fails('goals must be a list', $q$update public.space_budgets set goals = '{"a":1}'$q$);
select pg_temp.fails('and are always there', $q$update public.space_budgets set goals = null$q$);
select pg_temp.fails('at most 12 of them', $q$update public.space_budgets set goals = (select jsonb_agg(jsonb_build_object('id', g::text, 'capMinor', 1)) from generate_series(1, 13) g)$q$);
select pg_temp.fails('and nothing huge in them', $q$update public.space_budgets set goals = (select jsonb_agg(jsonb_build_object('id', md5(g::text), 'x', (select string_agg(md5(random()::text), '') from generate_series(1, 200)))) from generate_series(1, 2) g)$q$);
select pg_temp.check('the export has both', public.export_my_data() -> 'expenses' -> 0 ->> 'category' = 'groceries' and public.export_my_data() -> 'space_budgets' -> 0 -> 'goals' -> 0 ->> 'capMinor' = '35000');
reset role;

-- Eve is not in the space
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c8');
select pg_temp.check('strangers cannot sort a cost', pg_temp.rows($q$update public.expenses set category = 'fun'$q$) = 0);
select pg_temp.check('or set a goal', pg_temp.rows($q$update public.space_budgets set goals = '[]'$q$) = 0);
reset role;

-- An archived space takes neither
update public.spaces set archived_at = now() where id = (select home from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
select pg_temp.check('nothing changes in an archived space',
  pg_temp.rows($q$update public.expenses set category = 'fun'$q$) = 0 and pg_temp.rows($q$update public.space_budgets set goals = '[]'$q$) = 0);
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
