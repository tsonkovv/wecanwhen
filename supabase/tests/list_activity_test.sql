-- WCW-102: who did what on a grocery list. The database stamps every "by" from the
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
  ('00000000-0000-0000-0000-0000000000a9', 'authenticated', 'authenticated', 'ana9@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b9', 'authenticated', 'authenticated', 'ben9@test.invalid', '{"display_name":"Ben"}'),
  ('00000000-0000-0000-0000-0000000000c9', 'authenticated', 'authenticated', 'cy9@test.invalid', '{"display_name":"Cy"}');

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
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home,
  null::text as tok, null::uuid as ana_m, null::uuid as ben_m,
  'aaaaaaaa-0000-4000-8000-0000000000f1'::uuid as item;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select public.claim_invitation((select tok from ids));
reset role;
update ids set
  ana_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000a9'),
  ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b9');

-- Ana adds Bread, sending made-up "by" values
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.shopping_items (id, space_id, title, done, done_by, edited_by, edited_at)
  select item, home, 'Bread', false, ben_m, ben_m, now() from ids;
select pg_temp.check('a new item is nobody''s tick or edit yet',
  (select done_by is null and done_at is null and edited_by is null from public.shopping_items));
select pg_temp.check('created_by is Ana', (select created_by from public.shopping_items) = '00000000-0000-0000-0000-0000000000a9');
reset role;

-- Ben ticks it, claiming Ana did it, from the future
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
select pg_temp.check('Ben ticks it',
  pg_temp.rows(format($q$update public.shopping_items set done = true, done_by = %L, done_at = now() + interval '1 day' where id = %L$q$, (select ana_m from ids), (select item from ids))) = 1);
select pg_temp.check('done_by is Ben, whatever is sent', (select done_by from public.shopping_items) = (select ben_m from ids));
select pg_temp.check('done_at is never in the future', (select done_at <= now() from public.shopping_items));
reset role;

-- Ana renames it and tries to wipe who bought it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
select pg_temp.rows(format($q$update public.shopping_items set title = 'Rye bread', done_by = null, done_at = null where id = %L$q$, (select item from ids)));
select pg_temp.check('a rename names Ana as the changer', (select edited_by from public.shopping_items) = (select ana_m from ids));
select pg_temp.check('who bought it survives a rename', (select done_by from public.shopping_items) = (select ben_m from ids));
select pg_temp.rows(format($q$update public.shopping_items set qty = null where id = %L$q$, (select item from ids)));
select pg_temp.check('a save without changes changes no names', (select edited_by from public.shopping_items) = (select ana_m from ids));
select pg_temp.rows(format($q$update public.shopping_items set done = false where id = %L$q$, (select item from ids)));
select pg_temp.check('un-ticking clears who bought it', (select done_by is null and done_at is null from public.shopping_items));
reset role;

-- History: Ben writes a line, claiming it was Ana, 90 days ago
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b9');
insert into public.list_activity (space_id, list, item_id, title, action, member_id, at)
  select home, 'shopping', item, 'Bread', 'bought', ana_m, now() - interval '90 days' from ids;
select pg_temp.check('the line names Ben', (select member_id from public.list_activity) = (select ben_m from ids));
select pg_temp.check('a line is never older than the window', (select at > now() - interval '31 days' from public.list_activity));
select pg_temp.check('nobody edits a line', pg_temp.rows($q$update public.list_activity set title = 'x'$q$) = 0);
select pg_temp.check('nobody deletes a line', pg_temp.rows($q$delete from public.list_activity$q$) = 0);
select pg_temp.check('only known kinds',
  (select count(*) from public.list_activity) = 1 and not exists (select 1 from public.list_activity where action not in ('added', 'bought', 'unbought', 'edited', 'removed', 'cleared')));
select pg_temp.check('the export includes the history', jsonb_array_length(public.export_my_data() -> 'list_activity') = 1);
reset role;

-- Old lines leave when a new one is written
update public.list_activity set at = now() - interval '40 days';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
insert into public.list_activity (space_id, list, item_id, title, action) select home, 'shopping', item, 'Rye bread', 'edited' from ids;
reset role;
select pg_temp.check('lines past 30 days are trimmed', (select count(*) from public.list_activity) = 1);

-- A stranger sees and writes nothing
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c9');
select pg_temp.check('people outside the space see no history', (select count(*) from public.list_activity) = 0);
do $$ declare ok boolean := false; begin
  begin
    insert into public.list_activity (space_id, list, item_id, title, action) select home, 'shopping', item, 'Spam', 'added' from ids;
  exception when others then ok := true; end;
  perform pg_temp.check('a stranger''s line is refused', ok);
end $$;
reset role;

-- Archived: no new lines; deleting the space removes its history
update public.spaces set archived_at = now() where id = (select home from ids);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a9');
do $$ declare ok boolean := false; begin
  begin
    insert into public.list_activity (space_id, list, item_id, title, action) select home, 'shopping', item, 'Late', 'added' from ids;
  exception when others then ok := true; end;
  perform pg_temp.check('no new lines in an archived space', ok);
end $$;
reset role;
delete from public.spaces where id = (select home from ids);
select pg_temp.check('deleting the space removes its history', (select count(*) from public.list_activity) = 0);

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
