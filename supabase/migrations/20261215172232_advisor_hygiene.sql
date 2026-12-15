-- WCW-096: database hygiene from the Supabase advisor (system audit 2026-12-15, finding 19).
-- Nothing here changes what anyone can read or write, and no data is touched.

-- 1. Three constant functions had no fixed search_path. They read no tables today;
--    fixing the path keeps them safe if someone later adds a lookup to one of them.
alter function private.free_cap_large() set search_path = '';
alter function private.free_cap_small() set search_path = '';
alter function private.pro_cap() set search_path = '';

-- 2. Four foreign keys had no index starting with their columns, so removing a photo,
--    a plan or an account had to scan the whole child table to find the rows to cascade.
create index if not exists day_photo_hearts_photo_space_idx on public.day_photo_hearts (photo_id, space_id);
create index if not exists day_photo_reports_photo_space_idx on public.day_photo_reports (photo_id, space_id);
create index if not exists event_responses_event_space_idx on public.event_responses (event_id, space_id);
create index if not exists space_trials_started_by_idx on private.space_trials (started_by);
