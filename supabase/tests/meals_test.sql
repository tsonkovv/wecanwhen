-- WCW-212: WeCanEat meals and a space's own meals. Anyone in the space plans and changes them, strangers
-- see nothing, rows can't move to another space, archived spaces take no edits, the export includes
-- them, the space's deletion removes them. Same conventions as rls_test.sql. Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a8', 'authenticated', 'authenticated', 'ana8@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b8', 'authenticated', 'authenticated', 'ben8@test.invalid', '{"display_name":"Ben"}');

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
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
create temp table ids as select public.create_space('Home', 'household', array['Ben', 'Sam']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m, null::uuid as sam_m;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b8');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a8'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b8'),
  sam_m = (select id from public.space_members where space_id = ids.home and display_name = 'Sam');

-- Ana plans a dinner; Ben (a plain member) changes it and saves an own meal
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
insert into public.meals (space_id, meal_date, title, portions, ingredients)
  select home, '2026-12-22', 'Goulash', jsonb_build_array(jsonb_build_object('memberId', ana_m, 'n', 1)), '[{"name":"Beef","qty":150,"unit":"g"}]' from ids;
select pg_temp.check('a member plans a meal', (select title from public.meals) = 'Goulash');
select pg_temp.check('created_by is the caller', (select created_by from public.meals) = '00000000-0000-0000-0000-0000000000a8');
select pg_temp.fails('portions must be a list', $q$update public.meals set portions = '{"a":1}'$q$);
select pg_temp.fails('no absurd energy', $q$update public.meals set kcal = 99999$q$);
select pg_temp.fails('a meal needs a title', $q$update public.meals set title = ''$q$);
create temp table other as select public.create_space('Trip', 'friends', array['Kai']) as id;
grant all on other to authenticated;
select pg_temp.fails('a meal stays in its space', $q$update public.meals set space_id = (select id from other)$q$);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b8');
select pg_temp.check('another member can change it', pg_temp.rows($q$update public.meals set listed = 2.5, cooked_at = now(), kcal = 700$q$) = 1);
insert into public.meal_templates (space_id, title, serves, method) select home, 'Soup', 2, 'Boil it.' from ids;
select pg_temp.check('a member saves an own meal', (select count(*) from public.meal_templates) = 1);
select pg_temp.check('the export includes both',
  jsonb_array_length(public.export_my_data() -> 'meals') = 1 and jsonb_array_length(public.export_my_data() -> 'meal_templates') = 1);
select pg_temp.fails('no meals in a space you are not in', format($q$insert into public.meals (space_id, meal_date, title) values (%L, '2026-12-22', 'x')$q$, (select id from other)));
reset role;

-- A stranger sees and changes nothing; a signed-out visitor has no access at all
insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c8', 'authenticated', 'authenticated', 'cy8@test.invalid', '{"display_name":"Cy"}');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c8');
select pg_temp.check('people outside the space see no meals', (select count(*) from public.meals) = 0 and (select count(*) from public.meal_templates) = 0);
select pg_temp.check('people outside the space cannot change or delete them',
  pg_temp.rows($q$update public.meals set title = 'x'$q$) = 0 and pg_temp.rows($q$delete from public.meals$q$) = 0 and pg_temp.rows($q$delete from public.meal_templates$q$) = 0);
reset role;
set local role anon;
select pg_temp.fails('signed out: no access to meals', 'select * from public.meals');
select pg_temp.fails('signed out: no access to own meals', 'select * from public.meal_templates');
reset role;

-- Archived space: nothing new, no edits, but food data can still be deleted
update public.spaces set archived_at = now() where id = (select home from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
select pg_temp.fails('no new meals in an archived space', format($q$insert into public.meals (space_id, meal_date, title) values (%L, '2026-12-23', 'x')$q$, (select home from ids)));
select pg_temp.check('no meal changes in an archived space', pg_temp.rows($q$update public.meals set title = 'x'$q$) = 0);
select pg_temp.check('its food data can still be deleted', pg_temp.rows($q$delete from public.meal_templates$q$) = 1);
reset role;
delete from public.spaces where id = (select home from ids);
select pg_temp.check('deleting the space removes its meals', (select count(*) from public.meals) = 0);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
