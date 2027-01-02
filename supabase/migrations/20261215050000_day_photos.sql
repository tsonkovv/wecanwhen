-- WCW-064 / WCW-D69: photo of the day. One photo per person per shared space per
-- day, one-tap hearts, no comments. Files live in the private Storage bucket
-- `day-photos` at `<space_id>/<photo_id>.jpg`; only members of that space can
-- read them, and only while the photo row is visible to them.
--
-- Rules:
--  - only a member with an account posts, as themselves, in a shared (not
--    personal) space that isn't archived; one per (space, person, day);
--  - photos expire 30 days after posting: hidden at once, rows and files purged
--    by the daily `photo-sweep` Edge Function (Storage API; SQL may not delete files);
--  - the poster deletes any time, space owner/admins remove any photo;
--  - a report hides the photo for the reporter; 2 reports hide it for everyone
--    until the founder reviews (private.day_photo_reports_open);
--  - new photos stop once the bucket holds 800 MB (Supabase Free has 1 GB);
--  - account deletion removes the person's photos and hearts (cascade); their
--    files are removed by the app first and by the sweep in any case.
-- Additive only.

-- ---------------------------------------------------------------- tables
create table public.day_photos (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  member_id uuid not null,
  posted_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  caption text check (char_length(caption) <= 80),
  width int check (width between 1 and 4096),
  height int check (height between 1 and 4096),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  hidden_at timestamptz,
  unique (space_id, member_id, day),
  unique (id, space_id),
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index day_photos_space_day_idx on public.day_photos (space_id, day desc);
create index day_photos_posted_by_idx on public.day_photos (posted_by);
create index day_photos_member_idx on public.day_photos (member_id, space_id);
create index day_photos_expires_idx on public.day_photos (expires_at);

create table public.day_photo_hearts (
  photo_id uuid not null,
  space_id uuid not null,
  member_id uuid not null,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo_id, member_id),
  foreign key (photo_id, space_id) references public.day_photos (id, space_id) on delete cascade,
  foreign key (member_id, space_id) references public.space_members (id, space_id) on delete cascade
);
create index day_photo_hearts_space_idx on public.day_photo_hearts (space_id);
create index day_photo_hearts_member_idx on public.day_photo_hearts (member_id, space_id);
create index day_photo_hearts_created_by_idx on public.day_photo_hearts (created_by);

create table public.day_photo_reports (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null,
  space_id uuid not null,
  reporter uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason text not null check (reason in ('unwanted', 'offensive', 'illegal', 'other')),
  created_at timestamptz not null default now(),
  unique (photo_id, reporter),
  foreign key (photo_id, space_id) references public.day_photos (id, space_id) on delete cascade
);
create index day_photo_reports_space_idx on public.day_photo_reports (space_id);
create index day_photo_reports_reporter_idx on public.day_photo_reports (reporter);

alter table public.day_photos enable row level security;
alter table public.day_photo_hearts enable row level security;
alter table public.day_photo_reports enable row level security;
revoke all on public.day_photos, public.day_photo_hearts, public.day_photo_reports from anon;
-- No edits: a photo is posted or deleted. Hidden/expiry columns are set by the server.
revoke update on public.day_photos, public.day_photo_hearts, public.day_photo_reports from authenticated;

-- ---------------------------------------------------------------- helpers
-- The caller's own member row in that space (never a named person or someone else).
create or replace function private.is_me(p_member uuid, p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.space_members m
    where m.id = p_member and m.space_id = p_space and m.user_id = (select auth.uid())
  );
$$;

-- Visible to the caller: a member, not expired, not hidden, not reported by them.
create or replace function private.photo_visible(p_photo uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.day_photos p
    where p.id = p_photo
      and p.expires_at > now() and p.hidden_at is null
      and private.is_member(p.space_id)
      and not exists (select 1 from public.day_photo_reports r where r.photo_id = p.id and r.reporter = (select auth.uid()))
  );
$$;

revoke execute on function private.is_me(uuid, uuid), private.photo_visible(uuid) from public, anon;
grant execute on function private.is_me(uuid, uuid), private.photo_visible(uuid) to authenticated;

-- ---------------------------------------------------------------- policies
create policy "members see live photos" on public.day_photos for select to authenticated
  using (private.photo_visible(id));
