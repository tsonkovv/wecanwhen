-- WCW-033: the Free Together counter only adds 1 to known steps, stores
-- nothing but a day, a step and a number, and nobody can read or edit it
-- through the API. Same conventions as rls_test.sql: one transaction that
-- always aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>".
begin;
create temp table results (n serial, test text, ok boolean) on commit drop;
grant all on results to authenticated, anon;
grant usage, select on sequence results_n_seq to authenticated, anon;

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

set local role anon;
select public.count_together_step('link_made');
select public.count_together_step('link_made');
select public.count_together_step('answered');
select pg_temp.fails('anon cannot count an unknown step', $q$select public.count_together_step('evil')$q$);
select pg_temp.fails('anon cannot count a null step', $q$select public.count_together_step(null)$q$);
select pg_temp.fails('anon cannot read the counts', $q$select * from public.together_counts$q$);
select pg_temp.fails('anon cannot write the counts directly', $q$insert into public.together_counts (step, n) values ('kept', 999)$q$);
select public.count_together_step('from_tiktok');
select public.count_together_step('from_tiktok');
select public.count_together_step('join_tiktok');
select public.count_together_step('page_groups');
select pg_temp.fails('anon cannot count an unknown channel', $q$select public.count_together_step('from_evil')$q$);
select pg_temp.fails('anon cannot read the channel view', $q$select * from private.channel_funnel$q$);
select pg_temp.fails('anon cannot read the page view', $q$select * from private.page_views$q$);
select pg_temp.fails('anon cannot read the funnel view', $q$select * from private.together_funnel$q$);
reset role;

set local role authenticated;
select public.count_together_step('kept');
select pg_temp.fails('a signed-in user cannot read the counts', $q$select * from public.together_counts$q$);
select pg_temp.fails('a signed-in user cannot change the counts', $q$update public.together_counts set n = 0 where step = 'kept'$q$);
reset role;

select pg_temp.check('repeated steps add up in one row per day',
  (select n from public.together_counts where step = 'link_made' and day = (now() at time zone 'utc')::date) = 2);
select pg_temp.check('each step has its own row',
  (select count(*) from public.together_counts) = 6);
select pg_temp.check('the channel view pairs visits with sign-ups',
  (select visits = 2 and signups = 1 from private.channel_funnel where channel = 'tiktok'));
select pg_temp.check('the page view counts intent pages',
  (select n = 1 from private.page_views where page = 'groups'));
select pg_temp.check('the table holds only day, step and number',
  (select array_agg(column_name::text order by ordinal_position) from information_schema.columns
    where table_schema = 'public' and table_name = 'together_counts') = array['day', 'step', 'n']);
set local role anon;
select public.count_together_step('signup_cta');
select public.count_together_step('signup_cta');
select public.count_together_step('signup_done');
select pg_temp.fails('anon cannot count an unknown sign-up step', $q$select public.count_together_step('signup_email')$q$);
select pg_temp.fails('anon cannot read the sign-up view', $q$select * from private.signup_funnel$q$);
reset role;
select pg_temp.check('the sign-up view sums per day (WCW-105)',
  (select tapped = 2 and accounts = 1 and code_sent is null from private.signup_funnel));
select pg_temp.check('the funnel view sums per day',
  (select link_made = 2 and answered = 1 and kept = 1 and card_saved is null from private.together_funnel) );

-- WCW-158 app funnel
set local role anon;
select public.count_together_step('first_plan');
select public.count_together_step('plan_kept');
select public.count_together_step('link_nudged');
select pg_temp.fails('anon cannot read the app funnel', $q$select * from private.app_funnel$q$);
reset role;
set local role authenticated;
select pg_temp.fails('a signed-in user cannot read the app funnel', $q$select * from private.app_funnel$q$);
reset role;
select pg_temp.check('the app funnel has 28 days and today''s steps',
  (select count(*) = 28 from private.app_funnel)
  and (select links_made = 2 and answered = 1 and first_plans = 1 and plans_kept = 1 and nudged = 1 and paid = 0
       from private.app_funnel where day = (now() at time zone 'utc')::date));

