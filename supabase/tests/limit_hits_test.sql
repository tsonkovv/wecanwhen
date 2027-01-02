-- WCW-201 / WCW-202 (WCW-D120, metered-limits spec PR 1/2): Free limit hits counted as plain
-- daily totals, the space_cap Pro offer counted (shown / started / dismissed, checkout ?from=space_cap),
-- unknown steps still refused, founder view private.limit_hits_weekly adds them up and is not
-- readable from the API. Same conventions as gift_moments_test.sql. Fictional users only.
begin;
set constraints all immediate;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

insert into auth.users (id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'lia1@test.invalid', '{"display_name":"Lia"}');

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

-- The aggregate counter works signed out (anon), like every other step.
set local role anon;
select public.count_together_step('limit_hit_space_cap');
select public.count_together_step('limit_hit_space_cap');
select public.count_together_step('limit_hit_member_cap');
select public.count_together_step('recap_share');
select pg_temp.fails('unknown limit step is refused', $q$select public.count_together_step('limit_hit_evil')$q$);
reset role;
select pg_temp.check('space cap hits counted', (select n = 2 from public.together_counts where step = 'limit_hit_space_cap'));
select pg_temp.check('member cap hit counted', (select n = 1 from public.together_counts where step = 'limit_hit_member_cap'));
select pg_temp.check('older steps still count', (select n = 1 from public.together_counts where step = 'recap_share'));

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
create temp table ids as select public.create_space('Home', 'household', array['Ben']) as home;
grant all on ids to authenticated;
select public.count_pro_step('trial', 'moment_space_cap_shown');
select public.count_pro_step('trial', 'moment_space_cap_shown');
select public.count_pro_step('trial', 'moment_space_cap_dismissed');
select public.count_pro_step('trial', 'moment_space_cap_started');
select public.count_pro_step('trial', 'moment_limit_shown');
select public.count_pro_step('trial', 'moment_gift_ended_shown');
select pg_temp.fails('unknown pro step is refused', $q$select public.count_pro_step('trial', 'moment_space_evil_shown')$q$);
select public.count_checkout_opened((select home from ids), 'space_cap');
select public.count_checkout_opened((select home from ids), 'gift_ended');
select pg_temp.fails('unknown checkout moment is refused', $q$select public.count_checkout_opened((select home from ids), 'space_evil')$q$);
select pg_temp.fails('the limit view is unreadable from the API', $q$select * from private.limit_hits_weekly$q$);
reset role;

select pg_temp.check('pro_triggers: space_cap = 2 views, 1 dismiss, 1 start, 1 checkout',
  (select paywall_view = 2 and dismiss = 1 and trial_start = 1 and checkout_opened = 1 from private.pro_triggers where trigger = 'space_cap'));
select pg_temp.check('pro_triggers: gift_ended still counted', (select paywall_view = 1 from private.pro_triggers where trigger = 'gift_ended'));
select pg_temp.check('limit_hits_weekly adds it up',
  (select space_cap_hits = 2 and member_cap_hits = 1 and space_cap_offer_shown = 2 and space_cap_checkout_opened = 1 and space_full_offer_shown = 1
     from private.limit_hits_weekly where week = date_trunc('week', (now() at time zone 'utc')::date)::date));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