-- the poster always sees their own (also once hidden), e.g. for the account export
create policy "posters see their own" on public.day_photos for select to authenticated
  using (posted_by = (select auth.uid()));
create policy "post as yourself" on public.day_photos for insert to authenticated
  with check (
    private.is_me(member_id, space_id)
    and posted_by = (select auth.uid())
    and private.space_writable(space_id)
    and exists (select 1 from public.spaces s where s.id = space_id and s.kind <> 'personal')
    and day between current_date - 1 and current_date + 1 -- the poster's local date, any time zone
  );
create policy "poster or admin removes" on public.day_photos for delete to authenticated
  using (posted_by = (select auth.uid()) or private.is_admin(space_id));

create policy "members see hearts" on public.day_photo_hearts for select to authenticated
  using (private.is_member(space_id));
create policy "heart as yourself" on public.day_photo_hearts for insert to authenticated
  with check (private.is_me(member_id, space_id) and created_by = (select auth.uid()) and private.photo_visible(photo_id));
create policy "take your heart back" on public.day_photo_hearts for delete to authenticated
  using (created_by = (select auth.uid()));

create policy "report what you can see" on public.day_photo_reports for insert to authenticated
  with check (reporter = (select auth.uid()) and private.photo_visible(photo_id)
              and exists (select 1 from public.day_photos p where p.id = photo_id and p.space_id = day_photo_reports.space_id and p.posted_by <> (select auth.uid())));
create policy "see your own reports" on public.day_photo_reports for select to authenticated
  using (reporter = (select auth.uid()));

-- ---------------------------------------------------------------- triggers
-- Server-set fields: who posted, when it expires, whether it is hidden.
create or replace function private.day_photo_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
declare used bigint;
begin
  new.posted_by := coalesce((select auth.uid()), new.posted_by);
  new.created_at := now();
  new.expires_at := now() + interval '30 days';
  new.hidden_at := null;
  -- stay inside Supabase Free storage (1 GB): stop new photos at 800 MB
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into used
  from storage.objects o where o.bucket_id = 'day-photos';
  if used > 800 * 1024 * 1024 then
    raise exception 'Photos are paused for today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function private.day_photo_defaults() from public, anon, authenticated;
create trigger day_photos_defaults before insert on public.day_photos
  for each row execute function private.day_photo_defaults();

create or replace function private.day_photo_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'day_photo_reports' then
    new.reporter := coalesce((select auth.uid()), new.reporter);
  else
    new.created_by := coalesce((select auth.uid()), new.created_by);
  end if;
  new.created_at := now();
  return new;
end $$;
revoke execute on function private.day_photo_stamp() from public, anon, authenticated;
create trigger day_photo_hearts_stamp before insert on public.day_photo_hearts
  for each row execute function private.day_photo_stamp();
create trigger day_photo_reports_stamp before insert on public.day_photo_reports
  for each row execute function private.day_photo_stamp();

-- Rows never move between spaces (same guard as every content table, harden_rls).
create trigger day_photos_pin_space before update of space_id on public.day_photos
  for each row execute function private.pin_space_id();
create trigger day_photo_hearts_pin_space before update of space_id on public.day_photo_hearts
  for each row execute function private.pin_space_id();
create trigger day_photo_reports_pin_space before update of space_id on public.day_photo_reports
  for each row execute function private.pin_space_id();

-- Two people reporting the same photo hide it for everyone until reviewed.
create or replace function private.day_photo_reported() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.day_photo_reports r where r.photo_id = new.photo_id) >= 2 then
    update public.day_photos set hidden_at = coalesce(hidden_at, now()) where id = new.photo_id;
  end if;
  return new;
end $$;
revoke execute on function private.day_photo_reported() from public, anon, authenticated;
create trigger day_photo_reports_hide after insert on public.day_photo_reports
  for each row execute function private.day_photo_reported();

-- Founder review queue (not exposed to the Data API).
create or replace view private.day_photo_reports_open with (security_invoker = true) as
  select p.id as photo_id, p.space_id, p.space_id::text || '/' || p.id::text || '.jpg' as file,
         p.day, p.hidden_at, count(r.*) as reports, array_agg(distinct r.reason) as reasons, max(r.created_at) as last_report
  from public.day_photos p join public.day_photo_reports r on r.photo_id = p.id
  group by p.id;
