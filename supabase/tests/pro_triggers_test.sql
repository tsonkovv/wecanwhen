-- WCW-187 / WCW-D111: contextual Pro offers counted per trigger (shown,
-- dismissed, started; opened checkouts per trigger). Aggregate only; unknown
-- steps and moments refused; anon can't count; founder view runs. Same
-- conventions as pro_experiment_test.sql: one aborting transaction ending in
-- "ALL PASSED (n checks)" or "FAILED: <name>". Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a7', 'authenticated', 'authenticated', 'ana7@test.invalid', '{"display_name":"Ana"}'),
  ('00000000-0000-0000-0000-0000000000c7', 'authenticated', 'authenticated', 'cy7@test.invalid', '{"display_name":"Cy"}');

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

update private.pro_experiment set enabled = true, trial_share_pct = 100;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a7');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home;
grant all on ids to authenticated;

select public.count_pro_step('trial', 'moment_kept_shown');
select public.count_pro_step('trial', 'moment_kept_shown');
select public.count_pro_step('trial', 'moment_kept_dismissed');
select public.count_pro_step('trial', 'moment_rota_shown');
select public.count_pro_step('trial', 'moment_rota_started');
select public.count_pro_step('trial', 'moment_welcome_dismissed');
select pg_temp.fails('unknown trigger step is refused', $q$select public.count_pro_step('trial', 'moment_evil_shown')$q$);
select public.count_checkout_opened((select home from ids), 'kept');
select pg_temp.fails('unknown checkout moment is refused', $q$select public.count_checkout_opened((select home from ids), 'evil')$q$);
select pg_temp.fails('older moments still count', $q$select public.count_checkout_opened((select home from ids), 'nope')$q$);
select public.count_checkout_opened((select home from ids), 'chip');
select pg_temp.fails('the counter is unreadable from the API', $q$select * from public.pro_counts$q$);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c7');
select pg_temp.fails('a non-member cannot count a checkout for the space', $q$select public.count_checkout_opened((select home from ids), 'kept')$q$);
reset role;

set local role anon;
select pg_temp.fails('anon cannot count', $q$select public.count_pro_step('trial', 'moment_kept_shown')$q$);
reset role;

select pg_temp.check('founder view: kept = 2 views, 1 dismiss, 1 checkout',
  (select paywall_view = 2 and dismiss = 1 and trial_start is null and checkout_opened = 1 from private.pro_triggers where trigger = 'kept'));
select pg_temp.check('founder view: rota = 1 view, 1 trial start',
  (select paywall_view = 1 and trial_start = 1 from private.pro_triggers where trigger = 'rota'));
select pg_temp.check('founder view: older moment dismissals show too',
  (select dismiss = 1 from private.pro_triggers where trigger = 'welcome'));
select pg_temp.check('older checkout moments still count', (select sum(n) = 1 from public.pro_checkout_moments where moment = 'chip'));
select pg_temp.check('the existing moments view still runs', (select count(*) >= 1 from private.pro_moments));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
