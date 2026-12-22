-- WCW-208: a daily row cap on the two anonymous counters that split their numbers.
--
-- count_funnel_segment and count_import_event can be called by anyone with the public key.
-- They add to an existing row when they can, but a new combination makes a new row, and the
-- campaign tag is free text: one script could write a new row per call until the database is
-- full (200,000 made-up tags = 33 MB in 18 s on a local Postgres). Now:
--   - a combination already counted today still counts, always;
--   - past 40 different campaign tags in a day, a new tag is counted as 'other';
--   - past 2,000 rows in a day, new combinations are not counted.
-- Real days are far below this. No IP, user or device is looked at or stored, so nothing about
-- privacy changes. Two calls at the same moment may go a row or two over; that is fine.
-- Same names, arguments, grants and error codes as before; no table changes.

create or replace function public.count_funnel_segment(p_step text, p_lang text, p_device text, p_channel text, p_medium text, p_campaign text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'utc')::date;
  tag text := p_campaign;
begin
  if tag <> 'none' and tag !~ '^[a-z0-9][a-z0-9_-]{0,31}$' then
    raise exception 'unknown segment' using errcode = '22023';
  end if;
  update public.funnel_segments set n = n + 1
   where day = today and step = p_step and lang = p_lang and device = p_device
     and channel = p_channel and medium = p_medium and campaign = tag;
  if found then return; end if;

  -- A new combination: check the day's caps first.
  if (select count(*) from public.funnel_segments where day = today) >= 2000 then return; end if;
  if tag not in ('none', 'other')
     and not exists (select 1 from public.funnel_segments where day = today and campaign = tag)
     and (select count(distinct campaign) from public.funnel_segments
           where day = today and campaign not in ('none', 'other')) >= 40 then
    tag := 'other';
  end if;

  -- The table's checks reject anything outside the lists; say so in one error code.
  begin
    insert into public.funnel_segments as c (day, step, lang, device, channel, medium, campaign, n)
    values (today, p_step, p_lang, p_device, p_channel, p_medium, tag, 1)
    on conflict (day, step, lang, device, channel, medium, campaign) do update set n = c.n + 1;
  exception when check_violation or not_null_violation then
    raise exception 'unknown segment' using errcode = '22023';
  end;
end $$;
revoke execute on function public.count_funnel_segment(text, text, text, text, text, text) from public;
grant execute on function public.count_funnel_segment(text, text, text, text, text, text) to anon, authenticated;

create or replace function public.count_import_event(p_event text, p_source text, p_bucket text, p_weeks integer, p_reason text, p_lang text, p_device text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'utc')::date;
begin
  update public.import_counts set n = n + 1
   where day = today and event = p_event and source = p_source and bucket = p_bucket
     and weeks = p_weeks and reason = p_reason and lang = p_lang and device = p_device;
  if found then return; end if;

  if (select count(*) from public.import_counts where day = today) >= 2000 then return; end if;
  begin
    insert into public.import_counts as c (day, event, source, bucket, weeks, reason, lang, device, n)
    values (today, p_event, p_source, p_bucket, p_weeks, p_reason, p_lang, p_device, 1)
    on conflict (day, event, source, bucket, weeks, reason, lang, device) do update set n = c.n + 1;
  exception when check_violation or not_null_violation then
    raise exception 'unknown import count' using errcode = '22023';
  end;
end $$;
revoke execute on function public.count_import_event(text, text, text, integer, text, text, text) from public;
grant execute on function public.count_import_event(text, text, text, integer, text, text, text) to anon, authenticated;