revoke all on private.day_photo_reports_open from public, anon, authenticated;

-- Devices refresh when someone posts or hearts (postgres_changes honours RLS).
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['day_photos', 'day_photo_hearts'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('day-photos', 'day-photos', false, 524288, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 524288, allowed_mime_types = array['image/jpeg'];

-- `<space_id>/<photo_id>.jpg` -> photo id, or null for any other name.
create or replace function private.photo_id_of(p_name text) returns uuid
language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    then split_part(split_part(p_name, '/', 2), '.', 1)::uuid end;
$$;

-- Upload only the file of your own new photo row, at its exact path.
create or replace function private.photo_upload_ok(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.day_photos p
    where p.id = private.photo_id_of(p_name)
      and p_name = p.space_id::text || '/' || p.id::text || '.jpg'
      and p.posted_by = (select auth.uid())
      and p.expires_at > now()
  );
$$;

-- Read a file: its photo is visible to you, or it is your own.
create or replace function private.photo_file_readable(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.day_photos p
    where p.id = private.photo_id_of(p_name)
      and p_name = p.space_id::text || '/' || p.id::text || '.jpg'
      and (p.posted_by = (select auth.uid()) or private.photo_visible(p.id))
  );
$$;
revoke execute on function private.photo_id_of(text), private.photo_upload_ok(text), private.photo_file_readable(text) from public, anon;
grant execute on function private.photo_id_of(text), private.photo_upload_ok(text), private.photo_file_readable(text) to authenticated;

create policy "day photos: members read" on storage.objects for select to authenticated
  using (bucket_id = 'day-photos' and private.photo_file_readable(name));
create policy "day photos: upload your own" on storage.objects for insert to authenticated
  with check (bucket_id = 'day-photos' and private.photo_upload_ok(name));
create policy "day photos: delete your own" on storage.objects for delete to authenticated
  using (bucket_id = 'day-photos' and owner_id = (select auth.uid())::text);

-- ---------------------------------------------------------------- export
-- Everything about the caller's own photos, also hidden ones (the files are
-- added by the app, see src/lib/cloud/dayPhotos.ts). Kept apart from
-- export_my_data() so parallel changes to that function can't drop it.
create or replace function public.export_my_photos()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  return jsonb_build_object(
    'day_photos', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]') from public.day_photos x where x.posted_by = auth.uid()),
    'day_photo_hearts', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.day_photo_hearts x where x.created_by = auth.uid()),
    'day_photo_reports', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from public.day_photo_reports x where x.reporter = auth.uid())
  );
end $$;
revoke execute on function public.export_my_photos() from public, anon;
grant execute on function public.export_my_photos() to authenticated;

-- ---------------------------------------------------------------- purge
-- Called only by the photo-sweep Edge Function (service role): drops expired
-- rows, then returns up to 1000 files that no longer have a row, for the
-- function to delete through the Storage API.
create or replace function public.photo_sweep() returns text[]
language plpgsql security definer set search_path = '' as $$
declare names text[];
begin
  delete from public.day_photos where expires_at <= now();
  select coalesce(array_agg(o.name), '{}') into names from (
    select o.name from storage.objects o
    where o.bucket_id = 'day-photos'
      and not exists (select 1 from public.day_photos p
                      where p.id = private.photo_id_of(o.name)
                        and o.name = p.space_id::text || '/' || p.id::text || '.jpg')
      and o.created_at < now() - interval '1 hour' -- leave uploads in progress alone
    limit 1000
  ) o;
  return names;
end $$;
revoke execute on function public.photo_sweep() from public, anon, authenticated;
grant execute on function public.photo_sweep() to service_role;

-- Daily run at 03:15 UTC. URL and token live in Vault (set outside the repo:
-- names photo_sweep_url and photo_sweep_token); without them the job does nothing.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
    perform cron.unschedule('photo-sweep') where exists (select 1 from cron.job where jobname = 'photo-sweep');
    perform cron.schedule('photo-sweep', '15 3 * * *', $job$
      select net.http_post(
        url := u.decrypted_secret,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-token', t.decrypted_secret),
        body := '{}'::jsonb)
      from vault.decrypted_secrets u, vault.decrypted_secrets t
      where u.name = 'photo_sweep_url' and t.name = 'photo_sweep_token';
    $job$);
  end if;
end $$;