insert into private.space_lifetime_passes (stripe_checkout_session_id, stripe_payment_intent_id, stripe_customer_id, price_lookup_key, currency, amount_minor, paid_at)
  values ('cs_test_1', 'pi_test_1', 'cus_test', 'wcw_pro_lifetime_eur', 'EUR', 14900, now()),
         ('cs_test_2', 'pi_test_2', 'cus_test', 'wcw_pro_lifetime_eur', 'EUR', 14900, now());
update private.space_lifetime_passes set revoked_at = now() where stripe_checkout_session_id = 'cs_test_2';
select pg_temp.check('a lifetime pass counts as paid, a refunded one does not',
  (select paid = 1 from private.app_funnel where day = (now() at time zone 'utc')::date));

-- Roadmap 2026-12-20 Batch A: loop metrics and week-4 retention.
set local role anon;
select public.count_together_step('link_opened');
select public.count_together_step('answer_fast');
select public.count_together_step('answer_chips');
select public.count_together_step('overlap_shown');
select public.count_together_step('overlap_shown');
select public.count_together_step('plan_from_overlap');
select public.count_together_step('rota_autofilled');
select public.count_together_step('plan_rescued');
select public.count_together_step('today_open');
select public.count_together_step('answer_under_30s');
select public.count_together_step('answer_slow');
select public.count_together_step('result_planned');
select public.count_together_step('link_extended');
select pg_temp.fails('anon cannot read loop metrics', $q$select * from private.loop_metrics$q$);
select pg_temp.fails('anon cannot read week-4 retention', $q$select * from private.space_retention$q$);
reset role;
select pg_temp.check('loop metrics: answer rate and overlap to plan rate',
  (select count(*) = 28 from private.loop_metrics)
  and (select answers_under_10s = 1 and answers_chips_only = 1 and overlap_shown = 2 and plans_from_overlap = 1 and overlap_to_plan_rate = 0.5
         and rota_autofilled = 1 and plans_rescued = 1 and today_opens = 1 and partner_answer_rate is not null
         and answers_10_to_30s = 1 and answers_30_to_60s = 0 and answers_over_60s = 1 and results_planned = 1 and links_extended = 1
       from private.loop_metrics where day = (now() at time zone 'utc')::date));
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f4', 'ret@test.invalid');
insert into public.spaces (id, name, kind, owner_id, created_at) values
  ('00000000-0000-0000-0000-0000000004a1', 'Kept going', 'couple', '00000000-0000-0000-0000-0000000000f4', now() - interval '30 days'),
  ('00000000-0000-0000-0000-0000000004a2', 'Went quiet', 'couple', '00000000-0000-0000-0000-0000000000f4', now() - interval '30 days');
insert into public.shopping_items (space_id, title, created_by, created_at, updated_at) values
  ('00000000-0000-0000-0000-0000000004a1', 'Milk', null, now() - interval '8 days', now() - interval '8 days'),
  ('00000000-0000-0000-0000-0000000004a2', 'Bread', null, now() - interval '29 days', now() - interval '29 days');
select pg_temp.check('week-4 retention counts only spaces with a change in days 21-27',
  (select sum(spaces) = 2 and sum(retained_week4) = 1 from private.space_retention));

-- WCW-263: how far groups get on one link.
set local role anon;
select public.count_together_step('link_made');
select public.count_together_step('link_made');
select public.count_together_step('three_in');
select public.count_together_step('four_in');
select public.count_together_step('own_link');
select pg_temp.fails('anon cannot read how groups do', $q$select * from private.group_links_weekly$q$);
reset role;
select pg_temp.check('groups per week: three answers per link made, own links per answer',
  (select three_in = 1 and four_in = 1 and own_link = 1 and links_made >= 2 and three_answers_per_link = round(1::numeric / links_made, 4)
      and own_links_per_answer = round(1::numeric / answered, 4)
     from private.group_links_weekly where week = date_trunc('week', (now() at time zone 'utc')::date)::date));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
