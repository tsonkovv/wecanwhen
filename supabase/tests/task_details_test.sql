-- WCW-058 / WCW-D65: detailed to-dos. Only-me to-dos are invisible and untouchable
-- for everyone but their creator; the detail fields need Pro; plain chores and
-- ticking off a detailed to-do after Pro ends keep working. Same conventions as
-- rls_test.sql: one transaction that always aborts, ends with "ALL PASSED (n checks)"
-- or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a7', 'authenticated', 'authenticated', 'ana7@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000b7', 'authenticated', 'authenticated', 'ben7@test.invalid', '{"display_name":"Ben"}');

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


-- Ana owns Home with Ben (joins with an account)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home,
  null::text as tok, null::uuid as ben_m, null::uuid as mine;
grant all on ids to authenticated;
update ids set tok = public.create_invitation(home, (select id from public.space_members m where m.space_id = home and m.display_name = 'Ben'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select public.claim_invitation((select tok from ids));
reset role;
update ids set ben_m = (select id from public.space_members where space_id = ids.home and user_id = '00000000-0000-0000-0000-0000000000b7');

-- Without Pro: plain chores yes, details no
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
insert into public.tasks (space_id, title, due_on) select home, 'Bins', current_date from ids;
select pg_temp.check('plain chores work without Pro', (select count(*) from public.tasks) = 1);
select pg_temp.fails('a type needs Pro', format($q$insert into public.tasks (space_id, title, kind) values (%L, 'Vet', 'vet')$q$, (select home from ids)));
select pg_temp.fails('only me needs Pro', format($q$insert into public.tasks (space_id, title, is_private) values (%L, 'Gift', true)$q$, (select home from ids)));
reset role;

-- Home gets Pro
insert into private.space_subscriptions (stripe_subscription_id, space_id, sponsor_id, stripe_customer_id,
  price_lookup_key, billing_interval, currency, unit_amount_minor, status, stripe_created_at, synced_at)
select 'sub_fictional_wcw058', home, '00000000-0000-0000-0000-0000000000a7', 'cus_fictional_wcw058', 'wcw_pro_monthly_eur', 'month', 'EUR', 500, 'active', now(), now() from ids;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
insert into public.tasks (space_id, title, due_on, due_time, minutes, kind, place, note, assignee_id)
  select home, 'Vet check-up', current_date + 1, '14:30', 45, 'vet', 'Riverside clinic', 'Bring the vaccine card', ben_m from ids;
with t as (insert into public.tasks (space_id, title, is_private) select home, 'Birthday present', true from ids returning id)
update ids set mine = (select id from t);
select pg_temp.check('with Pro: details and only-me save', (select count(*) from public.tasks) = 3);
select pg_temp.fails('unknown type is refused', format($q$insert into public.tasks (space_id, title, kind) values (%L, 'X', 'spa')$q$, (select home from ids)));
select pg_temp.fails('a time needs a day', format($q$insert into public.tasks (space_id, title, due_time) values (%L, 'X', '10:00')$q$, (select home from ids)));
select pg_temp.check('the creator sees their only-me to-do', (select count(*) from public.tasks where is_private) = 1);
reset role;

-- Ben, a plain member
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.check('others never see an only-me to-do', (select count(*) from public.tasks) = 2);
select pg_temp.check('...nor can change it (no rows changed)',
  pg_temp.rows(format($q$update public.tasks set title = 'peek' where id = %L$q$, (select mine from ids))) = 0);
select pg_temp.check('...nor delete it (no rows deleted)',
  pg_temp.rows(format($q$delete from public.tasks where id = %L$q$, (select mine from ids))) = 0);
select pg_temp.fails('cannot make someone else''s to-do private',
  $q$update public.tasks set is_private = true where title = 'Bins'$q$);
insert into public.tasks (space_id, title, is_private, created_by) select home, 'Surprise', true, '00000000-0000-0000-0000-0000000000a7' from ids;
select pg_temp.check('a private to-do claimed in Ana''s name is stamped as Ben''s own',
  (select created_by from public.tasks where title = 'Surprise') = '00000000-0000-0000-0000-0000000000b7');
select pg_temp.check('the assignee sees the details',
  (select place from public.tasks where kind = 'vet') = 'Riverside clinic');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
select pg_temp.check('...so Ana never sees Ben''s only-me to-do', not exists (select 1 from public.tasks where title = 'Surprise'));
reset role;

-- Pro ends: ticking off and clearing still work, adding details doesn't
update private.space_subscriptions set status = 'canceled' where stripe_subscription_id = 'sub_fictional_wcw058';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b7');
select pg_temp.check('after Pro: ticking off a detailed to-do works',
  pg_temp.rows($q$update public.tasks set done = true where kind = 'vet'$q$) = 1);
select pg_temp.check('after Pro: an upsert of the same row works',
  pg_temp.rows($q$insert into public.tasks (id, space_id, title, kind, place, due_on, due_time, minutes)
    select id, space_id, 'Vet check-up', kind, place, due_on, due_time, minutes from public.tasks where kind = 'vet'
    on conflict (id) do update set title = excluded.title, kind = excluded.kind, place = excluded.place$q$) = 1);
select pg_temp.check('after Pro: clearing a detail works',
  pg_temp.rows($q$update public.tasks set note = null where kind = 'vet'$q$) = 1);
select pg_temp.fails('after Pro: changing a detail needs Pro',
  $q$update public.tasks set place = 'Elsewhere' where kind = 'vet'$q$);
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
