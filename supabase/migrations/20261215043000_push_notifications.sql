-- WCW-059 / WCW-D66: push notifications and reminders (Web Push).
--
-- What this adds (additive only):
--   public.push_subscriptions   one row per device that said yes; written only through
--                               push_subscribe()/push_unsubscribe(), read/deleted by its owner
--   public.notification_prefs   per-person choices (types, quiet hours, digest time, time zone)
--   private.push_queue          what is waiting to be sent; filled by triggers (things people
--                               do) and by private.push_scan() (things that become due)
--   private.push_state          per-person daily counter and last digest day
--   private.user_has_pro(uid)   true when any space the person is in is Pro
--   private.push_*()            used only by the push-send Edge Function (service_role)
--   pg_cron job                 calls push-send every 5 minutes (where pg_cron/pg_net exist)
--
-- Rules (WCW-D66): free = plan reminders, new polls / polls closing without your vote,
-- Who's in answers, each can be switched off; fixed quiet night 22:00-08:00; at most
-- 5 a day. Pro = also to-dos (assigned, due today), groceries nudge, free-together
-- match, own quiet hours and daily round-up time. The sender applies these, so a
-- non-Pro row with Pro values simply has no effect.
--
-- Privacy: only people who turned alerts on get queue rows. Private to-dos (T-036's
-- tasks.is_private) are never queued for anyone but their creator, and never with
-- place or notes. Nothing is queued for the person who made the change.
-- VAPID keys and the cron secret live in Supabase Vault, never in the repo.

-- ---------------------------------------------------------------- devices
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  failures int not null default 0
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
create policy "own devices: read" on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own devices: remove" on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Only the browsers' real push services, so the sender never posts anywhere else.
create or replace function private.push_endpoint_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.apple\.com)/';
$$;

-- ---------------------------------------------------------------- choices
create table public.notification_prefs (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  plans boolean not null default true,
  polls boolean not null default true,
  whos_in boolean not null default true,
  tasks boolean not null default true,
  groceries boolean not null default false,
  together boolean not null default true,
  quiet_from time not null default '22:00',
  quiet_to time not null default '08:00',
  digest_at time not null default '18:00',
  tz text not null default 'Europe/Prague' check (char_length(tz) between 1 and 64),
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
revoke all on public.notification_prefs from public, anon, authenticated;
grant select, insert, update on public.notification_prefs to authenticated;
create policy "own choices: read" on public.notification_prefs for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own choices: add" on public.notification_prefs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own choices: edit" on public.notification_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function private.notification_prefs_check() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- An unknown time zone name raises here, so the sender can always use it.
  perform now() at time zone new.tz;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function private.notification_prefs_check() from public, anon, authenticated;
create trigger notification_prefs_check before insert or update on public.notification_prefs
  for each row execute function private.notification_prefs_check();

-- Saves this device and its time zone. A device that switches accounts moves with it.
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_tz text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.push_endpoint_ok(p_endpoint) then raise exception 'Unknown push service' using errcode = 'P0001'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now(), failures = 0;
  -- At most 10 devices per person: the longest-unseen ones go.
  delete from public.push_subscriptions s
   where s.user_id = uid
     and s.id not in (select x.id from public.push_subscriptions x where x.user_id = uid order by x.seen_at desc limit 10);
  insert into public.notification_prefs (user_id, tz)
  values (uid, coalesce(nullif(p_tz, ''), 'Europe/Prague'))
  on conflict (user_id) do update set tz = coalesce(nullif(p_tz, ''), public.notification_prefs.tz);
exception when invalid_parameter_value then
  -- unknown time zone from an old browser: keep the device, keep the saved zone
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now(), failures = 0;
  insert into public.notification_prefs (user_id) values (uid) on conflict (user_id) do nothing;
end $$;
revoke execute on function public.push_subscribe(text, text, text, text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text) to authenticated;

create or replace function public.push_unsubscribe(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid());
$$;
revoke execute on function public.push_unsubscribe(text) from public, anon;
grant execute on function public.push_unsubscribe(text) to authenticated;

-- The public half of the VAPID key pair (made by push-send on its first run).
create or replace function public.push_public_key() returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public' limit 1);
end $$;
revoke execute on function public.push_public_key() from public;
grant execute on function public.push_public_key() to anon, authenticated;

-- ---------------------------------------------------------------- Pro
create or replace function private.user_has_pro(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.space_members m
    where m.user_id = p_user and private.space_is_pro(m.space_id)
  );
$$;
revoke execute on function private.user_has_pro(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- queue
create table private.push_queue (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('plan_soon', 'poll_new', 'poll_closing', 'whos_in', 'task_assigned', 'task_due', 'groceries', 'together')),
  ref text not null,
  space_id uuid references public.spaces (id) on delete cascade,
  space_name text not null default '',
  subject text not null default '',
  detail text not null default '',
  at timestamptz,
  url text not null default '/app',
  due_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  outcome text,
  unique (user_id, kind, ref)
);
create index push_queue_pending_idx on private.push_queue (due_at) where done_at is null;
create index push_queue_user_idx on private.push_queue (user_id);
create index push_queue_space_idx on private.push_queue (space_id);
revoke all on private.push_queue from public, anon, authenticated;

create table private.push_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  day date,
  sent int not null default 0,
  digest_on date
);
revoke all on private.push_state from public, anon, authenticated;

