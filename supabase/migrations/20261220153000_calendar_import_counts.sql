-- WCW-198 calendar import v1: aggregate counts only. Same rules as
-- 20261214070000_together_counter.sql (WCW-D49) and 20261220110000_full_funnel.sql (WCW-D110):
-- numbers, never people. Additive: no existing table, step or view changes.
--
-- The browser (src/lib/importCount.ts, only while FUNNEL_COUNT_ON) sends one more number per day for
--   event   import_started | import_preview_shown | import_completed | import_failed | import_deleted | ics_exported
--   source  ics | csv | none          (file type, never the file name)
--   bucket  0 | 1-9 | 10-49 | 50-199 | 200+ | none   (busy blocks, never the exact number)
--   weeks   0 | 4 | 8 | 12            (import window)
--   reason  none | not_calendar | too_big | too_many | empty | not_csv | no_busy | other   (import_failed only)
--   lang    en | cs | pl | uk | bg ;  device  phone | tablet | desktop
-- No user, space, device id, IP, file content, event title, date or time.
-- Founder view private.import_funnel (SQL editor only): per ISO week, previews, completions,
-- completion rate (completed / preview shown), failures, deletes, exports. Kill rule (WCW-198):
-- completion stays low after >= 100 previews or 4 weeks, or wrong overlaps appear → hide entry points.

create table public.import_counts (
  day date not null default (now() at time zone 'utc')::date,
  event text not null check (event in ('import_started', 'import_preview_shown', 'import_completed', 'import_failed', 'import_deleted', 'ics_exported')),
  source text not null check (source in ('ics', 'csv', 'none')),
  bucket text not null check (bucket in ('0', '1-9', '10-49', '50-199', '200+', 'none')),
  weeks smallint not null check (weeks in (0, 4, 8, 12)),
  reason text not null check (reason in ('none', 'not_calendar', 'too_big', 'too_many', 'empty', 'not_csv', 'no_busy', 'other')),
  lang text not null check (lang in ('en', 'cs', 'pl', 'uk', 'bg')),
  device text not null check (device in ('phone', 'tablet', 'desktop')),
  n bigint not null default 0 check (n >= 0),
  primary key (day, event, source, bucket, weeks, reason, lang, device)
);
alter table public.import_counts enable row level security;
revoke all on public.import_counts from public, anon, authenticated;

create or replace function public.count_import_event(p_event text, p_source text, p_bucket text, p_weeks integer, p_reason text, p_lang text, p_device text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.import_counts as c (day, event, source, bucket, weeks, reason, lang, device, n)
    values ((now() at time zone 'utc')::date, p_event, p_source, p_bucket, p_weeks, p_reason, p_lang, p_device, 1)
    on conflict (day, event, source, bucket, weeks, reason, lang, device) do update set n = c.n + 1;
  exception when check_violation or not_null_violation then
    raise exception 'unknown import count' using errcode = '22023';
  end;
end $$;
revoke execute on function public.count_import_event(text, text, text, integer, text, text, text) from public;
grant execute on function public.count_import_event(text, text, text, integer, text, text, text) to anon, authenticated;

create or replace view private.import_funnel with (security_invoker = true) as
select date_trunc('week', day)::date as week,
  coalesce(sum(n) filter (where event = 'import_started'), 0) as started,
  coalesce(sum(n) filter (where event = 'import_preview_shown'), 0) as previews,
  coalesce(sum(n) filter (where event = 'import_completed'), 0) as completed,
  round(coalesce(sum(n) filter (where event = 'import_completed'), 0)::numeric / nullif(sum(n) filter (where event = 'import_preview_shown'), 0), 4) as completion_rate,
  coalesce(sum(n) filter (where event = 'import_failed'), 0) as failed,
  coalesce(sum(n) filter (where event = 'import_completed' and source = 'ics'), 0) as completed_ics,
  coalesce(sum(n) filter (where event = 'import_completed' and source = 'csv'), 0) as completed_csv,
  coalesce(sum(n) filter (where event = 'import_deleted'), 0) as deleted,
  coalesce(sum(n) filter (where event = 'ics_exported'), 0) as ics_exported
from public.import_counts
group by 1;
revoke all on private.import_funnel from public, anon, authenticated;
