-- WCW-186 (brain T-080): the full-funnel counters store only fixed-list values and numbers,
-- nobody can read them through the API, small segment cells are merged, and the weekly views
-- and export add up. Same conventions as together_counter_test.sql: one transaction that always
-- aborts, ends with "ALL PASSED (n checks)" or "FAILED: <name>". Fictional data only.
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
select public.count_together_step('visit');
select public.count_together_step('visit');
select public.count_together_step('plan_made');
select public.count_together_step('sunday_shown');
select public.count_together_step('sunday_planned');
select public.count_together_step('rota_saved');
select public.count_together_step('link_opened');
select public.count_together_step('answered');
select public.count_together_step('signup_done');
select public.count_funnel_segment('visit', 'cs', 'phone', 'tiktok', 'paid', 'founding300') from generate_series(1, 6);
select public.count_funnel_segment('visit', 'bg', 'tablet', 'reddit', 'social', 'none');
select public.count_funnel_segment('signup_done', 'en', 'desktop', 'direct', 'none', 'none');
select pg_temp.fails('unknown segment step', $q$select public.count_funnel_segment('plan_made', 'en', 'phone', 'direct', 'none', 'none')$q$);
select pg_temp.fails('unknown language', $q$select public.count_funnel_segment('visit', 'de', 'phone', 'direct', 'none', 'none')$q$);
select pg_temp.fails('unknown device', $q$select public.count_funnel_segment('visit', 'en', 'watch', 'direct', 'none', 'none')$q$);
select pg_temp.fails('unknown channel', $q$select public.count_funnel_segment('visit', 'en', 'phone', 'evil', 'none', 'none')$q$);
select pg_temp.fails('unknown medium', $q$select public.count_funnel_segment('visit', 'en', 'phone', 'direct', 'cpc', 'none')$q$);
select pg_temp.fails('campaign with an email in it', $q$select public.count_funnel_segment('visit', 'en', 'phone', 'direct', 'paid', 'ann@example.com')$q$);
select pg_temp.fails('campaign with spaces or capitals', $q$select public.count_funnel_segment('visit', 'en', 'phone', 'direct', 'paid', 'Ann Smith')$q$);
select pg_temp.fails('campaign too long', $q$select public.count_funnel_segment('visit', 'en', 'phone', 'direct', 'paid', repeat('a', 33))$q$);
select pg_temp.fails('null segment value', $q$select public.count_funnel_segment('visit', null, 'phone', 'direct', 'none', 'none')$q$);
select pg_temp.fails('anon cannot read segments', $q$select * from public.funnel_segments$q$);
select pg_temp.fails('anon cannot write segments directly', $q$insert into public.funnel_segments (step, lang, device, channel, medium, campaign, n) values ('visit', 'en', 'phone', 'direct', 'none', 'none', 999)$q$);
select pg_temp.fails('anon cannot read the weekly funnel', $q$select * from private.funnel_weekly$q$);
select pg_temp.fails('anon cannot read weekly segments', $q$select * from private.funnel_weekly_segments$q$);
select pg_temp.fails('anon cannot read cohorts', $q$select * from private.space_cohorts$q$);
select pg_temp.fails('anon cannot run the export', $q$select private.funnel_export()$q$);
reset role;

set local role authenticated;
select public.count_funnel_segment('pricing_view', 'pl', 'phone', 'instagram', 'social', 'none');
select pg_temp.fails('a signed-in user cannot read segments', $q$select * from public.funnel_segments$q$);
select pg_temp.fails('a signed-in user cannot change segments', $q$update public.funnel_segments set n = 0$q$);
select pg_temp.fails('a signed-in user cannot run the export', $q$select private.funnel_export()$q$);
reset role;

select pg_temp.check('the segment table holds only day, fixed-list values and a number',
  (select array_agg(column_name::text order by ordinal_position) from information_schema.columns
    where table_schema = 'public' and table_name = 'funnel_segments') = array['day', 'step', 'lang', 'device', 'channel', 'medium', 'campaign', 'n']);
select pg_temp.check('repeated segments add up in one row',
  (select n = 6 from public.funnel_segments where lang = 'cs' and campaign = 'founding300'));
select pg_temp.check('cells of 5 or more show as they are',
  (select count(*) = 1 from private.funnel_weekly_segments where step = 'visit' and lang = 'cs' and n = 6));
select pg_temp.check('cells under 5 are merged, never shown alone',
  not exists (select 1 from private.funnel_weekly_segments where lang = 'bg')
  and (select n = 1 from private.funnel_weekly_segments where step = 'visit' and lang = '(small)')
  and (select n = 1 from private.funnel_weekly_segments where step = 'signup_done' and lang = '(small)'));

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f6', 'funnel@test.invalid');
insert into public.spaces (id, name, kind, owner_id, created_at) values
  ('00000000-0000-0000-0000-0000000006a1', 'Tried and paid', 'couple', '00000000-0000-0000-0000-0000000000f6', now() - interval '30 days'),
  ('00000000-0000-0000-0000-0000000006a2', 'Free only', 'friends', '00000000-0000-0000-0000-0000000000f6', now() - interval '30 days');
insert into private.space_trials (space_id, started_at, ends_at) values
  ('00000000-0000-0000-0000-0000000006a1', now() - interval '29 days', now() - interval '22 days');
insert into public.shopping_items (space_id, title, created_by, created_at, updated_at) values
  ('00000000-0000-0000-0000-0000000006a1', 'Milk', null, now() - interval '20 days', now() - interval '20 days'),
  ('00000000-0000-0000-0000-0000000006a1', 'Eggs', null, now() - interval '8 days', now() - interval '8 days');

select pg_temp.check('weekly funnel has 12 weeks',
  (select count(*) = 12 from private.funnel_weekly));
select pg_temp.check('this week adds up the new and existing steps',
  (select visits = 2 and plans_made = 1 and sunday_shown = 1 and sunday_planned = 1 and rota_saved = 1
     and links_opened = 1 and partner_answers = 1 and signups = 1 and answer_rate = 1 and visit_to_signup = 0.5
   from private.funnel_weekly where week = date_trunc('week', now() at time zone 'utc')::date));
select pg_temp.check('cohorts: trial within 14 days and week-2/week-4 activity',
  (select sum(spaces) = 2 and sum(trial_14d) = 1 and sum(paid_28d) = 0 and sum(active_week2) = 1 and sum(active_week4) = 1
   from private.space_cohorts));
select pg_temp.check('the export has funnel, segments and cohorts and no ids or names',
  (select jsonb_array_length(e->'funnel') = 8 and jsonb_array_length(e->'segments') >= 3 and jsonb_array_length(e->'cohorts') >= 1
     and position('funnel@test.invalid' in e::text) = 0 and position('Tried and paid' in e::text) = 0
     and position('00000000-0000-0000-0000-0000000006a1' in e::text) = 0
   from (select private.funnel_export() as e) x));
select pg_temp.check('the export clamps the number of weeks',
  (select jsonb_array_length(private.funnel_export(99)->'funnel') = 12 and jsonb_array_length(private.funnel_export(0)->'funnel') = 1));

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
