-- WCW-102 step 2: who did what on to-dos and chores. The database stamps every "by" from the
-- signed-in account (a client can't put a change on someone else's name), history
-- lines are members-only, never edited or deleted by clients, trimmed after 30 days,
-- in the export, gone with the space. Same conventions as space_budgets_test.sql.
-- Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a8', 'authenticated', 'authenticated', 'ana8@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b8', 'authenticated', 'authenticated', 'ben8@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c8', 'authenticated', 'authenticated', 'cy8@test.invalid', '{"display_name":"Cy"}');

create or replace function pg_temp.act_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.check(name text, cond boolean) returns void language plpgsql as $$
begin
  insert into results (test, ok) values (name, coalesce(cond, false));
  if not coalesce(cond, false) then raise exception 'FAILED: %', name; end if;
end $$;
create or replace function pg_temp.rows(stmt text) returns int language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

-- Ana owns Home with Ben (joins with an account)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m,
  'aaaaaaaa-0000-4000-8000-0000000000f2'::uuid as item;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b8');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a8'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b8');


-- Ana adds a weekly chore, claiming Ben did it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
insert into public.tasks (id, space_id, title, done, due_on, repeat, done_by, edited_by)
  select item, home, 'Bins', false, current_date, '{"every":"week","interval":1,"start":"2026-12-15"}'::jsonb, ben_m, ben_m from ids;
select pg_temp.check('a new to-do is nobody''s tick or edit yet', (select done_by is null and edited_by is null from public.tasks));
reset role;

-- Ben does this week's turn: it stays open, moves a week on, names Ben
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b8');
select pg_temp.rows(format($q$update public.tasks set due_on = due_on + 7, done_at = now(), done_by = %L where id = %L$q$, (select ana_m from ids), (select item from ids)));
select pg_temp.check('a chore''s turn names Ben, whatever is sent', (select done_by from public.tasks) = (select ben_m from ids));
select pg_temp.check('the chore stays open', (select not done from public.tasks));
select pg_temp.check('moving to the next turn is not a change', (select edited_by is null from public.tasks));
reset role;

-- Ana renames it: a change by Ana; the turn stays Ben's
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
select pg_temp.rows(format($q$update public.tasks set title = 'Bins and recycling' where id = %L$q$, (select item from ids)));
select pg_temp.check('a rename names Ana', (select edited_by from public.tasks) = (select ana_m from ids));
select pg_temp.check('the last turn stays Ben''s', (select done_by from public.tasks) = (select ben_m from ids));
select pg_temp.rows(format($q$update public.tasks set due_on = due_on + 1 where id = %L$q$, (select item from ids)));
select pg_temp.check('moving the day by hand is a change', (select edited_by from public.tasks) = (select ana_m from ids));
-- Undo back to before Ben's turn: no name the database can't vouch for
select pg_temp.rows(format($q$update public.tasks set done_at = now() - interval '8 days' where id = %L$q$, (select item from ids)));
select pg_temp.check('an Undo to an older turn names nobody', (select done_by is null and done_at is not null from public.tasks));
reset role;

-- A plain to-do: tick and un-tick
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b8');
update public.tasks set repeat = null, done = true where id = (select item from ids);
select pg_temp.check('a tick names Ben', (select done and done_by = (select ben_m from ids) from public.tasks));
update public.tasks set done = false where id = (select item from ids);
select pg_temp.check('an un-tick clears who did it', (select done_by is null and done_at is null from public.tasks));
reset role;

-- History takes to-do lines and a rename's old name
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a8');
insert into public.list_activity (space_id, list, item_id, title, action, was)
  select home, 'tasks', item, 'Bins and recycling', 'edited', 'Bins' from ids;
insert into public.list_activity (space_id, list, item_id, title, action)
  select home, 'tasks', item, 'Bins and recycling', 'done' from ids;
select pg_temp.check('to-do lines are kept with the old name', (select count(*) from public.list_activity where list = 'tasks' and (was = 'Bins' or action = 'done')) = 2);
do $$ declare ok boolean := false; begin
  begin
    insert into public.list_activity (space_id, list, item_id, title, action) select home, 'notes', item, 'x', 'done' from ids;
  exception when others then ok := true; end;
  perform pg_temp.check('unknown lists are refused', ok);
end $$;
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
