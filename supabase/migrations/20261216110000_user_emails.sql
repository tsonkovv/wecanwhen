-- WCW-125 / WCW-D87: branded user emails (welcome, trial ending, Pro is on),
-- sent by the email-send Edge Function through the founder's Hostinger
-- mailbox. OFF by default: nothing is queued until the founder runs
--   update private.email_settings set enabled = true;
-- and only people and purchases from that moment on get emails (nobody who
-- signed up earlier gets a surprise welcome).
--
--   private.email_settings   one row: the switch
--   private.email_log        one row per (person, kind, thing): the queue and
--                            the "already sent" guard. No addresses, no
--                            content: the address is read from auth.users at
--                            send time. Rows go after 30 days and with the account.
--   private.email_scan()     queues what is due
--   private.email_due(n)     claims queued rows for the sender
--   private.email_finish()   records the outcome
--   pg_cron job              calls email-send every 10 minutes (where pg_cron/pg_net exist)
--
-- The Hostinger token lives in the Edge Function secret HOSTINGER_MAIL_TOKEN;
-- the cron secret and function URL live in Supabase Vault. Never in the repo.

-- ---------------------------------------------------------------- switch
create table private.email_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  enabled_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into private.email_settings (id) values (true);
alter table private.email_settings enable row level security;
revoke all on private.email_settings from public, anon, authenticated;

create or replace function private.email_settings_stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.enabled and not old.enabled then new.enabled_at := now(); end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function private.email_settings_stamp() from public, anon, authenticated;
create trigger email_settings_stamp before update on private.email_settings
  for each row execute function private.email_settings_stamp();

-- ---------------------------------------------------------------- queue + log
create table private.email_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('welcome', 'trial_ending', 'pro_on')),
  -- what it is about: '' (welcome), the space (trial_ending), the subscription
  -- or lifetime checkout (pro_on). One email per (person, kind, ref), ever.
  ref text not null default '',
  space_id uuid references public.spaces (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  tries int not null default 0,
  last_error text check (char_length(last_error) <= 200),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  unique (user_id, kind, ref)
);
create index email_log_queued_idx on private.email_log (status, created_at);
alter table private.email_log enable row level security;
revoke all on private.email_log from public, anon, authenticated;

-- ---------------------------------------------------------------- scan
create or replace function private.email_scan() returns int
language plpgsql security definer set search_path = '' as $$
declare
  s private.email_settings;
  c int;
  n int := 0;
begin
  select * into s from private.email_settings where id;
  if not coalesce(s.enabled, false) or s.enabled_at is null then return 0; end if;

  -- A run that died mid-send gives its rows back after 30 minutes.
  update private.email_log set status = 'queued'
  where status = 'sending' and claimed_at < now() - interval '30 minutes';

  -- Welcome: accounts created since the switch, once the code proved the address.
  insert into private.email_log (user_id, kind, ref)
  select u.id, 'welcome', '' from auth.users u
  where u.created_at >= s.enabled_at and u.created_at > now() - interval '2 days'
    and u.email is not null and u.email_confirmed_at is not null
  on conflict do nothing;
  get diagnostics c = row_count; n := n + c;

  -- Trial ending: the person who started a space's free trial, about 3 days
  -- before it ends, while they are still in the space and nobody bought Pro.
  insert into private.email_log (user_id, kind, ref, space_id)
  select t.started_by, 'trial_ending', t.space_id::text, t.space_id from private.space_trials t
  where t.started_by is not null
    and t.ends_at > now() + interval '6 hours' and t.ends_at <= now() + interval '3 days'
    and exists (select 1 from public.space_members m where m.space_id = t.space_id and m.user_id = t.started_by)
    and not private.space_is_pro(t.space_id)
  on conflict do nothing;
  get diagnostics c = row_count; n := n + c;

  -- Pro is on: the person who paid, for subscriptions and lifetime passes bought
  -- since the switch.
  insert into private.email_log (user_id, kind, ref, space_id)
  select x.sponsor_id, 'pro_on', x.stripe_subscription_id, x.space_id from private.space_subscriptions x
  where x.sponsor_id is not null and x.space_id is not null and x.revoked_at is null
    and x.status in ('active', 'trialing')
    and x.created_at >= s.enabled_at and x.created_at > now() - interval '2 days'
  on conflict do nothing;
  get diagnostics c = row_count; n := n + c;

  insert into private.email_log (user_id, kind, ref, space_id)
  select l.sponsor_id, 'pro_on', l.stripe_checkout_session_id, l.space_id from private.space_lifetime_passes l
  where l.sponsor_id is not null and l.space_id is not null and l.revoked_at is null
    and l.created_at >= s.enabled_at and l.created_at > now() - interval '2 days'
  on conflict do nothing;
  get diagnostics c = row_count; n := n + c;

  -- Keep 30 days: enough to never send twice (every kind above looks back 3 days at most).
  delete from private.email_log where created_at < now() - interval '30 days';
  return n;