-- People in a space who have at least one device with alerts on, minus one account.
create or replace function private.push_audience(p_space uuid, p_except uuid)
returns table (user_id uuid, member_id uuid)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.id from public.space_members m
  where m.space_id = p_space and m.user_id is not null
    and m.user_id is distinct from p_except
    and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id);
$$;
revoke execute on function private.push_audience(uuid, uuid) from public, anon, authenticated;

create or replace function private.push_enqueue(
  p_user uuid, p_kind text, p_ref text, p_space uuid, p_subject text, p_detail text,
  p_at timestamptz, p_url text, p_due timestamptz, p_expires timestamptz
) returns void language sql security definer set search_path = '' as $$
  insert into private.push_queue (user_id, kind, ref, space_id, space_name, subject, detail, at, url, due_at, expires_at)
  values (p_user, p_kind, p_ref, p_space,
          coalesce((select name from public.spaces where id = p_space), ''),
          left(coalesce(p_subject, ''), 120), left(coalesce(p_detail, ''), 120),
          p_at, p_url, coalesce(p_due, now()), p_expires)
  on conflict (user_id, kind, ref) do nothing;
$$;
revoke execute on function private.push_enqueue(uuid, text, text, uuid, text, text, timestamptz, text, timestamptz, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------- triggers (people's actions)
-- A queue problem must never block saving a plan, a poll or a to-do.

-- New poll: everyone else in the space who has alerts on.
create or replace function private.push_on_poll() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; actor uuid := coalesce((select auth.uid()), new.created_by);
begin
  if new.deleted_at is not null or new.confirmed_option_id is not null
     or (new.closes_on is not null and new.closes_on < current_date) then return new; end if;
  for r in select * from private.push_audience(new.space_id, actor) loop
    perform private.push_enqueue(r.user_id, 'poll_new', new.id::text, new.space_id, new.question, '', null,
      '/app/space?id=' || new.space_id || '&tab=polls', now(), coalesce(new.closes_on + 1, current_date + 7)::timestamptz);
  end loop;
  return new;
exception when others then return new;
end $$;
revoke execute on function private.push_on_poll() from public, anon, authenticated;
create trigger polls_push after insert on public.polls
  for each row execute function private.push_on_poll();

-- Who's in: the person who made the plan hears when someone else answers.
create or replace function private.push_on_response() returns trigger
language plpgsql security definer set search_path = '' as $$
declare e record; who text; actor uuid := coalesce((select auth.uid()), new.created_by);
begin
  if tg_op = 'UPDATE' and old.answer is not distinct from new.answer then return new; end if;
  select id, title, starts_at, created_by, deleted_at into e from public.events where id = new.event_id;
  if e.id is null or e.deleted_at is not null or e.starts_at < now() or e.created_by is null
     or e.created_by = actor then return new; end if;
  if not exists (select 1 from public.push_subscriptions s where s.user_id = e.created_by) then return new; end if;
  select display_name into who from public.space_members where id = new.member_id;
  perform private.push_enqueue(e.created_by, 'whos_in', new.event_id || ':' || new.member_id || ':' || new.answer,
    new.space_id, e.title,
    coalesce(who, 'Someone') || case new.answer when 'going' then ' is going' when 'maybe' then ' is a maybe' else ' can’t make it' end,
    e.starts_at, '/app/calendar', now(), e.starts_at);
  return new;
exception when others then return new;
end $$;
revoke execute on function private.push_on_response() from public, anon, authenticated;
create trigger event_responses_push after insert or update on public.event_responses
  for each row execute function private.push_on_response();

-- To-do given to someone: only that person, never for a private to-do of someone
-- else, never to the person who gave it. Columns from T-036 are read by name from
-- the row so this works before and after that migration.
create or replace function private.push_on_task() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new); target uuid; actor uuid := coalesce((select auth.uid()), new.created_by);
begin
  if new.assignee_id is null or new.done or new.deleted_at is not null then return new; end if;
  if tg_op = 'UPDATE' and old.assignee_id is not distinct from new.assignee_id then return new; end if;
  select user_id into target from public.space_members where id = new.assignee_id;
  if target is null or target = actor then return new; end if;
  if coalesce((j ->> 'is_private')::boolean, false) and target is distinct from new.created_by then return new; end if;
  if not exists (select 1 from public.push_subscriptions s where s.user_id = target) then return new; end if;
  perform private.push_enqueue(target, 'task_assigned', new.id || ':' || new.assignee_id, new.space_id, new.title, '',
    case when new.due_on is null then null
         else (new.due_on + coalesce((j ->> 'due_time')::time, '09:00'::time))::timestamp at time zone
              coalesce((select tz from public.notification_prefs where user_id = target), 'Europe/Prague') end,
    '/app/space?id=' || new.space_id || '&tab=tasks', now(), now() + interval '2 days');
  return new;
exception when others then return new;
end $$;
revoke execute on function private.push_on_task() from public, anon, authenticated;
create trigger tasks_push after insert or update of assignee_id on public.tasks
  for each row execute function private.push_on_task();

-- ---------------------------------------------------------------- scan (things that become due)
create or replace function private.push_scan() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Plan in about an hour, for everyone in the space except people who said they can't.
  perform private.push_enqueue(a.user_id, 'plan_soon', e.id::text, e.space_id, e.title, '', e.starts_at,
          '/app/calendar', e.starts_at - interval '60 minutes', e.starts_at)
     from public.events e
     cross join lateral private.push_audience(e.space_id, null) a
    where e.deleted_at is null and not e.all_day
      and e.starts_at > now() and e.starts_at <= now() + interval '65 minutes'
      and not exists (select 1 from public.event_responses r where r.event_id = e.id and r.member_id = a.member_id and r.answer = 'no');

  -- Poll closing today or tomorrow and you haven't voted.
  perform private.push_enqueue(a.user_id, 'poll_closing', p.id::text, p.space_id, p.question,
          case when p.closes_on <= (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date then 'today' else 'tomorrow' end,
          null, '/app/space?id=' || p.space_id || '&tab=polls', now(), (p.closes_on + 1)::timestamptz)
     from public.polls p
     cross join lateral private.push_audience(p.space_id, null) a
     left join public.notification_prefs np on np.user_id = a.user_id
    where p.deleted_at is null and p.confirmed_option_id is null and p.closes_on is not null
      and p.closes_on between (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date
                          and (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date + 1
      and not exists (select 1 from public.poll_votes v join public.poll_options o on o.id = v.option_id
                       where o.poll_id = p.id and v.member_id = a.member_id);

  -- Pro: your to-dos due today (round-up). Private ones only for their creator.
  perform private.push_enqueue(m.user_id, 'task_due', t.id || ':' || t.due_on, t.space_id, t.title, '',
          case when (to_jsonb(t) ->> 'due_time') is null then null
               else (t.due_on + (to_jsonb(t) ->> 'due_time')::time)::timestamp at time zone coalesce(np.tz, 'Europe/Prague') end,
          '/app/space?id=' || t.space_id || '&tab=tasks', now(), (t.due_on + 1)::timestamptz)
     from public.tasks t
     join public.space_members m on m.id = t.assignee_id and m.user_id is not null
     left join public.notification_prefs np on np.user_id = m.user_id
    where t.deleted_at is null and not t.done and t.due_on is not null
      and t.due_on = (now() at time zone coalesce(np.tz, 'Europe/Prague'))::date
      and (not coalesce((to_jsonb(t) ->> 'is_private')::boolean, false) or t.created_by = m.user_id)
      and exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
      and private.user_has_pro(m.user_id);

  -- Pro: a nudge once a week when a shared list has 3 or more things on it.
  perform private.push_enqueue(a.user_id, 'groceries', g.space_id || ':' || to_char(now(), 'IYYY-IW'), g.space_id, '', g.n::text,
          null, '/app/space?id=' || g.space_id || '&tab=shopping', now(), now() + interval '2 days')
     from (select space_id, count(*) as n from public.shopping_items
            where deleted_at is null and not done group by space_id having count(*) >= 3) g
     join public.spaces sp on sp.id = g.space_id and sp.kind <> 'personal' and sp.archived_at is null
     cross join lateral private.push_audience(g.space_id, null) a
    where private.user_has_pro(a.user_id);

  -- Pro: everyone who shares free time in a space is free for 2+ hours in the next week.
  perform private.push_enqueue(a.user_id, 'together', f.space_id || ':' || to_char(now(), 'IYYY-IW'), f.space_id, '', '',
          f.starts_at, '/app/find-time', now(), f.starts_at)
     from (
       select distinct on (c.space_id) c.space_id, c.starts_at
         from public.availability c
         join public.spaces sp on sp.id = c.space_id and sp.kind <> 'personal' and sp.archived_at is null
        where c.deleted_at is null and c.status = 'free'
          and c.starts_at > now() + interval '12 hours' and c.starts_at < now() + interval '7 days'
          and (select count(distinct m.id) from public.space_members m where m.space_id = c.space_id) >= 2
          and not exists (
            select 1 from public.space_members m
             where m.space_id = c.space_id
               and not exists (select 1 from public.availability x
                                where x.space_id = c.space_id and x.member_id = m.id and x.deleted_at is null
                                  and x.status = 'free' and x.starts_at <= c.starts_at
                                  and x.ends_at >= c.starts_at + interval '2 hours'))
        order by c.space_id, c.starts_at
     ) f
     cross join lateral private.push_audience(f.space_id, null) a
    where private.user_has_pro(a.user_id);

  -- Housekeeping: finished rows go after 30 days.
  delete from private.push_queue where done_at is not null and done_at < now() - interval '30 days';
end $$;
revoke execute on function private.push_scan() from public, anon, authenticated;

-- ---------------------------------------------------------------- sender API (service_role only)
-- Everything due, with what the sender needs to decide per person.
create or replace function private.push_due(p_limit int default 1000)
returns table (
  id bigint, user_id uuid, kind text, space_name text, subject text, detail text, at timestamptz, url text,
  due_at timestamptz, expires_at timestamptz, pro boolean, prefs jsonb, day date, sent int, digest_on date
) language sql stable security definer set search_path = '' as $$
  select q.id, q.user_id, q.kind, q.space_name, q.subject, q.detail, q.at, q.url, q.due_at, q.expires_at,
         private.user_has_pro(q.user_id),
         coalesce(to_jsonb(np) - 'user_id' - 'updated_at', '{}'::jsonb),
         st.day, coalesce(st.sent, 0), st.digest_on
    from private.push_queue q
    left join public.notification_prefs np on np.user_id = q.user_id
    left join private.push_state st on st.user_id = q.user_id
   where q.done_at is null and q.due_at <= now()
   order by q.user_id, q.due_at
   limit p_limit;
$$;

create or replace function private.push_devices(p_user uuid)
returns table (id uuid, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.endpoint, s.p256dh, s.auth from public.push_subscriptions s
   where s.user_id = p_user and private.push_endpoint_ok(s.endpoint);
$$;

create or replace function private.push_finish(p_ids bigint[], p_outcome text) returns void
language sql security definer set search_path = '' as $$
  update private.push_queue set done_at = now(), outcome = left(p_outcome, 40) where id = any (p_ids) and done_at is null;
$$;

create or replace function private.push_count(p_user uuid, p_day date, p_digest boolean) returns void
language sql security definer set search_path = '' as $$
  insert into private.push_state (user_id, day, sent, digest_on)
  values (p_user, p_day, 1, case when p_digest then p_day end)
  on conflict (user_id) do update
    set sent = case when private.push_state.day = p_day then private.push_state.sent + 1 else 1 end,
        day = p_day,
        digest_on = case when p_digest then p_day else private.push_state.digest_on end;
$$;

-- 404/410 from the push service = the device said goodbye; other failures count up.
create or replace function private.push_device_result(p_id uuid, p_gone boolean, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_gone then delete from public.push_subscriptions where id = p_id;
  elsif p_ok then update public.push_subscriptions set failures = 0, seen_at = now() where id = p_id;
  else
    update public.push_subscriptions set failures = failures + 1 where id = p_id;
    delete from public.push_subscriptions where id = p_id and failures >= 20;
  end if;
end $$;

-- VAPID keys and the cron secret: read and created in Vault by the sender.
create or replace function private.push_secret(p_name text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name not in ('push_vapid_public', 'push_vapid_private', 'push_cron_secret') then return null; end if;
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1);
end $$;

create or replace function private.push_save_keys(p_public text, p_private text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if to_regclass('vault.secrets') is null then return false; end if;
  -- First writer wins: two runs at once must not end up with two different keys.
  perform pg_advisory_xact_lock(hashtext('push_vapid'));
  if exists (select 1 from vault.secrets where name = 'push_vapid_private') then return false; end if;
  perform vault.create_secret(p_private, 'push_vapid_private', 'WeCanWhen Web Push VAPID private key');
  perform vault.create_secret(p_public, 'push_vapid_public', 'WeCanWhen Web Push VAPID public key');
  return true;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'private.push_due(int)', 'private.push_devices(uuid)', 'private.push_finish(bigint[], text)',
    'private.push_count(uuid, date, boolean)', 'private.push_device_result(uuid, boolean, boolean)',
    'private.push_secret(text)', 'private.push_save_keys(text, text)', 'private.push_scan()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant usage on schema private to service_role;

-- ---------------------------------------------------------------- schedule
-- Every 5 minutes pg_cron asks push-send to work. The function URL and a random
-- secret live in Vault (push_send_url is set when the function is deployed).
do $$
begin
  if to_regclass('vault.secrets') is not null then
    if not exists (select 1 from vault.secrets where name = 'push_cron_secret') then
      perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_cron_secret', 'Bearer token pg_cron sends to push-send');
    end if;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and to_regclass('vault.decrypted_secrets') is not null then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('wcw-push-send', '*/5 * * * *', $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'push_send_url'),
        headers := jsonb_build_object('content-type', 'application/json', 'authorization',
                     'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')),
        body := '{}'::jsonb,
        timeout_milliseconds := 25000)
      where exists (select 1 from vault.decrypted_secrets where name = 'push_send_url')
    $job$);
  end if;
end $$;
