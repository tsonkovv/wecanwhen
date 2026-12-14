-- WeCanWhen billing v1 (WCW-010): Stripe Checkout / Billing / Customer Portal.
--
-- Model (PRODUCT-CONTRACT, WCW-D22): one sponsor pays for ONE shared space they
-- choose; every member of that space benefits. Free stays free.
--
-- Trust rules:
--   * Entitlement comes only from verified Stripe webhooks, re-read from the
--     Stripe API (stripe-webhook Edge Function). Never from a success URL or a
--     client flag.
--   * Billing tables live in the non-exposed `private` schema with RLS on and no
--     policies. Clients read status through space_billing_status() only.
--   * Webhook-facing functions are executable by service_role only.
--
-- The only Pro feature built today is the larger space (25 people instead of 8),
-- enforced here through private.member_cap(). Downgrades never remove people or
-- content: the cap only blocks NEW members and invites.

-- ---------------------------------------------------------------- tables
create table private.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique check (stripe_customer_id like 'cus\_%'),
  created_at timestamptz not null default now()
);

create table private.space_subscriptions (
  stripe_subscription_id text primary key check (stripe_subscription_id like 'sub\_%'),
  -- set null (not cascade) so billing history survives; deleting a Pro space is blocked below
  space_id uuid references public.spaces (id) on delete set null,
  sponsor_id uuid references auth.users (id) on delete set null,
  stripe_customer_id text not null,
  price_lookup_key text not null check (price_lookup_key in
    ('wcw_pro_monthly_eur', 'wcw_pro_annual_eur', 'wcw_pro_monthly_czk', 'wcw_pro_annual_czk')),
  billing_interval text not null check (billing_interval in ('month', 'year')),
  currency char(3) not null check (currency in ('EUR', 'CZK')),
  unit_amount_minor bigint not null check (unit_amount_minor > 0),
  status text not null check (status in
    ('incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'unpaid', 'canceled', 'paused')),
  cancel_at_period_end boolean not null default false,
  current_period_end timestamptz,
  trial_end timestamptz,
  ended_at timestamptz,
  past_due_since timestamptz,      -- start of the payment-failure grace window
  revoked_at timestamptz,          -- full refund: Pro off immediately
  revoke_reason text,
  stripe_created_at timestamptz not null,
  synced_at timestamptz not null,  -- when this snapshot was read from Stripe (ordering guard)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index space_subscriptions_space_idx on private.space_subscriptions (space_id);
create index space_subscriptions_sponsor_idx on private.space_subscriptions (sponsor_id);
create index space_subscriptions_customer_idx on private.space_subscriptions (stripe_customer_id);
create trigger space_subscriptions_updated_at before update on private.space_subscriptions
  for each row execute function private.set_updated_at();

-- every delivered webhook event, for de-duplication and audit (no card data)
create table private.stripe_events (
  id text primary key check (id like 'evt\_%'),
  type text not null,
  stripe_created_at timestamptz not null,
  received_at timestamptz not null default now(),
  attempts int not null default 1,
  processed_at timestamptz,
  outcome text,
  last_error text
);

alter table private.billing_customers enable row level security;
alter table private.space_subscriptions enable row level security;
alter table private.stripe_events enable row level security;
revoke all on private.billing_customers, private.space_subscriptions, private.stripe_events from public, anon, authenticated;

-- ---------------------------------------------------------------- entitlement
-- Grace after a failed renewal (WCW-D13 proposal: 7 days); Stripe keeps retrying meanwhile.
create or replace function private.subscription_entitles(s private.space_subscriptions) returns boolean
language sql stable set search_path = '' as $$
  select s.revoked_at is null and (
    s.status in ('active', 'trialing')
    or (s.status = 'past_due' and coalesce(s.past_due_since, now()) > now() - interval '7 days')
  );
$$;

create or replace function private.space_is_pro(p_space uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.space_subscriptions s
    where s.space_id = p_space and private.subscription_entitles(s)
  );
$$;
revoke execute on function private.space_is_pro(uuid) from public, anon;
revoke execute on function private.subscription_entitles(private.space_subscriptions) from public, anon;

-- Pro: 25 people per space; Free: 8 (WCW-D08). Personal spaces are never Pro.
create or replace function private.member_cap(p_space uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when private.space_is_pro(p_space) then 25 else 8 end;
$$;

-- same rules as before; the message no longer assumes Free
create or replace function private.enforce_member_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k public.space_kind; cap int;
begin
  select kind into k from public.spaces where id = new.space_id;
  if k = 'personal' and new.role <> 'owner' then
    raise exception 'A personal space is just for you' using errcode = 'P0001';
  end if;
  cap := private.member_cap(new.space_id);
  if private.seats_used(new.space_id) >= cap then
    raise exception 'This space is full (% people)', cap using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function public.create_invitation(p_space uuid, p_member uuid default null, p_hours int default 168)
returns text language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); tok text; k public.space_kind; cap int;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_admin(p_space) then raise exception 'Only space admins can invite' using errcode = '42501'; end if;
  select kind into k from public.spaces where id = p_space;
  if k = 'personal' then raise exception 'A personal space is just for you' using errcode = 'P0001'; end if;
  if p_member is not null then
    if not exists (select 1 from public.space_members where id = p_member and space_id = p_space and user_id is null) then
      raise exception 'That person already has an account in this space' using errcode = 'P0001';
    end if;
  else
    cap := private.member_cap(p_space);
    if private.seats_used(p_space) >= cap then
      raise exception 'This space is full (% people)', cap using errcode = 'P0001';
    end if;
  end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.invitations (space_id, member_id, token_hash, created_by, expires_at)
  values (p_space, p_member, extensions.digest(tok, 'sha256'), uid, now() + make_interval(hours => greatest(1, least(p_hours, 720))));
  return tok;
end $$;

-- A space with a live subscription cannot be deleted (it would keep billing).
create or replace function private.block_delete_of_pro_space() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.space_subscriptions s
             where s.space_id = old.id and s.status not in ('canceled', 'incomplete_expired')) then
    raise exception 'Cancel Pro for this space before deleting it' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger spaces_block_delete_pro before delete on public.spaces
  for each row execute function private.block_delete_of_pro_space();

-- ---------------------------------------------------------------- client-facing
-- Members see whether their space is Pro (they benefit); only the sponsor sees
-- plan, renewal and payment state. Non-members get nothing.
create or replace function public.space_billing_status(p_space uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s private.space_subscriptions; pro boolean;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  if not private.is_member(p_space) then raise exception 'Not allowed' using errcode = '42501'; end if;
  pro := private.space_is_pro(p_space);
  select * into s from private.space_subscriptions x
   where x.space_id = p_space and x.status not in ('canceled', 'incomplete_expired', 'incomplete')
   order by x.stripe_created_at desc limit 1;
  return jsonb_build_object(
    'space_id', p_space,
    'pro', pro,
    'member_cap', private.member_cap(p_space),
    'seats_used', private.seats_used(p_space),
    'is_sponsor', s.sponsor_id is not null and s.sponsor_id = uid,
    'subscription', case when s.sponsor_id = uid then jsonb_build_object(
      'status', s.status,
      'interval', s.billing_interval,
      'currency', s.currency,
      'unit_amount_minor', s.unit_amount_minor,
      'cancel_at_period_end', s.cancel_at_period_end,
      'current_period_end', s.current_period_end,
      'past_due_since', s.past_due_since,
      'revoked', s.revoked_at is not null
    ) end
  );
end $$;
revoke execute on function public.space_billing_status(uuid) from public, anon;
grant execute on function public.space_billing_status(uuid) to authenticated;

-- Called by billing-checkout WITH THE CALLER'S JWT, so auth.uid() is the
-- verified purchaser. Raises if they may not upgrade this space.
create or replace function public.billing_checkout_eligibility(p_space uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sp public.spaces; r public.member_role;
begin
  if uid is null then raise exception 'Sign in first' using errcode = '28000'; end if;
  select m.role into r from public.space_members m where m.space_id = p_space and m.user_id = uid;
  if r is null then raise exception 'Not allowed' using errcode = '42501'; end if; -- don't reveal the space exists
  if r not in ('owner', 'admin') then
    raise exception 'Only the owner or an admin of this space can upgrade it' using errcode = '42501';
  end if;
  select * into sp from public.spaces where id = p_space;
  if sp.kind = 'personal' then raise exception 'Pro is for shared spaces; your personal space stays free' using errcode = 'P0001'; end if;
  if sp.archived_at is not null then raise exception 'This space is archived' using errcode = 'P0001'; end if;
  if exists (select 1 from private.space_subscriptions s
             where s.space_id = p_space and s.status not in ('canceled', 'incomplete_expired', 'incomplete')) then
    raise exception 'This space already has Pro' using errcode = 'P0001';
  end if;
  -- launch scope: one sponsored Pro space per person (PRODUCT-CONTRACT)
  if exists (select 1 from private.space_subscriptions s
             where s.sponsor_id = uid and s.status not in ('canceled', 'incomplete_expired', 'incomplete')) then
    raise exception 'You already pay for Pro in another space' using errcode = 'P0001';
  end if;
  return jsonb_build_object('user_id', uid, 'space_id', sp.id, 'space_name', sp.name);
end $$;
revoke execute on function public.billing_checkout_eligibility(uuid) from public, anon;
grant execute on function public.billing_checkout_eligibility(uuid) to authenticated;

-- ---------------------------------------------------------------- service_role only
create or replace function public.billing_get_customer(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select stripe_customer_id from private.billing_customers where user_id = p_user;
$$;

-- race-safe: the first stored customer wins and is returned
create or replace function public.billing_link_customer(p_user uuid, p_customer text) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  insert into private.billing_customers (user_id, stripe_customer_id) values (p_user, p_customer)
  on conflict (user_id) do nothing;
  select stripe_customer_id into c from private.billing_customers where user_id = p_user;
  return c;
end $$;

-- Record a delivered event. Returns 'process' or 'duplicate' (already handled).
create or replace function public.billing_begin_event(p_id text, p_type text, p_created timestamptz) returns text
language plpgsql security definer set search_path = '' as $$
declare done timestamptz;
begin
  insert into private.stripe_events (id, type, stripe_created_at) values (p_id, p_type, p_created)
  on conflict (id) do update set attempts = private.stripe_events.attempts + 1
  returning processed_at into done;
  return case when done is null then 'process' else 'duplicate' end;
end $$;

create or replace function public.billing_finish_event(p_id text, p_outcome text, p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update private.stripe_events
     set processed_at = case when p_error is null then now() end,
         outcome = p_outcome, last_error = p_error
   where id = p_id;
$$;

-- Upsert a subscription snapshot read from the Stripe API. Order-safe: a
-- snapshot older than the stored one is ignored. Returns 'applied',
-- 'stale' or 'rejected:<reason>'.
create or replace function public.billing_apply_subscription(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p ->> 'id';
  v_space uuid := nullif(p ->> 'space_id', '')::uuid;
  v_sponsor uuid := nullif(p ->> 'sponsor_id', '')::uuid;
  v_customer text := p ->> 'customer_id';
  v_status text := p ->> 'status';
  v_synced timestamptz := (p ->> 'synced_at')::timestamptz;
  cur private.space_subscriptions;
  sp public.spaces;
begin
  select * into cur from private.space_subscriptions where stripe_subscription_id = v_id for update;
  if found then
    if cur.synced_at > v_synced then return 'stale'; end if;
    -- space and sponsor are fixed at checkout; later snapshots cannot move them
    v_space := cur.space_id; v_sponsor := cur.sponsor_id;
  else
    if v_space is null or v_sponsor is null then return 'rejected:missing_metadata'; end if;
    select * into sp from public.spaces where id = v_space;
    if not found then return 'rejected:unknown_space'; end if;
    if sp.kind = 'personal' then return 'rejected:personal_space'; end if;
    if not exists (select 1 from private.billing_customers c where c.user_id = v_sponsor and c.stripe_customer_id = v_customer) then
      return 'rejected:customer_mismatch';
    end if;
    if not exists (select 1 from public.space_members m where m.space_id = v_space and m.user_id = v_sponsor and m.role in ('owner', 'admin')) then
      return 'rejected:sponsor_not_admin';
    end if;
  end if;

  insert into private.space_subscriptions as s (
    stripe_subscription_id, space_id, sponsor_id, stripe_customer_id, price_lookup_key, billing_interval,
    currency, unit_amount_minor, status, cancel_at_period_end, current_period_end, trial_end, ended_at,
    past_due_since, stripe_created_at, synced_at)
  values (
    v_id, v_space, v_sponsor, v_customer, p ->> 'price_lookup_key', p ->> 'interval',
    upper(p ->> 'currency'), (p ->> 'unit_amount_minor')::bigint, v_status,
    coalesce((p ->> 'cancel_at_period_end')::boolean, false),
    (p ->> 'current_period_end')::timestamptz, (p ->> 'trial_end')::timestamptz, (p ->> 'ended_at')::timestamptz,
    case when v_status = 'past_due' then v_synced end,
    (p ->> 'created_at')::timestamptz, v_synced)
  on conflict (stripe_subscription_id) do update set
    stripe_customer_id = excluded.stripe_customer_id,
    price_lookup_key = excluded.price_lookup_key,
    billing_interval = excluded.billing_interval,
    currency = excluded.currency,
    unit_amount_minor = excluded.unit_amount_minor,
    status = excluded.status,
    cancel_at_period_end = excluded.cancel_at_period_end,
    current_period_end = excluded.current_period_end,
    trial_end = excluded.trial_end,
    ended_at = excluded.ended_at,
    -- grace starts when we first see past_due and resets once paid
    past_due_since = case when excluded.status = 'past_due' then coalesce(s.past_due_since, excluded.past_due_since) end,
    synced_at = excluded.synced_at;
  return 'applied';
end $$;

-- Full refund: Pro off now for the subscription that charge paid for (the
-- customer's latest subscription created before the charge). Returns its id.
create or replace function public.billing_revoke_for_refund(p_customer text, p_charge_created timestamptz, p_reason text)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  select stripe_subscription_id into v from private.space_subscriptions
   where stripe_customer_id = p_customer and stripe_created_at <= p_charge_created
   order by stripe_created_at desc limit 1;
  if v is null then return null; end if;
  update private.space_subscriptions set revoked_at = coalesce(revoked_at, now()), revoke_reason = p_reason
   where stripe_subscription_id = v;
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.billing_get_customer(uuid)',
    'public.billing_link_customer(uuid, text)',
    'public.billing_begin_event(text, text, timestamptz)',
    'public.billing_finish_event(text, text, text)',
    'public.billing_apply_subscription(jsonb)',
    'public.billing_revoke_for_refund(text, timestamptz, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