end $$;

-- ---------------------------------------------------------------- claim
create or replace function private.email_due(p_limit int)
returns table (id bigint, kind text, email text, name text, space_name text, ends_at timestamptz, lifetime boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  -- Drop what no longer makes sense: too old, the account has no address, the
  -- trial already ended or someone bought Pro meanwhile.
  update private.email_log l set status = 'skipped', last_error = 'no longer relevant'
  where l.status = 'queued' and (
    l.created_at < now() - interval '3 days'
    or not exists (select 1 from auth.users u where u.id = l.user_id and u.email is not null)
    or (l.kind = 'trial_ending' and (
      l.space_id is null or private.space_is_pro(l.space_id)
      or not exists (select 1 from private.space_trials t where t.space_id = l.space_id and t.ends_at > now())))
    or (l.kind = 'pro_on' and l.space_id is null));

  return query
  with claimed as (
    update private.email_log l set status = 'sending', tries = l.tries + 1, claimed_at = now()
    where l.id in (
      select q.id from private.email_log q where q.status = 'queued' and q.tries < 5
      order by q.created_at limit greatest(1, least(p_limit, 200))
      for update skip locked)
    returning l.id, l.kind, l.user_id, l.ref, l.space_id
  )
  select c.id, c.kind, u.email::text, coalesce(p.display_name, '')::text, sp.name::text,
         t.ends_at, (c.kind = 'pro_on' and c.ref like 'cs\_%')
  from claimed c
  join auth.users u on u.id = c.user_id
  left join public.profiles p on p.id = c.user_id
  left join public.spaces sp on sp.id = c.space_id
  left join private.space_trials t on c.kind = 'trial_ending' and t.space_id = c.space_id;
end $$;

-- ---------------------------------------------------------------- outcome
create or replace function private.email_finish(p_id bigint, p_ok boolean, p_retry boolean, p_error text)
returns void language sql security definer set search_path = '' as $$
  update private.email_log set
    status = case when p_ok then 'sent' when p_retry and tries < 5 then 'queued' else 'failed' end,
    sent_at = case when p_ok then now() else null end,
    last_error = case when p_ok then null else left(p_error, 200) end
  where id = p_id and status = 'sending';
$$;

-- The cron secret and the function URL, read by email-send and pg_cron only.
create or replace function private.email_secret(p_name text) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name not in ('email_cron_secret', 'email_send_url') then return null; end if;
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1);
end $$;

do $$
declare f text;
begin
  foreach f in array array['private.email_scan()', 'private.email_due(int)',
    'private.email_finish(bigint, boolean, boolean, text)', 'private.email_secret(text)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant usage on schema private to service_role;

-- ---------------------------------------------------------------- schedule
-- Every 10 minutes pg_cron asks email-send to work. It does nothing until
-- email_send_url is in Vault (set when the function is deployed) and the
-- switch above is on.
do $$
begin
  if to_regclass('vault.secrets') is not null then
    if not exists (select 1 from vault.secrets where name = 'email_cron_secret') then
      perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'email_cron_secret', 'Bearer token pg_cron sends to email-send');
    end if;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and to_regclass('vault.decrypted_secrets') is not null then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('wcw-email-send', '*/10 * * * *', $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'email_send_url'),
        headers := jsonb_build_object('content-type', 'application/json', 'authorization',
                     'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'email_cron_secret')),
        body := '{}'::jsonb,
        timeout_milliseconds := 25000)
      where exists (select 1 from vault.decrypted_secrets where name = 'email_send_url')
        and exists (select 1 from private.email_settings where enabled)
    $job$);
  end if;
end $$;
