-- WCW-208: nobody can fill the database through the anonymous split counters. Same conventions as
-- limit_hits_test.sql: one transaction that always aborts, ends with "ALL PASSED (n checks)".
begin;
set constraints all immediate;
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
select public.count_funnel_segment('visit', 'cs', 'phone', 'tiktok', 'paid', 'founding300');
do $$ begin
  for i in 1..5000 loop perform public.count_funnel_segment('visit', 'en', 'phone', 'direct', 'none', 'junk-' || i); end loop;
end $$;
reset role;
select pg_temp.check('5,000 made-up tags leave 40 tags and other, not 5,000 rows',
  (select count(*) = 41 and count(distinct campaign) = 41 from public.funnel_segments));
select pg_temp.check('nothing is lost: the rest counts as other',
  (select sum(n) = 5001 from public.funnel_segments) and (select n = 4961 from public.funnel_segments where campaign = 'other'));

set local role anon;
select public.count_funnel_segment('visit', 'cs', 'phone', 'tiktok', 'paid', 'founding300');
select public.count_funnel_segment('link_made', 'cs', 'phone', 'tiktok', 'paid', 'founding300');
select public.count_funnel_segment('signup_done', 'pl', 'desktop', 'direct', 'none', 'none');
select pg_temp.fails('a badly formed tag is still refused after the cap', $q$select public.count_funnel_segment('visit', 'en', 'phone', 'direct', 'paid', 'Ann Smith')$q$);
select pg_temp.fails('a null tag is still refused', $q$select public.count_funnel_segment('visit', 'en', 'phone', 'direct', 'paid', null)$q$);
reset role;
select pg_temp.check('a tag already seen today keeps its own numbers',
  (select n = 2 from public.funnel_segments where step = 'visit' and campaign = 'founding300')
  and exists (select 1 from public.funnel_segments where step = 'link_made' and campaign = 'founding300'));
select pg_temp.check('visits without a tag still count', exists (select 1 from public.funnel_segments where step = 'signup_done' and campaign = 'none'));

-- Every allowed combination, thousands of them, stops at the row cap; rows already there keep counting.
set local role anon;
do $$ begin
  perform public.count_funnel_segment(s, l, d, c, m, 'none')
    from unnest(array['visit', 'link_made', 'link_opened', 'answered', 'signup_done', 'pricing_view', 'checkout_view']) s,
      unnest(array['en', 'cs', 'pl', 'uk', 'bg']) l, unnest(array['phone', 'tablet', 'desktop']) d,
      unnest(array['direct', 'tiktok', 'instagram', 'facebook', 'reddit', 'youtube', 'search', 'plan', 'card']) c,
      unnest(array['none', 'paid', 'social', 'email', 'referral', 'other']) m;
  perform public.count_import_event(e, s, b, w, r, l, d)
    from unnest(array['import_started', 'import_failed']) e, unnest(array['ics', 'csv', 'none']) s,
      unnest(array['0', '1-9', '10-49', '50-199', '200+', 'none']) b, unnest(array[0, 4, 8, 12]) w,
      unnest(array['none', 'too_big', 'empty', 'other']) r, unnest(array['en', 'cs', 'pl', 'uk', 'bg']) l, unnest(array['phone', 'tablet', 'desktop']) d;
end $$;
select public.count_funnel_segment('visit', 'cs', 'phone', 'tiktok', 'paid', 'founding300');
select public.count_import_event('import_started', 'ics', '0', 0, 'none', 'en', 'phone');
reset role;
select pg_temp.check('segments stop at 2,000 rows a day', (select count(*) = 2000 from public.funnel_segments));
select pg_temp.check('import counts stop at 2,000 rows a day', (select count(*) = 2000 from public.import_counts));
select pg_temp.check('existing rows still count at the cap',
  (select n = 3 from public.funnel_segments where step = 'visit' and campaign = 'founding300')
  and (select n = 2 from public.import_counts where event = 'import_started' and source = 'ics' and bucket = '0' and weeks = 0 and reason = 'none' and lang = 'en' and device = 'phone'));

set local role anon;
select pg_temp.fails('anon still cannot read segments', $q$select * from public.funnel_segments$q$);
reset role;

do $$ begin
  raise exception 'ALL PASSED (% checks): %', (select count(*) from results),
    (select string_agg(n || '. ' || test, ' | ' order by n) from results);
end $$;
